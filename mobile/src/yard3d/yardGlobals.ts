import { supabase } from '../lib/supabase';

// Global challenges in the yard (0448; Steve, Dec 2026: "I want to be able to
// put a different global challenge on the yard to make it easier to get to";
// the design canvas's FG1-5). An admin puts up to 2 On Today (todaySlots); the
// yard shows one as a prop at the driveway: a garden globe, a putting green, a ball cart
// or a yard sign, by the game's kind unless Admin picked one. Everyone who can
// see it gets it, in it or not (Steve: "the prop HAS to show people already in
// it ... They would have no indicator that they're in one").

export type YardProp = 'globe' | 'green' | 'cart' | 'sign';
export type YardGlobal = {
  id: string;
  name: string;
  kind: string;
  prop: YardProp;
  order: number;
  startsAt: string;
  endsAt: string;
  joined: boolean;
  canJoin: boolean;
  // Tapped in the yard or opened its page, ever: "You're in!" until then.
  opened: boolean;
  players: number;
  friends: string[];
  friendsN: number;
};

const GREEN = new Set(['golf', 'puttputt', 'range']);
const CART = new Set(['breakaway', 'football', 'shootout', 'derby', 'baseball', 'hoops', 'horse', 'dunk', 'threept', 'nets', 'cricket', 'soccer', 'bowling', 'ramproll']);
const GLOBE = new Set(['distance', 'journey']);

// The prop a Global gets by its kind: Walk Around the World (and any distance
// race) the globe, the golf games the putting green, the ball games the cart,
// the rest a yard sign with the game's name.
export function propFor(kind: string, worldTour: boolean, override: string | null | undefined): YardProp {
  if (override === 'globe' || override === 'green' || override === 'cart' || override === 'sign') return override;
  if (worldTour || GLOBE.has(kind)) return 'globe';
  if (GREEN.has(kind)) return 'green';
  if (CART.has(kind)) return 'cart';
  return 'sign';
}

export const PROP_NAMES: Record<YardProp, string> = { globe: 'Globe', green: 'Putting green', cart: 'Ball cart', sign: 'Yard sign' };

type Row = Record<string, unknown>;
function row(r: Row): YardGlobal {
  return {
    id: String(r.id),
    name: String(r.name ?? 'Global challenge'),
    kind: String(r.kind ?? ''),
    prop: propFor(String(r.kind ?? ''), r.world_tour === true, r.prop as string | null),
    order: Number(r.order ?? 0),
    startsAt: String(r.starts_at ?? ''),
    endsAt: String(r.ends_at ?? ''),
    joined: r.joined === true,
    canJoin: r.can_join === true,
    opened: r.opened === true,
    players: Number(r.players ?? 0),
    friends: Array.isArray(r.friends) ? (r.friends as unknown[]).map(String).filter(Boolean) : [],
    friendsN: Number(r.friends_n ?? 0),
  };
}

