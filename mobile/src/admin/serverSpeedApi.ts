import { supabase } from '../lib/supabase';

// Admin → Overview → Status → Server speed (0409): the app's busiest calls,
// grouped, from the server's query counts since their last reset, against a
// saved "before" (the Dec 14 export first, then each Reset).

export interface SpeedGroup {
  key: string;
  label: string;
  calls: number;
  avgMs: number | null;
  maxMs: number;
  totalS: number;
}
export interface SpeedSnap {
  label: string;
  takenAt: string;
  since: string | null;
  groups: SpeedGroup[];
}
export interface ServerSpeed {
  available: boolean;
  since: string | null;
  groups: SpeedGroup[];
  before: SpeedSnap | null;
  moveCheck: { checked: number; differ: number; examples: { name: string; challenge: string; day: string; saved: number; now: number }[] };
}

const group = (g: any): SpeedGroup => ({
  key: g.key,
  label: g.label,
  calls: Number(g.calls ?? 0),
  avgMs: g.avg_ms == null ? null : Number(g.avg_ms),
  maxMs: Number(g.max_ms ?? 0),
  totalS: Number(g.total_s ?? 0),
});

function toSpeed(d: any): ServerSpeed {
  return {
    available: !!d?.available,
    since: d?.since ?? null,
    groups: ((d?.groups ?? []) as any[]).map(group),
    before: d?.before
      ? { label: d.before.label, takenAt: d.before.taken_at, since: d.before.since ?? null, groups: ((d.before.groups ?? []) as any[]).map(group) }
      : null,
    moveCheck: {
      checked: Number(d?.move_check?.checked ?? 0),
      differ: Number(d?.move_check?.differ ?? 0),
      examples: d?.move_check?.examples ?? [],
    },
  };
}

// Null before 0409 has run.
export async function getServerSpeed(): Promise<ServerSpeed | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_server_speed');
  if (error) return null;
  return toSpeed(data);
}

export async function resetServerSpeed(): Promise<ServerSpeed> {
  if (!supabase) throw new Error('Not connected.');
  const { data, error } = await supabase.rpc('admin_server_speed_reset');
  if (error) throw new Error(error.message);
  return toSpeed(data);
}

// Calls a day over a stretch (from `since` to `until`).
export function perDay(calls: number, since: string | null, until: string | number = Date.now()): number | null {
  if (!since) return null;
  const days = (new Date(until).getTime() - Date.parse(since)) / 86_400_000;
  return days > 0.04 ? calls / days : null;
}

// The fold's one line: opening and step sync now against before.
export function serverSpeedSummary(s: ServerSpeed): string {
  if (!s.available) return 'The server’s query counts aren’t on';
  const part = (key: string, name: string) => {
    const now = s.groups.find((g) => g.key === key);
    const was = s.before?.groups.find((g) => g.key === key);
    if (!now?.avgMs) return null;
    return `${name} ${fmtMs(now.avgMs)}${was?.avgMs ? ` (was ${fmtMs(was.avgMs)})` : ''}`;
  };
  return [part('open', 'Opening'), part('steps', 'step sync'), part('workouts', 'workouts')].filter(Boolean).join(' · ') || 'No calls since the last reset yet';
}

export function fmtMs(ms: number): string {
  return ms >= 100 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`;
}
