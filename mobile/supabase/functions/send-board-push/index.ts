// The Move board's and Fetch Trail's pushes (0359_daily_reasons.sql),
// worded by the server and called from board_push via pg_net:
//   'passed'   someone passed you on the Move board
//   'morning'  10 AM: yesterday's place and the Bones waiting
//   'trail'    someone beat your best on today's Fetch Trail
// board_push has already checked the person's switch (Settings → Move board
// & Fetch Trail), their waking hours and one a kind a day, and logged it
// (daily_push_log); this only sends it to their phones. The data carries
// { type: 'move_board' | 'fetch_trail', kind, day } so a tap opens the
// right screen and counts the open (note_board_push_open).
//
// Self-contained (no ../_shared), so it can be pasted into the dashboard's
// editor. Deploy with the Supabase CLI:
//   supabase functions deploy send-board-push

import { createClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface Body {
  recipient_id?: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Only Postgres calls this, with the service role key.
  const auth = req.headers.get('Authorization') ?? '';
  if (auth !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.recipient_id || !b.title || !b.body) {
    return new Response(JSON.stringify({ error: 'recipient_id, title and body are required' }), { status: 400 });
  }

  const { data: rows, error } = await supabase.from('device_push_tokens').select('expo_push_token').eq('user_id', b.recipient_id);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const tokens = (rows ?? []).map((r: { expo_push_token: string }) => r.expo_push_token);
  if (tokens.length === 0) return new Response(JSON.stringify({ sent: false, reason: 'No registered device' }));

  const messages = tokens.map((to) => ({ to, title: b.title, body: b.body, sound: 'default', data: b.data ?? {} }));
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  }).catch(() => null);

  return new Response(JSON.stringify({ sent: !!res?.ok, recipients: tokens.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
