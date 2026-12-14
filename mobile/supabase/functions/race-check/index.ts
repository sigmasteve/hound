// Your hound checks your race plan (0410_race_check.sql).
//
//   { action: 'start', facts: {...}, fixes: [{ id, label }] }
//     → { ok: true, id, verdict: 'good' | 'flags', items: [{ level, code, title, why, fixes }] }
//       or { ok: false }
//     The plan's numbers, as the phone built them (never a name), and the
//     fixes the phone can make. Claude answers with flags in a fixed shape;
//     a fix is only ever one of the ids the phone sent, and the phone
//     rebuilds the plan itself, so the AI never writes the plan.
//   { action: 'weekly' }
//     → { ok: true, show: false } on an ordinary week (no call is made), or
//       { ok: true, show: true, id, tone, result: { title, why, ease } }
//     The server reads last week from the person's plan (race_checkin_facts)
//     and keeps the answer, so it's asked once a week.
//
// The caller is taken from their sign-in token. The model is Admin's pick
// (race_check_config.model). Needs the secret ANTHROPIC_API_KEY (the dog
// photos' key). Deploy with:
//   supabase functions deploy race-check

import { createClient } from 'jsr:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.3.0';

const TIMEOUT_MS = 9000;
const MAX_FACTS = 8000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

// The fixes the phone knows how to make (src/train/planCheck.ts's FIXES).
const FIX_IDS = ['more_weeks', 'shorter_race', 'run_walk', 'fewer_days', 'gentler', 'start_lower'];
const CODES = [
  'too_few_weeks',
  'big_first_week',
  'long_run_jump',
  'too_many_runs',
  'pace_gap',
  'long_run_short',
  'race_too_long',
  'fits_you',
  'tip',
  'other',
];

const VOICE = `You are the person's hound in Hound, a fitness app where everyone has a cartoon dog. You speak to them as their dog: warm, encouraging, plain words, short sentences. At most one light dog touch in a whole answer (a sniff, a wag, paws), never baby talk. You are a sensible running coach, not a doctor: never diagnose, never mention injuries by name beyond "sore" or "hurt", never give medical advice. Write distances and paces in the unit given (mi or km), and say paces like 10:40 /mi. Never invent numbers that aren't in the facts.`;

const START_RULES = `${VOICE}

You check a training plan for a race before the person starts it. The plan was built by fixed rules; you spot what doesn't add up for THIS person. Rules of thumb:
- Usual plan lengths: 5K 6-10 weeks, 10K 8-12, half marathon 10-16, marathon 16-20 (a first marathon about 18). Much shorter from a small base is a red flag; a little short is amber.
- The long run should grow about 1-2 mi (2-3 km) a week at most; more is amber, far more is red.
- Week 1's total should be near what they run now; well over it is amber.
- Jumping from few runs a week now to many (e.g. 1 to 5) is amber.
- A goal pace far faster than their easy pace for the distance is amber.
- A marathon peak long run under 16 mi (26 km) or a half's under 9 mi (14 km) is amber.
Levels: "red" only for a real risk of getting hurt or not finishing; "amber" for worth changing; "green" for what fits them well, or one useful tip.
Give at most 3 items, the most important first. If the plan is fine, verdict "good" with one or two green items (a fit and a tip). For each red or amber item, pick the fixes from the list that would help (best first, up to 2), or none. Titles under 70 characters, "why" under 140, both in the hound's voice.`;

const WEEKLY_RULES = `${VOICE}

It's Monday. You look at last week of the person's race training plan and write a short check-in.
- tone "light" (they missed runs): be kind, no guilt. Say to ease back in rather than catch up; doubling up to make up miles is how plans end sore. Set suggest_ease true if this week's long run or a hard run (intervals, tempo) is a big step from what they actually did last week; otherwise false.
- tone "strong" (they did it all): say so warmly, with one real number from the facts (runs, distance, a pace), and what it means for race day. suggest_ease false.
Title under 70 characters, "why" under 160.`;

type Fix = { id: string; label: string };

function cleanFixes(v: unknown): Fix[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((f) => f && typeof f.id === 'string' && FIX_IDS.includes(f.id) && typeof f.label === 'string')
    .slice(0, FIX_IDS.length)
    .map((f) => ({ id: f.id, label: String(f.label).slice(0, 40) }));
}

function textOf(r: Anthropic.Message): string | null {
  if (r.stop_reason === 'refusal') return null;
  const t = r.content.find((b) => b.type === 'text');
  return t && t.type === 'text' ? t.text : null;
}

