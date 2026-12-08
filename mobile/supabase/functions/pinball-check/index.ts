// Hound Pinball's replay (0353). When a ball ends, pinball_ball_finish keeps
// the phone's score and asks this function to play the ball again: the same
// table and rules (./pinballSim.ts, beside this file: the file the phone plays), the
// ball's seed, its Ball save and nudges, and the inputs the phone sent. The
// replay's score goes to pinball_check_result, which keeps it when it's lower
// than the phone said ('fixed'), else marks the ball 'ok'.
//
// Only the database calls it, with the service role key (pg_net from
// pinball_ball_finish); anyone else gets a 403.
//
// Two files, this one and pinballSim.ts beside it. Deploy with the Supabase
// CLI (staging deploys from CI):
//   supabase functions deploy pinball-check
// or in the dashboard's editor with both files in it (Add file:
// pinballSim.ts, pasted from this folder).

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { PB_VERSION, pbReplay, type PbInput } from './pinballSim.ts';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// The service role's key, or a JWT (the gateway has checked its signature)
// whose role is service_role.
function isServiceRole(auth: string, key: string): boolean {
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return false;
  if (token === key) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!isServiceRole(req.headers.get('Authorization') ?? '', key)) return json({ error: 'forbidden' }, 403);
  let ballId: number;
  try {
    const body = await req.json();
    ballId = Number(body?.ball_id);
  } catch {
    return json({ error: 'bad request' }, 400);
  }
  if (!Number.isSafeInteger(ballId) || ballId <= 0) return json({ error: 'bad request' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });
  const { data: ball, error } = await db
    .from('pinball_balls')
    .select('id, seed, saves, nudges, hound, v, inputs, claimed, check_state')
    .eq('id', ballId)
    .maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!ball || ball.check_state !== 'pending') return json({ skipped: true });

  // A ball played with other rules can't be replayed with these.
  if (ball.v !== PB_VERSION) {
    await db.rpc('pinball_check_result', { p_ball: ball.id, p_replay: null, p_jackpots: 0, p_result: { v: ball.v, note: 'other version' } });
    return json({ skipped: 'version' });
  }
  const inputs = (Array.isArray(ball.inputs) ? ball.inputs : []) as PbInput[];
  const r = pbReplay({ seed: ball.seed, saves: ball.saves, nudges: ball.nudges, hound: ball.hound }, inputs);
  const { error: e2 } = await db.rpc('pinball_check_result', {
    p_ball: ball.id,
    p_replay: r.score,
    p_jackpots: r.jackpots,
    p_result: r,
  });
  if (e2) return json({ error: e2.message }, 500);
  return json({ ball: ball.id, claimed: ball.claimed, replay: r.score });
});
