// Hound Legends' own pushes (0513_hound_game_pushes.sql), to the game's phones
// only (game.push_tokens), never to Hound's. Postgres has already decided who
// gets what and logged it (hg_push_send); this only sends:
//   'game_call'  a friend calls you into the game (hg_call)
//   'game_gift'  "Sky left something at your doghouse"
//   'game_boss'  "Old Thunder is in the valley"
// Body: { messages: [{ to, app, title, body, sound, data }] }. The game is its
// own Expo project (and its staging build another), and Expo refuses a request
// that mixes projects, so messages go grouped by app, 100 at a time; if Expo
// still answers PUSH_TOO_MANY_EXPERIENCE_IDS, each project's tokens are sent
// again on their own. A token Expo answers DeviceNotRegistered is dropped
// (hg_push_drop_tokens).
//
// Self-contained, so it can be pasted into the dashboard's editor. Deploy with:
//   supabase functions deploy send-game-push

import { createClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface Message {
  to: string;
  app?: string;
  title: string;
  body: string;
  sound?: string;
  data?: Record<string, unknown>;
}

interface Ticket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

async function post(messages: Message[]): Promise<{ tickets: Ticket[]; groups?: Record<string, string[]> } | null> {
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages.map(({ app: _app, ...m }) => m)),
  }).catch(() => null);
  if (!res) return null;
  const json = await res.json().catch(() => null);
  const err = json?.errors?.[0];
  if (err?.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS' && err.details) {
    return { tickets: [], groups: err.details as Record<string, string[]> };
  }
  return { tickets: Array.isArray(json?.data) ? (json.data as Ticket[]) : [] };
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Only Postgres calls this, with the service role key.
  const auth = req.headers.get('Authorization') ?? '';
  if (auth !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const b = (await req.json().catch(() => null)) as { messages?: Message[] } | null;
  const all = (b?.messages ?? []).filter((m) => m?.to && m.title && m.body);
  if (all.length === 0) return new Response(JSON.stringify({ sent: 0 }));

  const byApp = new Map<string, Message[]>();
  for (const m of all) {
    const k = m.app ?? 'production';
    byApp.set(k, [...(byApp.get(k) ?? []), m]);
  }

  const gone: string[] = [];
  let sent = 0;
  const send = async (batch: Message[], retry: boolean) => {
    const r = await post(batch);
    if (!r) return;
    if (r.groups && retry) {
      for (const tokens of Object.values(r.groups)) {
        const set = new Set(tokens);
        const part = batch.filter((m) => set.has(m.to));
        if (part.length > 0) await send(part, false);
      }
      return;
    }
    r.tickets.forEach((t, i) => {
      if (t.status === 'ok') sent += 1;
      else if (t.details?.error === 'DeviceNotRegistered' && batch[i]) gone.push(batch[i].to);
    });
  };
  for (const msgs of byApp.values()) {
    for (let i = 0; i < msgs.length; i += 100) await send(msgs.slice(i, i + 100), true);
  }
  if (gone.length > 0) await supabase.rpc('hg_push_drop_tokens', { p_tokens: gone });

  return new Response(JSON.stringify({ sent, dropped: gone.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
