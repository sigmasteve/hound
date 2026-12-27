// The Daily Sniff's weekly question top-up (0455_daily_sniff.sql).
//
//   { action: 'topup' }  → { ok: true, asked, added, dropped }
//
// pg_cron (hound-sniff-topup, Sundays) and Admin's "Top up now"
// (admin_sniff_topup_now) call it with the service role key; nobody else can.
// It reads what the store needs (sniff_topup_plan: how many, the mix, the
// questions already there), asks Claude for new multiple-choice questions in
// batches, and hands them to sniff_topup_save, which drops anything too like
// a question already in the store and keeps the rest as drafts for Admin to
// approve (or approved, with Admin's auto-approve on). Hound's own questions
// are never asked for: an AI can't know the app, so Admin writes those.
//
// The model is Admin's pick (sniff_config.model). Needs the secret
// ANTHROPIC_API_KEY (the dog photos' key). Deploy with:
//   supabase functions deploy sniff-topup

import { createClient } from 'jsr:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1.3.0';

const BATCH = 27;
const TIMEOUT_MS = 90000;
const CATS = ['dogs', 'fitness', 'food', 'world'] as const;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const SYSTEM = `You write questions for The Daily Sniff, a daily 10-question trivia paper inside Hound, a social fitness app where everyone has a cartoon dog. Players are adults and teens worldwide, on a phone, with 8 to 20 seconds a question.

Write fresh multiple-choice questions. Rules:
- Facts only: well established, the same in any good encyclopedia, and not likely to change. No opinions, rankings that shift year to year, "current" record holders unless the record is old and settled, or anything you aren't sure of. When in any doubt, set unsure true.
- Exactly one right answer. Three wrong answers that are plausible, clearly wrong, and the same kind of thing as the answer (all breeds, all cities, all numbers). Never "all of the above", "none of the above", or trick wording.
- Short: the question under 120 characters, each answer under 30. Plain words, no jargon.
- A one-line fact (under 160 characters) that teaches something extra, and a short source (e.g. "AKC", "NASA", "World Athletics").
- Never health or medical advice: say what is true, never what someone should do.
- Nothing about brands, apps or other trivia games, politics, religion, violence or tragedies.
- Categories: dogs (breeds, history, famous dogs, how dogs work), fitness (sports, running, the body, exercise history), food (where foods come from, cooking facts), world (geography, capitals, landmarks).
- level 1 most people know, 2 a good guess, 3 for fans.
- Don't repeat or closely reword any question in the list of ones already used.`;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cat: { type: 'string', enum: [...CATS] },
          level: { type: 'integer', enum: [1, 2, 3] },
          question: { type: 'string' },
          answer: { type: 'string' },
          wrong: { type: 'array', items: { type: 'string' } },
          fact: { type: 'string' },
          source: { type: 'string' },
          unsure: { type: 'boolean' },
        },
        required: ['cat', 'level', 'question', 'answer', 'wrong', 'fact', 'source', 'unsure'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

// How many of each category this run asks for, from the day's mix (Hound's
// own left out).
function split(n: number, mix: Record<string, number>): Record<string, number> {
  const parts = CATS.map((c) => [c, Math.max(0, Number(mix?.[c] ?? 0))] as const);
  const total = parts.reduce((a, [, v]) => a + v, 0) || 1;
  const out: Record<string, number> = {};
  let given = 0;
  for (const [c, v] of parts) {
    out[c] = Math.floor((n * v) / total);
    given += out[c];
  }
  for (let i = 0; given < n; i++, given++) out[parts[i % parts.length][0]] += 1;
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth = req.headers.get('Authorization') ?? '';
  if (auth !== `Bearer ${serviceKey}`) return json({ error: 'Not allowed' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey);
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  const { data: plan, error } = await admin.rpc('sniff_topup_plan');
  if (error || !plan?.ok) return json({ ok: false, why: error?.message ?? 'off' });
  if (!apiKey) {
    await admin.rpc('sniff_topup_save', { p_items: [], p_meta: { model: plan.model, ok: false, note: 'No ANTHROPIC_API_KEY' } });
    return json({ ok: false, why: 'no key' });
  }

  const anthropic = new Anthropic({ apiKey });
  const want = split(Math.min(300, Number(plan.n) || 0), plan.mix ?? {});
  const recent: string[] = (plan.recent ?? []).slice(0, 300);
  let asked = 0;
  let added = 0;
  let dropped = 0;
  const notes: string[] = [];

  // Batches of up to BATCH, one category each, asked at once (a run must end
  // inside the function's time limit); each is told what's in the store, and
  // sniff_topup_save drops any two that came back alike.
  const queue: [string, number][] = [];
  for (const c of CATS) {
    let left = want[c];
    while (left > 0) {
      const k = Math.min(BATCH, left);
      queue.push([c, k]);
      left -= k;
    }
  }
  const one = async ([cat, k]: [string, number]) => {
    asked += k;
    let inTok = 0;
    let outTok = 0;
    let items: unknown[] = [];
    let ok = true;
    let note = '';
    try {
      const r = await anthropic.messages.create(
        {
          model: plan.model,
          max_tokens: 16000,
          system: SYSTEM,
          output_config: { format: { type: 'json_schema', schema: SCHEMA } },
          messages: [
            {
              role: 'user',
              content: `Write ${k} new questions, all cat "${cat}", a mix of levels (about a third each).\n\nAlready used (don't repeat these):\n${recent
                .map((q) => `- ${q}`)
                .join('\n')}`,
            },
          ],
        } as Anthropic.MessageCreateParamsNonStreaming,
        { timeout: TIMEOUT_MS, maxRetries: 1 },
      );
      inTok = r.usage?.input_tokens ?? 0;
      outTok = r.usage?.output_tokens ?? 0;
      const text = r.stop_reason === 'refusal' ? null : r.content.find((b) => b.type === 'text');
      const parsed = text && text.type === 'text' ? JSON.parse(text.text) : null;
      items = Array.isArray(parsed?.items) ? parsed.items.filter((it: any) => it?.cat === cat) : [];
      if (!items.length) {
        ok = false;
        note = `No questions back (${r.stop_reason})`;
      }
    } catch (e) {
      ok = false;
      note = String((e as Error)?.message ?? e).slice(0, 200);
    }
    const { data: saved } = await admin.rpc('sniff_topup_save', {
      p_items: items,
      p_meta: { model: plan.model, asked: k, ok, note: note || `${cat} × ${k}`, in: inTok, out: outTok },
    });
    added += saved?.added ?? 0;
    dropped += saved?.dropped ?? 0;
    if (note) notes.push(note);
  };
  const work = Promise.all(queue.map(one)).then(() => ({ ok: true, asked, added, dropped, notes }));
  // Answer the caller at once and keep working: pg_cron's request doesn't
  // wait minutes. Admin's card shows each batch from sniff_topups.
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) {
    rt.waitUntil(work);
    return json({ ok: true, started: queue.length });
  }
  return json(await work);
});
