import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';
import { DEFAULT_RULES, type Move, type PupRules } from './rules';

// Pup Up's server calls (0449_pup_up.sql): your hound's sliding tile game.
// The phone plays the board (rules.ts) and sends its move log as it goes and
// at the end; the server replays it from the seed and keeps the score.

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const today = () => localDayKey(new Date());

export type PupSpecial = 'rewind' | 'fetch' | 'swap';
export const PUP_SPECIALS: PupSpecial[] = ['rewind', 'fetch', 'swap'];
export type PupBag = Record<PupSpecial, number>;

export interface PupPerson {
  userId: string;
  name: string;
  score: number | null;
  peak: number | null;
  place: number | null;
  playing: boolean;
  me: boolean;
  day: string | null;
}
export interface PupRun {
  id: number;
  mode: 'today' | 'free';
  tryNo: number | null;
  seed: number;
  rules: PupRules;
  moves: Move[];
}
export interface PupTries {
  allowed: number;
  used: number;
  left: number;
  need: number | null;
  max: number;
}
export interface PupState {
  canPlay: boolean;
  forEveryone: boolean;
  tester: boolean;
  tries: PupTries;
  myBest: { score: number; peak: number } | null;
  myPlace: number | null;
  players: number;
  top: PupPerson[];
  friends: PupPerson[];
  bag: PupBag;
  next: { kind: PupSpecial; need: number } | null;
  goldenToday: boolean;
  goldenBones: number;
  maxEach: number;
  tryPer: number;
  openRun: PupRun | null;
}
export interface PupFinish {
  score: number;
  peak: number;
  swipes: number;
  chased: number;
  ended: 'over' | 'quit' | 'stale';
  mode: 'today' | 'free';
  goldenBones: number;
  goldenFirst: boolean;
  dayScore: number | null;
  newBest: boolean;
  place: number | null;
  players: number;
  passed: { userId: string; name: string; score: number }[];
  ahead: { userId: string; name: string; score: number } | null;
  tries: PupTries;
}

function toPerson(r: any): PupPerson {
  return {
    userId: String(r?.user_id ?? ''),
    name: String(r?.name ?? ''),
    score: numOrNull(r?.score),
    peak: numOrNull(r?.peak),
    place: numOrNull(r?.place),
    playing: !!r?.playing,
    me: !!r?.me,
    day: r?.day ?? null,
  };
}
function toTries(t: any): PupTries {
  return { allowed: num(t?.allowed), used: num(t?.used), left: num(t?.left), need: numOrNull(t?.need), max: num(t?.max) || 3 };
}
function toRules(r: any): PupRules {
  return {
    squirrel_every: r?.squirrel_every != null ? num(r.squirrel_every) : DEFAULT_RULES.squirrel_every,
    squirrel_stay: r?.squirrel_stay != null ? num(r.squirrel_stay) : DEFAULT_RULES.squirrel_stay,
    chase_pts: r?.chase_pts != null ? num(r.chase_pts) : DEFAULT_RULES.chase_pts,
  };
}
function toRun(r: any): PupRun {
  return {
    id: num(r?.id),
    mode: r?.mode === 'free' ? 'free' : 'today',
    tryNo: numOrNull(r?.try_no),
    seed: num(r?.seed),
    rules: toRules(r?.rules),
    moves: Array.isArray(r?.moves) ? (r.moves as Move[]) : [],
  };
}

// Null fields when it's closed to you (or the server is older than 0449).
export async function getPupState(): Promise<PupState> {
  const d = await rpc<any>('pup_state', { p_day: today() });
  return {
    canPlay: d?.can_play === true,
    forEveryone: d?.for_everyone === true,
    tester: d?.tester === true,
    tries: toTries(d?.tries),
    myBest: d?.my_best ? { score: num(d.my_best.score), peak: num(d.my_best.peak) } : null,
    myPlace: numOrNull(d?.my_place),
    players: num(d?.players),
    top: ((d?.top ?? []) as any[]).map(toPerson),
    friends: ((d?.friends ?? []) as any[]).map(toPerson),
    bag: { rewind: num(d?.bag?.rewind), fetch: num(d?.bag?.fetch), swap: num(d?.bag?.swap) },
    next: d?.next?.kind ? { kind: d.next.kind as PupSpecial, need: num(d.next.need) } : null,
    goldenToday: d?.golden_today === true,
    goldenBones: num(d?.config?.golden_bones),
    maxEach: num(d?.config?.max_each),
    tryPer: num(d?.config?.try_per) || 2000,
    openRun: d?.open_run ? toRun(d.open_run) : null,
  };
}

export async function startPup(mode: 'today' | 'free'): Promise<PupRun> {
  return toRun(await rpc<any>('pup_start', { p_day: today(), p_mode: mode }));
}

export async function savePup(run: number, moves: Move[]): Promise<void> {
  await rpc('pup_save', { p_run: run, p_moves: moves });
}

