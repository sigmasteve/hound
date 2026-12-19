import { supabase } from '../lib/supabase';

// Pair streaks (0439): two friends, a goal each hits every day, and a streak
// that grows only on a day both do. One freeze a week each.

export type PairGoal = 'own' | 'number' | 'fast';
export type PairSide = { done: boolean; total: number; target: number | null };
export type Pair = {
  id: string;
  status: 'invited' | 'active';
  askedByMe: boolean;
  friend: { id: string; name: string; initials: string };
  goalKind: PairGoal;
  goalNumber: number | null;
  streak: number;
  best: number;
  startedOn: string | null;
  me: PairSide;
  them: PairSide;
  freezesLeft: number;
  freezesWeek: number;
  nextBones: { at: number; bones: number } | null;
};
export type PairState = { enabled: boolean; maxPairs: number; pairs: Pair[]; invites: Pair[] };

type Row = Record<string, unknown>;

const side = (r: unknown): PairSide => {
  const o = (r ?? {}) as Row;
  return { done: o.done === true, total: Number(o.total ?? 0), target: o.target == null ? null : Number(o.target) };
};

function pair(r: Row): Pair {
  const f = (r.friend ?? {}) as Row;
  const nb = r.next_bones as Row | null | undefined;
  return {
    id: String(r.id),
    status: r.status === 'active' ? 'active' : 'invited',
    askedByMe: r.asked_by_me === true,
    friend: { id: String(f.id ?? ''), name: String(f.name ?? 'Friend'), initials: String(f.initials ?? '?') },
    goalKind: (r.goal_kind as PairGoal) ?? 'own',
    goalNumber: r.goal_number == null ? null : Number(r.goal_number),
    streak: Number(r.streak ?? 0),
    best: Number(r.best ?? 0),
    startedOn: typeof r.started_on === 'string' ? r.started_on : null,
    me: side(r.me),
    them: side(r.them),
    freezesLeft: Number(r.freezes_left ?? 0),
    freezesWeek: Number(r.freezes_week ?? 1),
    nextBones: nb ? { at: Number(nb.at), bones: Number(nb.bones) } : null,
  };
}

let cache: PairState | null = null;
const listeners = new Set<(s: PairState) => void>();
export const cachedPairs = () => cache;
export function onPairs(f: (s: PairState) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export async function getPairs(): Promise<PairState> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('pair_state');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  const s: PairState = {
    enabled: d.enabled !== false,
    maxPairs: Number(d.max_pairs ?? 5),
    pairs: ((d.pairs as Row[]) ?? []).map(pair),
    invites: ((d.invites as Row[]) ?? []).map(pair),
  };
  cache = s;
  listeners.forEach((f) => f(s));
  return s;
}

async function call(fn: string, args: Record<string, unknown>) {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  getPairs().catch(() => {});
}

export const invitePair = (friendId: string, kind: PairGoal, number?: number | null) =>
  call('pair_invite', { p_friend: friendId, p_kind: kind, p_number: kind === 'number' ? number ?? null : null });
export const respondPair = (id: string, accept: boolean) => call('pair_respond', { p_pair: id, p_accept: accept });
export const endPair = (id: string) => call('pair_end', { p_pair: id });

export const fmt = (n: number) => Math.round(n).toLocaleString();
export const firstName = (n: string) => n.split(' ')[0] || n;

export function goalLine(p: Pick<Pair, 'goalKind' | 'goalNumber'>): string {
  if (p.goalKind === 'fast') return 'Both finish a fast on plan';
  if (p.goalKind === 'number') return `Both reach ${fmt(p.goalNumber ?? 0)} Move points`;
  return 'Both hit your own Move goal';
}

// One line for a pair today, from your side.
export function pairLine(p: Pair): string {
  const fn = firstName(p.friend.name);
  if (p.status === 'invited') return p.askedByMe ? `Waiting for ${fn} to say yes` : `${fn} asked you to pair up`;
  if (p.me.done && p.them.done) return 'Both done today';
  if (p.them.done) {
    if (p.goalKind === 'fast') return `${fn}'s done. Your turn: finish your fast`;
    const left = Math.max(0, (p.me.target ?? 0) - p.me.total);
    return `${fn}'s done. Your turn: ${fmt(left)} to go`;
  }
  if (p.me.done) return `You're done. Waiting on ${fn}`;
  return p.goalKind === 'fast' ? 'Neither has finished a fast yet' : `You ${pct(p.me)}% · ${fn} ${pct(p.them)}%`;
}

export const pct = (s: PairSide) => (s.target ? Math.min(100, Math.round((s.total / s.target) * 100)) : s.done ? 100 : 0);

// ── Admin ──

export type PairsOverview = {
  config: { enabled: boolean; freezes_week: number; max_pairs: number; bones: Record<string, number>; push_turn: boolean; push_risk: boolean };
  active: number;
  people: number;
  waiting: number;
  asked_30: number;
  accepted_30: number;
  declined_30: number;
  ended_30: number;
  by_goal: Record<string, number>;
  streaks: { zero: number; to6: number; to29: number; plus30: number; longest: number; best_ever: number };
  days_30: { settled: number; both: number; frozen: number; broken: number };
  bones_paid: number;
  pushes_30: Record<string, { sent: number; opened: number }>;
};

export async function getPairsOverview(): Promise<PairsOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_pairs_overview');
  if (error) throw new Error(error.message);
  return data as PairsOverview;
}

export async function adminSetPairConfig(p: Record<string, unknown>): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('admin_set_pair_config', { p });
  if (error) throw new Error(error.message);
}

export const pairsSummary = (o: PairsOverview) =>
  `${o.active} pairs · ${o.people} people · longest ${o.streaks.longest} days`;
