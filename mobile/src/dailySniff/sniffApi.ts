import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';

// The Daily Sniff's server calls (0455_daily_sniff.sql): a 10-question paper a
// day, the same for everyone. The server times every question (it starts the
// clock when it sends one) and scores each answer, so the phone only shows.

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;
export const sniffToday = () => localDayKey(new Date());

export type SniffKind = 'daily' | 'bonus';
export type SniffCat = 'dogs' | 'fitness' | 'food' | 'world' | 'hound';
export const CAT_NAME: Record<SniffCat, string> = { dogs: 'Dogs', fitness: 'Fitness', food: 'Food', world: 'World', hound: 'Hound' };

export interface SniffPerson {
  userId: string;
  name: string;
  initials: string | null;
  me: boolean;
  score: number | null;
  right: number | null;
  place?: number | null;
  days?: number;
  // Their Bonus 5 (0463): right answers out of n, over `runs` runs; null when
  // they played none, undefined from a server before 0463.
  bonus?: { right: number; n: number; runs: number } | null;
}
const person = (r: any): SniffPerson => ({
  userId: String(r.user_id),
  name: String(r.name ?? 'A hound'),
  initials: r.initials ?? null,
  me: !!r.me,
  score: r.score == null ? null : num(r.score),
  right: r.right == null ? null : num(r.right),
  place: r.place == null ? null : num(r.place),
  days: r.days == null ? undefined : num(r.days),
  bonus: r.bonus === undefined ? undefined : r.bonus == null ? null : { right: num(r.bonus.right), n: num(r.bonus.n), runs: num(r.bonus.runs) },
});

// "🦴 2/5" for a day's Bonus 5, "🦴 7" over several days; empty when none.
export function bonusTag(p: SniffPerson): string {
  if (!p.bonus) return '';
  return p.bonus.runs > 1 ? `🦴 ${p.bonus.right}` : `🦴 ${p.bonus.right}/${p.bonus.n}`;
}

export interface SniffPerks {
  sniff: number;
  paws: number;
  sniffNeed: number | null;
  pawsNeed: number | null;
  bonus: boolean;
  bonusNeed: number;
  points: number;
}
const perks = (p: any): SniffPerks => ({
  sniff: num(p?.sniff),
  paws: num(p?.paws),
  sniffNeed: p?.sniff_need == null ? null : num(p.sniff_need),
  pawsNeed: p?.paws_need == null ? null : num(p.paws_need),
  bonus: !!p?.bonus,
  bonusNeed: num(p?.bonus_need),
  points: num(p?.points),
});

export interface SniffRunInfo {
  id: number;
  done: boolean;
  idx: number;
  score: number;
  right: number;
}
const runInfo = (r: any): SniffRunInfo | null =>
  r ? { id: num(r.id), done: !!r.done, idx: num(r.idx), score: num(r.score), right: num(r.right) } : null;

export interface SniffState {
  enabled: boolean;
  day: string;
  n: number;
  secs: number[];
  cats: Partial<Record<SniffCat, number>>;
  rules: { base: number; speed: number; lastMult: number; pawsS: number; sniffPer: number; pawsPer: number; bonusAt: number; perfectBones: number; dailyBones: number };
  run: SniffRunInfo | null;
  read: boolean;
  bonusRun: SniffRunInfo | null;
  perks: SniffPerks;
  streak: number;
  days: number;
  myScore: number | null;
  myPlace: number | null;
  players: number;
  friends: (SniffPerson & { played: boolean })[];
  top: SniffPerson[];
}

export async function getSniffState(day = sniffToday()): Promise<SniffState> {
  const s = await rpc<any>('sniff_state', { p_day: day });
  const r = s?.rules ?? {};
  return {
    enabled: !!s?.enabled,
    day,
    n: num(s?.n) || 10,
    secs: (s?.secs ?? []).map(num),
    cats: s?.cats ?? {},
    rules: {
      base: num(r.base),
      speed: num(r.speed),
      lastMult: num(r.last_mult) || 2,
      pawsS: num(r.paws_s),
      sniffPer: num(r.sniff_per),
      pawsPer: num(r.paws_per),
      bonusAt: num(r.bonus_at),
      perfectBones: num(r.perfect_bones),
      dailyBones: num(r.daily_bones),
    },
    run: runInfo(s?.run),
    read: !!s?.read,
    bonusRun: runInfo(s?.bonus_run),
    perks: perks(s?.perks),
    streak: num(s?.streak),
    days: num(s?.days),
    myScore: s?.my_score == null ? null : num(s.my_score),
    myPlace: s?.my_place == null ? null : num(s.my_place),
    players: num(s?.players),
    friends: (s?.friends ?? []).map((f: any) => ({ ...person(f), played: !!f.played })),
    top: (s?.top ?? []).map(person),
  };
}

