import { supabase } from '../lib/supabase';

// Pair streaks (0439): two friends, a goal each hits every day, and a streak
// that grows only on a day both do. One freeze a week each.

export type PairGoal = 'own' | 'number' | 'fast';
// One person's side of the pair's open day (0459): the earliest day that isn't
// over for both, since each person's day is their own. `over` when their own
// day has already rolled past it (a friend ahead in time), with `next` their
// new day's total so far.
export type PairSide = { done: boolean; total: number; target: number | null; day: string | null; over: boolean; next: number | null };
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
  // Asked from a fair match (0452), and each side's goal days in the last 7.
  matched: boolean;
  match: { meHits: number; themHits: number } | null;
};
export type PairState = { enabled: boolean; maxPairs: number; pairs: Pair[]; invites: Pair[] };

type Row = Record<string, unknown>;

const side = (r: unknown): PairSide => {
  const o = (r ?? {}) as Row;
  return {
    done: o.done === true,
    total: Number(o.total ?? 0),
    target: o.target == null ? null : Number(o.target),
    day: typeof o.day === 'string' ? o.day : null,
    over: o.over === true,
    next: o.next == null ? null : Number(o.next),
  };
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
    matched: r.matched === true,
    match: r.match ? { meHits: Number((r.match as Row).me_hits ?? 0), themHits: Number((r.match as Row).them_hits ?? 0) } : null,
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

export const invitePair = (friendId: string, kind: PairGoal, number?: number | null, matched = false) =>
  call('pair_invite', {
    p_friend: friendId,
    p_kind: kind,
    p_number: kind === 'number' ? number ?? null : null,
    // Only sent when true, so an ask still works against a server before 0452.
    ...(matched ? { p_matched: true } : {}),
  });
export const respondPair = (id: string, accept: boolean) => call('pair_respond', { p_pair: id, p_accept: accept });
export const endPair = (id: string) => call('pair_end', { p_pair: id });

export const fmt = (n: number) => Math.round(n).toLocaleString();
export const firstName = (n: string) => n.split(' ')[0] || n;

export function goalLine(p: Pick<Pair, 'goalKind' | 'goalNumber'>): string {
  if (p.goalKind === 'fast') return 'Both finish a fast on plan';
  if (p.goalKind === 'number') return `Both reach ${fmt(p.goalNumber ?? 0)} Move points`;
  return 'Both hit your own Move goal';
}

// The weekday of a 'YYYY-MM-DD' day ("Monday"), read as a calendar date.
export function weekday(day: string | null): string {
  if (!day) return 'day';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' });
}

// Your turn: the friend is done and your own day is still going.
export const isTurn = (p: Pair) => p.status === 'active' && p.them.done && !p.me.done && !p.me.over;

// One line for a pair today, from your side.
export function pairLine(p: Pair): string {
  const fn = firstName(p.friend.name);
  if (p.status === 'invited') return p.askedByMe ? `Waiting for ${fn} to say yes` : `${fn} asked you to pair up`;
  if (p.me.done && p.them.done) return p.me.over || p.them.over ? `Both done ${weekday(p.me.day)}` : 'Both done today';
  if (p.me.over && !p.me.done) return `Your ${weekday(p.me.day)} ended short. A freeze can cover it`;
  if (p.them.over && !p.them.done) return `${fn}'s ${weekday(p.them.day)} ended short. A freeze can cover it`;
  if (p.them.done) {
    if (p.goalKind === 'fast') return `${fn}'s done. Your turn: finish your fast`;
    const left = Math.max(0, (p.me.target ?? 0) - p.me.total);
    return `${fn}'s done. Your turn: ${fmt(left)} to go`;
  }
  if (p.me.done) return `You're done. Waiting on ${fn}`;
  return p.goalKind === 'fast' ? 'Neither has finished a fast yet' : `You ${pct(p.me)}% · ${fn} ${pct(p.them)}%`;
}

// Why an ask from a match is one, from the viewer's side.
export function matchLine(p: Pair): string | null {
  if (!p.match) return null;
  const fn = firstName(p.friend.name);
  return p.match.meHits === p.match.themHits
    ? `Hound matched you: you each hit your goal ${p.match.meHits} of the last 7 days`
    : `Hound matched you: you hit your goal ${p.match.meHits} of the last 7 days, ${fn} ${p.match.themHits}`;
}

// ── Fair match (0452) ──
// Friends ranked by how many of the last 7 days they hit their goal next to
// you, Move points the tie-break. The top 3 are matches.

export type PairMatchFriend = {
  id: string;
  name: string;
  initials: string;
  days: boolean[];
  hits: number;
  avg: number;
  paired: boolean;
  moved: boolean;
  match: boolean;
  close: boolean;
  number: { number: number; days: number } | null;
};
export type PairMatches = { me: { days: boolean[]; hits: number; avg: number }; friends: PairMatchFriend[] };

const bools = (v: unknown): boolean[] => (Array.isArray(v) ? v.map((x) => x === true) : []);

export async function getPairMatches(): Promise<PairMatches> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('pair_matches');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  const me = (d.me ?? {}) as Row;
  return {
    me: { days: bools(me.days), hits: Number(me.hits ?? 0), avg: Number(me.avg ?? 0) },
    friends: ((d.friends as Row[]) ?? []).map((f) => {
      const n = f.number as Row | null | undefined;
      return {
        id: String(f.id),
        name: String(f.name ?? 'Friend'),
        initials: String(f.initials ?? '?'),
        days: bools(f.days),
        hits: Number(f.hits ?? 0),
        avg: Number(f.avg ?? 0),
        paired: f.paired === true,
        moved: f.moved === true,
        match: f.match === true,
        close: f.close === true,
        number: n ? { number: Number(n.number), days: Number(n.days) } : null,
      };
    }),
  };
}

export type PairMatchTap = 'shown' | 'next' | 'pick' | 'picker';
export function notePairMatch(action: PairMatchTap): void {
  supabase?.rpc('note_pair_match', { p_action: action }).then(
    () => {},
    () => {},
  );
}

// 9,140 → "9.1k"
export const kShort = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${Math.round(n)}`);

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

export type PairMatchesOverview = {
  shownPeople30: number;
  next30: number;
  pick30: number;
  picker30: number;
  askedMatched30: number;
  acceptedMatched30: number;
  askedOther30: number;
  acceptedOther30: number;
  activeMatched: number;
  avgBestMatched: number;
  avgBestOther: number;
};
export async function getPairMatchesOverview(): Promise<PairMatchesOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_pair_matches_overview');
  if (error || !data) return null;
  const d = data as Row;
  const n = (k: string) => Number(d[k] ?? 0);
  return {
    shownPeople30: n('shown_people_30'),
    next30: n('next_30'),
    pick30: n('pick_30'),
    picker30: n('picker_30'),
    askedMatched30: n('asked_matched_30'),
    acceptedMatched30: n('accepted_matched_30'),
    askedOther30: n('asked_other_30'),
    acceptedOther30: n('accepted_other_30'),
    activeMatched: n('active_matched'),
    avgBestMatched: n('avg_best_matched'),
    avgBestOther: n('avg_best_other'),
  };
}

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