let cache: YardGlobal[] | null = null;
const listeners = new Set<(s: YardGlobal[]) => void>();
export const cachedYardGlobals = () => cache;
export function onYardGlobals(f: (s: YardGlobal[]) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export async function getYardGlobals(): Promise<YardGlobal[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('yard_globals');
  // A server before 0448 has no such call: nothing in the yard.
  if (error) return cache ?? [];
  cache = Array.isArray(data) ? (data as Row[]).map(row) : [];
  listeners.forEach((f) => f(cache!));
  return cache;
}

// Mark one opened here at once (the server keeps it from the note), so
// "You're in!" goes the moment it's tapped.
export function markYardGlobalOpened(id: string) {
  if (!cache) return;
  cache = cache.map((g) => (g.id === id ? { ...g, opened: true } : g));
  listeners.forEach((f) => f(cache!));
}

export function noteYardGlobal(id: string, action: 'seen' | 'tap' | 'open' | 'join'): void {
  if (!supabase) return;
  if (action === 'tap' || action === 'open') markYardGlobalOpened(id);
  supabase.rpc('note_yard_global', { p_challenge: id, p_action: action }).then(
    () => {},
    () => {},
  );
}


// Admin's On Today slots (Steve, Dec 31 2026: "one or two things max"):
// the first two in Admin's order. Admin keeps it to two; a third left on from
// before is never shown.
export const TODAY_SLOTS = 2;
export function todaySlots(list: YardGlobal[]): YardGlobal[] {
  return [...list].sort((a, b) => a.order - b.order).slice(0, TODAY_SLOTS);
}

// What the yard's prop shows, from the two slots only, never by the day:
// - 'new': a slot they were put in and haven't opened ("You're in!": Steve
//   adds power users straight in);
// - 'try': the first slot they could join, with how many there are to try
//   (the sheet has the other one);
// - 'yours': in both, the first slot, a shortcut to it;
// nothing with no slots. On a new account's quiet first day, no invitation.
export type YardPick = { g: YardGlobal; mode: 'new' | 'try' | 'yours'; tries: YardGlobal[] };
export function pickYardGlobal(list: YardGlobal[], quiet = false): YardPick | null {
  const slots = todaySlots(list);
  const tries = slots.filter((g) => !g.joined && g.canJoin);
  const unopened = slots.find((g) => g.joined && !g.opened);
  if (unopened) return { g: unopened, mode: 'new', tries };
  if (tries.length && !quiet) return { g: tries[0], mode: 'try', tries };
  const mine = slots.find((g) => g.joined);
  if (mine) return { g: mine, mode: 'yours', tries: [] };
  return null;
}

// The day of the Global, for the sheet: "Day 3 of 30".
export function dayOf(g: YardGlobal, now = new Date()): { day: number; days: number } {
  const s = new Date(g.startsAt).getTime();
  const e = new Date(g.endsAt).getTime();
  const days = Math.max(1, Math.round((e - s) / 86_400_000));
  const day = Math.max(1, Math.min(days, Math.floor((now.getTime() - s) / 86_400_000) + 1));
  return { day, days };
}

// Admin.
export type YardGlobalAdmin = {
  id: string;
  name: string;
  kind: string;
  worldTour: boolean;
  startsAt: string;
  endsAt: string;
  on: boolean;
  prop: YardProp | null;
  order: number;
  players: number;
  seen: number;
  tapped: number;
  joined: number;
  unopened: number;
};
export type YardGlobalsOverview = { max: number; globals: YardGlobalAdmin[]; week: { seen: number; tapped: number; joined: number } };

function overview(d: unknown): YardGlobalsOverview {
  const o = (d ?? {}) as Row;
  const w = (o.week ?? {}) as Row;
  return {
    max: Number(o.max ?? 3),
    globals: (Array.isArray(o.globals) ? (o.globals as Row[]) : []).map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ''),
      kind: String(r.kind ?? ''),
      worldTour: r.world_tour === true,
      startsAt: String(r.starts_at ?? ''),
      endsAt: String(r.ends_at ?? ''),
      on: r.yard_on === true,
      prop: (r.prop as YardProp | null) ?? null,
      order: Number(r.order ?? 0),
      players: Number(r.players ?? 0),
      seen: Number(r.seen ?? 0),
      tapped: Number(r.tapped ?? 0),
      joined: Number(r.joined ?? 0),
      unopened: Number(r.unopened ?? 0),
    })),
    week: { seen: Number(w.seen ?? 0), tapped: Number(w.tapped ?? 0), joined: Number(w.joined ?? 0) },
  };
}

export async function adminYardGlobals(): Promise<YardGlobalsOverview> {
  if (!supabase) throw new Error('No server');
  const { data, error } = await supabase.rpc('admin_yard_globals_overview');
  if (error) throw new Error(error.message);
  return overview(data);
}

export async function adminSetYardGlobal(id: string, on: boolean, prop: YardProp | null, order?: number): Promise<YardGlobalsOverview> {
  if (!supabase) throw new Error('No server');
  const { data, error } = await supabase.rpc('admin_set_yard_global', { p_challenge: id, p_on: on, p_prop: prop ?? 'auto', p_order: order ?? null });
  if (error) throw new Error(error.message);
  return overview(data);
}

// The yard sign's words: the Global's own name (Steve, Dec 2026: the sign read
// "STEPS", the kind's short name, for Christmas Movement), on one line, or on
// two balanced at a space when it's long.
export function signLines(name: string): string[] {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, 26);
  if (n.length <= 11 || !n.includes(' ')) return [n];
  const words = n.split(' ');
  let best: [string, string] = [n, ''];
  let worst = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const m = Math.max(a.length, b.length);
    if (m < worst) {
      worst = m;
      best = [a, b];
    }
  }
  return best;
}