export async function finishPup(run: number, moves: Move[], ended: 'over' | 'quit'): Promise<PupFinish> {
  const d = await rpc<any>('pup_finish', { p_run: run, p_moves: moves, p_ended: ended });
  return {
    score: num(d?.score),
    peak: num(d?.peak),
    swipes: num(d?.swipes),
    chased: num(d?.chased),
    ended: d?.ended === 'over' ? 'over' : d?.ended === 'stale' ? 'stale' : 'quit',
    mode: d?.mode === 'free' ? 'free' : 'today',
    goldenBones: num(d?.golden_bones),
    goldenFirst: d?.golden_first === true,
    dayScore: numOrNull(d?.day_score),
    newBest: d?.new_best === true,
    place: numOrNull(d?.place),
    players: num(d?.players),
    passed: ((d?.passed ?? []) as any[]).map((p) => ({ userId: String(p.user_id), name: String(p.name ?? ''), score: num(p.score) })),
    ahead: d?.ahead ? { userId: String(d.ahead.user_id), name: String(d.ahead.name ?? ''), score: num(d.ahead.score) } : null,
    tries: toTries(d?.tries),
  };
}

export async function wavePup(to: string): Promise<boolean> {
  return !!(await rpc<boolean>('pup_wave', { p_to: to }));
}
export async function darePup(to: string, score: number): Promise<boolean> {
  return !!(await rpc<boolean>('pup_dare', { p_to: to, p_score: score }));
}

export type PupBoardTab = 'today' | 'friends' | 'alltime';
export async function getPupBoard(tab: PupBoardTab): Promise<{ rows: PupPerson[]; meRow: PupPerson | null; players: number }> {
  const d = await rpc<any>('pup_board', { p_day: today(), p_tab: tab });
  return { rows: ((d?.rows ?? []) as any[]).map(toPerson), meRow: d?.me_row ? toPerson(d.me_row) : null, players: num(d?.players) };
}

// ── Admin (Overview → Hound → Pup Up) ──

export interface PupOverview {
  config: Record<string, number | boolean>;
  testers: { userId: string; name: string; addedAt: string; tries: number; best: number | null; lastAt: string | null }[];
  playersToday: number;
  playersWeek: number;
  playersEver: number;
  triesToday: number;
  free7d: number;
  swipes7d: number;
  avgScoreToday: number;
  bestScoreToday: number;
  peaks7d: Record<string, number>;
  golden7d: number;
  goldenBones7d: number;
  chased7d: number;
  specials7d: PupBag;
  cameBack7d: number;
  waves7d: number;
  dares7d: number;
  passPushes7d: number;
  pushOpens7d: number;
  dailyBones7d: number;
}

export async function getPupOverview(): Promise<PupOverview> {
  const d = await rpc<any>('admin_pup_overview');
  return {
    config: (d?.config ?? {}) as Record<string, number | boolean>,
    testers: ((d?.testers ?? []) as any[]).map((t) => ({
      userId: String(t.user_id),
      name: String(t.name ?? ''),
      addedAt: String(t.added_at ?? ''),
      tries: num(t.tries),
      best: numOrNull(t.best),
      lastAt: t.last_at ?? null,
    })),
    playersToday: num(d?.players_today),
    playersWeek: num(d?.players_week),
    playersEver: num(d?.players_ever),
    triesToday: num(d?.tries_today),
    free7d: num(d?.free_7d),
    swipes7d: num(d?.swipes_7d),
    avgScoreToday: num(d?.avg_score_today),
    bestScoreToday: num(d?.best_score_today),
    peaks7d: (d?.peaks_7d ?? {}) as Record<string, number>,
    golden7d: num(d?.golden_7d),
    goldenBones7d: num(d?.golden_bones_7d),
    chased7d: num(d?.chased_7d),
    specials7d: { rewind: num(d?.specials_7d?.rewind), fetch: num(d?.specials_7d?.fetch), swap: num(d?.specials_7d?.swap) },
    cameBack7d: num(d?.came_back_7d),
    waves7d: num(d?.waves_7d),
    dares7d: num(d?.dares_7d),
    passPushes7d: num(d?.pass_pushes_7d),
    pushOpens7d: num(d?.push_opens_7d),
    dailyBones7d: num(d?.daily_bones_7d),
  };
}

// The fold's one line on Overview.
export function pupSummary(o: PupOverview): string {
  const open = o.config.enabled ? 'Open to everyone' : `${o.testers.length} tester${o.testers.length === 1 ? '' : 's'}`;
  return `${open} · ${o.playersToday} played today · ${o.playersWeek} this week`;
}

export async function setPupConfig(patch: Record<string, number | boolean>): Promise<void> {
  await rpc('admin_set_pup_config', { p: patch });
}
export async function setPupTester(userId: string, on: boolean): Promise<void> {
  await rpc('admin_set_pup_tester', { p_user: userId, p_on: on });
}