async function ask(anthropic: Anthropic, model: string, system: string, prompt: string, schema: unknown) {
  const t0 = Date.now();
  const response = await anthropic.messages.create(
    {
      model,
      max_tokens: 2000,
      system,
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: prompt }],
    } as Anthropic.MessageCreateParamsNonStreaming,
    { timeout: TIMEOUT_MS, maxRetries: 0 },
  );
  const text = textOf(response);
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  return { parsed, ms: Date.now() - t0, inTok: response.usage?.input_tokens ?? 0, outTok: response.usage?.output_tokens ?? 0 };
}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const callerClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const {
      data: { user },
    } = await callerClient.auth.getUser();
    if (!user) return json({ error: 'Sign in to do that.' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const kind = body?.action === 'weekly' ? 'weekly' : body?.action === 'start' ? 'start' : null;
    if (!kind) return json({ error: 'Unknown action.' }, 400);

    const { data: may, error: mayError } = await admin.rpc('race_check_may', { p_user: user.id, p_kind: kind });
    if (mayError || !may?.ok) return json({ ok: false, reason: may?.reason ?? 'off' });
    const model = String(may.model);
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) {
      console.error('ANTHROPIC_API_KEY is not set');
      return json({ ok: false });
    }
    const anthropic = new Anthropic({ apiKey });

    const save = (args: Record<string, unknown>) =>
      admin.rpc('race_check_save', {
        p_user: user.id,
        p_kind: kind,
        p_plan: null,
        p_week: null,
        p_model: model,
        p_ms: null,
        p_in: 0,
        p_out: 0,
        p_ok: false,
        p_tone: null,
        p_flags: [],
        p_result: null,
        ...args,
      });

    if (kind === 'start') {
      const facts = body?.facts;
      const factsText = facts && typeof facts === 'object' ? JSON.stringify(facts) : '';
      if (!factsText || factsText.length > MAX_FACTS) return json({ ok: false });
      const fixes = cleanFixes(body?.fixes);
      const fixEnum = fixes.length ? fixes.map((f) => f.id) : ['none'];
      const schema = {
        type: 'object',
        properties: {
          verdict: { type: 'string', enum: ['good', 'flags'] },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                level: { type: 'string', enum: ['red', 'amber', 'green'] },
                code: { type: 'string', enum: CODES },
                title: { type: 'string' },
                why: { type: 'string' },
                fixes: { type: 'array', items: { type: 'string', enum: fixEnum } },
              },
              required: ['level', 'code', 'title', 'why', 'fixes'],
              additionalProperties: false,
            },
          },
        },
        required: ['verdict', 'items'],
        additionalProperties: false,
      };
      const prompt =
        `The plan and where the person is now:\n${factsText}\n\n` +
        `Fixes you may suggest (ids): ${fixes.map((f) => `${f.id} = "${f.label}"`).join('; ') || 'none'}.`;
      let out;
      try {
        out = await ask(anthropic, model, START_RULES, prompt, schema);
      } catch (e) {
        console.error('race check failed', e instanceof Error ? e.message : e);
        await save({ p_ms: TIMEOUT_MS });
        return json({ ok: false });
      }
      const p = out.parsed;
      if (!p || !Array.isArray(p.items)) {
        await save({ p_ms: out.ms, p_in: out.inTok, p_out: out.outTok });
        return json({ ok: false });
      }
      const order = { red: 0, amber: 1, green: 2 } as Record<string, number>;
      const items = p.items
        .filter((i: any) => i && order[i.level] !== undefined)
        .slice(0, 3)
        .map((i: any) => ({
          level: i.level,
          code: CODES.includes(i.code) ? i.code : 'other',
          title: clip(i.title, 90),
          why: clip(i.why, 180),
          fixes: i.level === 'green' ? [] : [...new Set((i.fixes ?? []).filter((f: string) => fixes.some((x) => x.id === f)))].slice(0, 2),
        }))
        .sort((a: any, b: any) => order[a.level] - order[b.level]);
      const verdict = items.some((i: any) => i.level !== 'green') ? 'flags' : 'good';
      const result = { verdict, items };
      const { data: id } = await save({
        p_ms: out.ms,
        p_in: out.inTok,
        p_out: out.outTok,
        p_ok: true,
        p_tone: verdict,
        p_flags: items.map((i: any) => ({ code: i.code, level: i.level, fixes: i.fixes })),
        p_result: result,
      });
      return json({ ok: true, id, ...result });
    }

    // The Monday check-in.
    const { data: f, error: factsError } = await admin.rpc('race_checkin_facts', { p_user: user.id });
    if (factsError || !f?.due) return json({ ok: true, show: false });
    if (f.tone === 'ordinary') {
      await save({ p_plan: f.plan_id, p_week: f.week, p_ok: true, p_tone: 'ordinary' });
      return json({ ok: true, show: false });
    }
    const schema = {
      type: 'object',
      properties: { title: { type: 'string' }, why: { type: 'string' }, suggest_ease: { type: 'boolean' } },
      required: ['title', 'why', 'suggest_ease'],
      additionalProperties: false,
    };
    let out;
    try {
      out = await ask(anthropic, model, WEEKLY_RULES, `tone: ${f.tone}\n${JSON.stringify(f.facts)}`, schema);
    } catch (e) {
      console.error('race check-in failed', e instanceof Error ? e.message : e);
      await save({ p_plan: f.plan_id, p_week: f.week, p_ms: TIMEOUT_MS, p_tone: f.tone });
      return json({ ok: true, show: false });
    }
    const p = out.parsed;
    if (!p || typeof p.title !== 'string') {
      await save({ p_plan: f.plan_id, p_week: f.week, p_ms: out.ms, p_in: out.inTok, p_out: out.outTok, p_tone: f.tone });
      return json({ ok: true, show: false });
    }
    const result = { title: clip(p.title, 90), why: clip(p.why, 200), ease: f.tone === 'light' && p.suggest_ease === true };
    const { data: id } = await save({
      p_plan: f.plan_id,
      p_week: f.week,
      p_ms: out.ms,
      p_in: out.inTok,
      p_out: out.outTok,
      p_ok: true,
      p_tone: f.tone,
      p_flags: [{ code: f.tone, level: result.ease ? 'amber' : 'green' }],
      p_result: result,
    });
    return json({ ok: true, show: true, id, tone: f.tone, week: f.week, result });
  } catch (e) {
    console.error('race-check failed', e);
    return json({ error: 'Unexpected error.' }, 500);
  }
});
