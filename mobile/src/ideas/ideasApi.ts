import { supabase } from '../lib/supabase';

// Ideas for Hound (0438): a board people suggest on and heart, five labels,
// a push to everyone who hearted an idea when it ships, and once a month a
// one-tap question on Today.

export type IdeaTopic = 'game' | 'move' | 'fasting' | 'friends' | 'hound' | 'broken';
export type IdeaStatus = 'waiting' | 'new' | 'thinking' | 'planned' | 'building' | 'shipped' | 'bug' | 'hidden';

export const TOPICS: { id: IdeaTopic; label: string }[] = [
  { id: 'game', label: 'A game' },
  { id: 'move', label: 'Move' },
  { id: 'fasting', label: 'Fasting' },
  { id: 'friends', label: 'Friends & clubs' },
  { id: 'hound', label: 'Your hound' },
  { id: 'broken', label: 'Something’s broken' },
];
export const topicLabel = (t: string) => TOPICS.find((x) => x.id === t)?.label ?? t;

// The five labels, in order, and the one before approval.
export const STATUS_ORDER: IdeaStatus[] = ['new', 'thinking', 'planned', 'building', 'shipped'];
export const STATUS_LABEL: Record<string, string> = {
  waiting: 'Waiting for Steve',
  new: 'New',
  thinking: 'Thinking about it',
  planned: 'Planned',
  building: 'Building',
  shipped: 'Shipped',
  bug: 'Sent to Steve',
  hidden: 'Hidden',
};

export type Idea = {
  id: string;
  title: string;
  body: string;
  topic: IdeaTopic;
  game: string | null;
  status: IdeaStatus;
  hearts: number;
  voted: boolean;
  mine: boolean;
  by: string | null;
  reply: string | null;
  replyAt: string | null;
  createdAt: string;
  shippedAt: string | null;
  friends: string[];
};

export type IdeasBoard = { enabled: boolean; ideas: Idea[]; mine: Idea[] };
export type BoardTab = 'top' | 'new' | 'shipped';

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : null);

function idea(r: Row): Idea {
  return {
    id: String(r.id),
    title: String(r.title ?? r.body ?? ''),
    body: String(r.body ?? ''),
    topic: (r.topic as IdeaTopic) ?? 'game',
    game: str(r.game),
    status: (r.status as IdeaStatus) ?? 'new',
    hearts: Number(r.hearts ?? 0),
    voted: r.voted === true,
    mine: r.mine === true,
    by: str(r.by),
    reply: str(r.reply),
    replyAt: str(r.reply_at),
    createdAt: String(r.created_at ?? ''),
    shippedAt: str(r.shipped_at),
    friends: Array.isArray(r.friends) ? (r.friends as unknown[]).map(String) : [],
  };
}

function need() {
  if (!supabase) throw new Error('No connection.');
  return supabase;
}

export async function getIdeasBoard(tab: BoardTab): Promise<IdeasBoard> {
  const { data, error } = await need().rpc('ideas_board', { p_tab: tab });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  return {
    enabled: d.enabled !== false,
    ideas: ((d.ideas as Row[]) ?? []).map(idea),
    mine: ((d.mine as Row[]) ?? []).map(idea),
  };
}

export async function similarIdeas(text: string): Promise<Idea[]> {
  if (text.trim().length < 8) return [];
  const { data, error } = await need().rpc('idea_similar', { p_text: text });
  if (error) return [];
  return ((data as Row[]) ?? []).map(idea);
}

export async function submitIdea(body: string, topic: IdeaTopic, game?: string | null): Promise<{ id: string; bug: boolean }> {
  const { data, error } = await need().rpc('idea_submit', { p_body: body, p_topic: topic, p_game: game ?? null });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  return { id: String(d.id), bug: d.bug === true };
}

export async function voteIdea(id: string, on: boolean): Promise<number> {
  const { data, error } = await need().rpc('idea_vote', { p_idea: id, p_on: on });
  if (error) throw new Error(error.message);
  return Number((data as Row)?.hearts ?? 0);
}

export type IdeaAction =
  | 'board' | 'suggest_open' | 'submit' | 'detail' | 'question_seen' | 'question_close'
  | 'moment_seen' | 'moment_try' | 'moment_share' | 'howto_bulb' | 'push_open';

export function noteIdea(action: IdeaAction): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_idea', { p_action: action })).catch(() => {});
}

// ── Today ──

export type QuestionResults = { total: number; counts: number[] };
export type IdeaQuestion = { id: string; text: string; options: string[]; answer: number | null; results: QuestionResults | null };
export type IdeaMoment = { id: string; title: string; bones: number; hearts: number };
export type IdeasToday = { moment: IdeaMoment | null; question: IdeaQuestion | null };