export interface SniffQuestion {
  idx: number;
  n: number;
  kind: SniffKind;
  question: string;
  cat: SniffCat;
  choices: string[];
  secs: number;
  extra: number;
  leftMs: number;
  double: boolean;
  gone: number[];
  paws: boolean;
  score: number;
  // When the phone got it, so its clock counts down from leftMs.
  at: number;
}
const question = (q: any): SniffQuestion | null =>
  q
    ? {
        idx: num(q.idx),
        n: num(q.n),
        kind: q.kind === 'bonus' ? 'bonus' : 'daily',
        question: String(q.question ?? ''),
        cat: (q.cat ?? 'dogs') as SniffCat,
        choices: (q.choices ?? []).map(String),
        secs: num(q.secs),
        extra: num(q.extra),
        leftMs: num(q.left_ms),
        double: !!q.double,
        gone: (q.gone ?? []).map(num),
        paws: !!q.paws,
        score: num(q.score),
        at: Date.now(),
      }
    : null;

export async function startSniff(kind: SniffKind, from: string, day = sniffToday()): Promise<{ id: number; question: SniffQuestion | null }> {
  const r = await rpc<any>('sniff_start', { p_day: day, p_kind: kind, p_from: from });
  return { id: num(r?.id), question: question(r?.question) };
}

export async function getSniffQuestion(run: number): Promise<SniffQuestion | null> {
  return question(await rpc<any>('sniff_question', { p_run: run }));
}

export async function spendSniffPerk(run: number, idx: number, perk: 'sniff' | 'paws'): Promise<SniffQuestion | null> {
  return question(await rpc<any>('sniff_use', { p_run: run, p_idx: idx, p_perk: perk }));
}

export interface SniffResult {
  idx: number;
  correct: boolean;
  points: number;
  ms: number | null;
  fast: boolean;
  late: boolean;
  rightPick: number;
  yourPick: number | null;
  score: number;
  next: boolean;
  n: number;
  fact: string;
  source: string;
  questionId: number;
  pct: number[];
  friends: { userId: string; name: string; right: boolean; pick: number | null }[];
}

export async function answerSniff(run: number, idx: number, pick: number | null): Promise<SniffResult> {
  const r = await rpc<any>('sniff_answer', { p_run: run, p_idx: idx, p_pick: pick });
  return {
    idx: num(r.idx),
    correct: !!r.correct,
    points: num(r.points),
    ms: r.ms == null ? null : num(r.ms),
    fast: !!r.fast,
    late: !!r.late,
    rightPick: num(r.right_pick),
    yourPick: r.your_pick == null ? null : num(r.your_pick),
    score: num(r.score),
    next: !!r.next,
    n: num(r.n),
    fact: String(r.fact ?? ''),
    source: String(r.source ?? ''),
    questionId: num(r.question_id),
    pct: (r.pct ?? []).map(num),
    friends: (r.friends ?? []).map((f: any) => ({ userId: String(f.user_id), name: String(f.name ?? ''), right: !!f.right, pick: f.pick == null ? null : num(f.pick) })),
  };
}

export interface SniffFinish {
  kind: SniffKind;
  score: number;
  right: number;
  fast: number;
  n: number;
  dayScore: number | null;
  place: number | null;
  players: number;
  passed: { userId: string; name: string; score: number }[];
  ahead: { userId: string; name: string; score: number } | null;
  perfectBones: number;
  streak: number;
  perks: SniffPerks;
}

export async function finishSniff(run: number): Promise<SniffFinish> {
  const r = await rpc<any>('sniff_finish', { p_run: run });
  return {
    kind: r.kind === 'bonus' ? 'bonus' : 'daily',
    score: num(r.score),
    right: num(r.right),
    fast: num(r.fast),
    n: num(r.n),
    dayScore: r.day_score == null ? null : num(r.day_score),
    place: r.place == null ? null : num(r.place),
    players: num(r.players),
    passed: (r.passed ?? []).map((p: any) => ({ userId: String(p.user_id), name: String(p.name ?? ''), score: num(p.score) })),
    ahead: r.ahead ? { userId: String(r.ahead.user_id), name: String(r.ahead.name ?? ''), score: num(r.ahead.score) } : null,
    perfectBones: num(r.perfect_bones),
    streak: num(r.streak),
    perks: perks(r.perks),
  };
}

export interface SniffReviewRow {
  kind: SniffKind;
  idx: number;
  questionId: number;
  question: string;
  cat: SniffCat;
  answer: string;
  yours: string | null;
  correct: boolean;
  points: number;
  fact: string;
  source: string;
  void: boolean;
  reported: boolean;
  everyone: number | null;
  friends: { name: string; right: boolean; said: string | null }[];
}

export async function getSniffReview(day = sniffToday()): Promise<SniffReviewRow[]> {
  const rows = await rpc<any[]>('sniff_review', { p_day: day });
  return (rows ?? []).map((r) => ({
    kind: r.kind === 'bonus' ? 'bonus' : 'daily',
    idx: num(r.idx),
    questionId: num(r.question_id),
    question: String(r.question ?? ''),
    cat: r.cat as SniffCat,
    answer: String(r.answer ?? ''),
    yours: r.yours ?? null,
    correct: !!r.correct,
    points: num(r.points),
    fact: String(r.fact ?? ''),
    source: String(r.source ?? ''),
    void: !!r.void,
    reported: !!r.reported,
    everyone: r.everyone == null ? null : num(r.everyone),
    friends: (r.friends ?? []).map((f: any) => ({ name: String(f.name ?? ''), right: !!f.right, said: f.said ?? null })),
  }));
}