const results = (r: unknown): QuestionResults | null =>
  r && typeof r === 'object'
    ? { total: Number((r as Row).total ?? 0), counts: (((r as Row).counts as unknown[]) ?? []).map(Number) }
    : null;

export async function getIdeasToday(): Promise<IdeasToday> {
  const { data, error } = await need().rpc('ideas_today');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  const m = d.moment as Row | undefined;
  const q = d.question as Row | undefined;
  return {
    moment: m ? { id: String(m.id), title: String(m.title ?? ''), bones: Number(m.bones ?? 0), hearts: Number(m.hearts ?? 0) } : null,
    question: q
      ? {
          id: String(q.id),
          text: String(q.text ?? ''),
          options: ((q.options as unknown[]) ?? []).map(String),
          answer: typeof q.answer === 'number' ? q.answer : null,
          results: results(q.results),
        }
      : null,
  };
}

export async function answerQuestion(id: string, option: number): Promise<{ answer: number; results: QuestionResults | null }> {
  const { data, error } = await need().rpc('idea_answer', { p_question: id, p_option: option });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  return { answer: Number(d.answer ?? option), results: results(d.results) };
}

export async function markMomentSeen(id: string): Promise<void> {
  await need().rpc('idea_moment_seen', { p_idea: id });
}

// ── Admin ──

export type AdminIdeaRow = {
  id: string;
  title: string;
  body: string;
  topic: string;
  status: string;
  reply: string | null;
  hearts: number;
  active: number;
  fresh: number;
};
export type AdminWaiting = { id: string; body: string; topic: string; game: string | null; bug: boolean; by: string | null; createdAt: string };
export type AdminQuestion = { id: string; text: string; options: string[]; live: boolean; endsAt: string; results: QuestionResults | null };
export type IdeasOverview = {
  config: { enabled: boolean; ship_bones: number; ship_push: boolean; per_day: number };
  week: { ideas: number; people: number; hearts: number; answers: number };
  totals: { ideas: number; on_board: number; shipped: number; bugs: number; voters: number };
  waiting: AdminWaiting[];
  board: AdminIdeaRow[];
  questions: AdminQuestion[];
  taps: Record<string, { n: number; people: number }>;
  bonesPaid: number;
};

export async function getIdeasOverview(): Promise<IdeasOverview> {
  const { data, error } = await need().rpc('admin_ideas_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Row;
  return {
    config: d.config as IdeasOverview['config'],
    week: d.week as IdeasOverview['week'],
    totals: d.totals as IdeasOverview['totals'],
    waiting: ((d.waiting as Row[]) ?? []).map((w) => ({
      id: String(w.id), body: String(w.body ?? ''), topic: String(w.topic ?? ''), game: str(w.game),
      bug: w.bug === true, by: str(w.by), createdAt: String(w.created_at ?? ''),
    })),
    board: ((d.board as Row[]) ?? []).map((b) => ({
      id: String(b.id), title: String(b.title ?? ''), body: String(b.body ?? ''), topic: String(b.topic ?? ''),
      status: String(b.status ?? 'new'), reply: str(b.reply),
      hearts: Number(b.hearts ?? 0), active: Number(b.active ?? 0), fresh: Number(b.new ?? 0),
    })),
    questions: ((d.questions as Row[]) ?? []).map((q) => ({
      id: String(q.id), text: String(q.text ?? ''), options: ((q.options as unknown[]) ?? []).map(String),
      live: q.live === true, endsAt: String(q.ends_at ?? ''), results: results(q.results),
    })),
    taps: (d.taps as IdeasOverview['taps']) ?? {},
    bonesPaid: Number(d.bones_paid ?? 0),
  };
}

export async function adminSetIdea(id: string, p: Record<string, unknown>): Promise<{ pushed: number }> {
  const { data, error } = await need().rpc('admin_idea_set', { p_idea: id, p });
  if (error) throw new Error(error.message);
  return { pushed: Number((data as Row)?.pushed ?? 0) };
}

export async function adminSetIdeaConfig(p: Record<string, unknown>): Promise<void> {
  const { error } = await need().rpc('admin_set_idea_config', { p });
  if (error) throw new Error(error.message);
}

export async function adminAskQuestion(text: string, options: string[], days = 30): Promise<void> {
  const { error } = await need().rpc('admin_idea_question', { p_text: text, p_options: options, p_days: days });
  if (error) throw new Error(error.message);
}

export async function adminEndQuestion(id: string): Promise<void> {
  const { error } = await need().rpc('admin_idea_question_end', { p_question: id });
  if (error) throw new Error(error.message);
}

export function ideasSummary(o: IdeasOverview): string {
  const w = o.waiting.length;
  return `${w ? `${w} waiting for you · ` : ''}${o.totals.on_board} on the board · ${o.week.hearts} hearts this week`;
}