export type SniffBoardTab = 'today' | 'friends' | 'week' | 'alltime';
export async function getSniffBoard(tab: SniffBoardTab, day = sniffToday()): Promise<{ rows: SniffPerson[]; me: SniffPerson | null; players: number }> {
  const r = await rpc<any>('sniff_board', { p_day: day, p_tab: tab });
  return { rows: (r?.rows ?? []).map(person), me: r?.me_row ? person(r.me_row) : null, players: num(r?.players) };
}

export async function reportSniff(questionId: number, reason: string): Promise<void> {
  await rpc('sniff_report', { p_question: questionId, p_reason: reason });
}

export async function nudgeSniff(to: string, kind: 'wave' | 'dare'): Promise<void> {
  await rpc('sniff_nudge', { p_to: to, p_kind: kind });
}

// ── Admin ──

export interface SniffAdminQuestion {
  id: number;
  cat: SniffCat;
  level: number;
  question: string;
  answer: string;
  wrong: string[];
  fact: string;
  source: string;
  status: string;
  origin: string;
  unsure: boolean;
  uses: number;
  rightPct: number | null;
  reports: number;
  reasons?: string[];
}
const adminQ = (q: any): SniffAdminQuestion => ({
  id: num(q.id),
  cat: q.cat,
  level: num(q.level),
  question: String(q.question ?? ''),
  answer: String(q.answer ?? ''),
  wrong: (q.wrong ?? []).map(String),
  fact: String(q.fact ?? ''),
  source: String(q.source ?? ''),
  status: String(q.status ?? ''),
  origin: String(q.origin ?? ''),
  unsure: !!q.unsure,
  uses: num(q.uses),
  rightPct: q.right_pct == null ? null : num(q.right_pct),
  reports: num(q.reports),
  reasons: q.reasons ?? undefined,
});

export interface SniffOverview {
  config: Record<string, any>;
  dailyBones: number;
  store: { approved: number; draft: number; fresh: number; daysLeft: number; byCat: Partial<Record<SniffCat, number>> };
  drafts: SniffAdminQuestion[];
  reported: SniffAdminQuestion[];
  days: { day: string; id: number; players: number; questions: SniffAdminQuestion[] }[];
  topups: { at: string; model: string; asked: number; added: number; dropped: number; ok: boolean; note: string | null }[];
  n: Record<string, number>;
  from7d: Record<string, number>;
  streaks: { '3+': number; '7+': number };
  pushes7d: Record<string, number>;
}

export async function getSniffOverview(): Promise<SniffOverview> {
  const o = await rpc<any>('admin_sniff_overview');
  const keys = [
    'players_today',
    'players_week',
    'players_ever',
    'came_back_7d',
    'avg_score_today',
    'avg_right_7d',
    'perfect_7d',
    'bonus_7d',
    'sniffs_7d',
    'paws_7d',
    'out_of_time_7d',
    'waves_7d',
    'dares_7d',
    'reports_7d',
    'push_opens_7d',
    'daily_bones_7d',
    'perfect_bones_7d',
  ];
  return {
    config: o.config ?? {},
    dailyBones: num(o.daily_bones),
    store: {
      approved: num(o.store?.approved),
      draft: num(o.store?.draft),
      fresh: num(o.store?.fresh),
      daysLeft: num(o.store?.days_left),
      byCat: o.store?.by_cat ?? {},
    },
    drafts: (o.drafts ?? []).map(adminQ),
    reported: (o.reported ?? []).map(adminQ),
    days: (o.days ?? []).map((d: any) => ({ day: String(d.day), id: num(d.id), players: num(d.players), questions: (d.questions ?? []).map(adminQ) })),
    topups: (o.topups ?? []).map((t: any) => ({ at: String(t.at), model: String(t.model ?? ''), asked: num(t.asked), added: num(t.added), dropped: num(t.dropped), ok: !!t.ok, note: t.note ?? null })),
    n: Object.fromEntries(keys.map((k) => [k, num(o[k])])),
    from7d: o.from_7d ?? {},
    streaks: { '3+': num(o.streaks?.['3+']), '7+': num(o.streaks?.['7+']) },
    pushes7d: o.pushes_7d ?? {},
  };
}

export async function setSniffConfig(p: Record<string, unknown>): Promise<void> {
  await rpc('admin_set_sniff_config', { p });
}
export async function sniffQuestionAction(id: number | null, action: 'approve' | 'reject' | 'keep' | 'void' | 'edit' | 'add', p: Record<string, unknown> = {}): Promise<void> {
  await rpc('admin_sniff_question', { p_id: id, p_action: action, p });
}
export async function sniffApproveAll(): Promise<number> {
  return num(await rpc('admin_sniff_approve_all'));
}
export async function sniffSwap(setId: number, idx: number): Promise<void> {
  await rpc('admin_sniff_swap', { p_set: setId, p_idx: idx, p_new: null });
}
export async function sniffTopupNow(): Promise<void> {
  await rpc('admin_sniff_topup_now');
}
