import { supabase } from '../lib/supabase';

// Hound Range (0364_range_kind.sql, 0365_hound_range.sql): a target driving
// range. Seven ringed targets from 25 to 200 yards; you drag the line to
// where you want the ball to stop, then stop the swing meter. The server
// flies every ball (range_fly) and scores it by the day's game, the same for
// everyone: Target Points, Around the Range, Closest to the Lit Target or
// Long Bomb. 6 free balls a day, +2 per 1,500 Move points, up to 18 (Admin's
// numbers). Strength Move points give Power (+10 yards up top), cardio
// Steady (less wobble). One golden ball a day (×3); a sponsor's named target
// scores ×2. Bays: up to 4 friends ranked together.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireClient().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

export type RangeGame = 'points' | 'around' | 'lit' | 'long';
export type RangeClub = 'wedge' | 'iron' | 'driver';
export type RangeRing = 'bull' | 'mid' | 'outer';

export const GAMES: RangeGame[] = ['points', 'around', 'lit', 'long'];
export const GAME_NAME: Record<RangeGame, string> = {
  points: 'Target Points',
  around: 'Around the Range',
  lit: 'Closest to the Lit Target',
  long: 'Long Bomb',
};
export const GAME_LINE: Record<RangeGame, string> = {
  points: 'Any target scores: the farther, the more, ×3 in the bull.',
  around: '25, 50 … 200 in order: only the one you’re on scores. +50 a lap.',
  lit: 'One target is lit, a new one every ball: the closer to its middle, the more.',
  long: 'Land in a target: its yards ÷ 4, twice that in a bull.',
};
// The rule in a few words, under the game's name (Steve, Dec 2026: "too
// much data/words around the screen").
export const GAME_SHORT: Record<RangeGame, string> = {
  points: 'farther scores more, bull ×3',
  around: 'in order, 25 to 200',
  lit: 'closest to the lit one, new each ball',
  long: 'yards ÷ 4, bull ×2',
};
export const CLUB_NAME: Record<RangeClub, string> = { wedge: 'Wedge', iron: 'Iron', driver: 'Driver' };

export interface RangeTarget {
  yd: number;
  // Yards left (-) or right (+) of the middle.
  x: number;
  // The outer ring's radius, in yards.
  r: number;
  base: number;
}

export interface ClubRange {
  id: RangeClub;
  lo: number;
  hi: number;
  apex: number;
}

export interface RangeBallRow {
  ball: number;
  club: RangeClub;
  target: number | null;
  ring: RangeRing | null;
  points: number;
  golden: boolean;
  sponsor: boolean;
  d: number;
  x: number;
}

export interface RangeBay {
  id: string;
  name: string;
  mine: boolean;
  score: number;
  members: { userId: string; name: string; total: number; isMe: boolean }[];
}

export interface RangePrizes {
  places: number[];
  top10: number;
}

export interface RangeState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  isGlobal: boolean;
  game: RangeGame;
  tomorrow: RangeGame | null;
  rotation: RangeGame[];
  lit: number;
  aroundNext: number;
  wind: { x: number; y: number };
  targets: RangeTarget[];
  clubs: ClubRange[];
  points: number;
  bucket: { balls: number; used: number; free: number; per: number; ballsPer: number; max: number; nextAt: number | null };
  perks: { power: boolean; steady: boolean; powerYd: number; strengthPts: number; cardioPts: number; powerNeed: number; steadyNeed: number };
  golden: { ball: number; mult: number; used: boolean; next: boolean };
  sponsorMult: number;
  sponsorTarget: number | null;
  balls: RangeBallRow[];
  todayScore: number;
  coinsToday: number;
  total: number;
  bestDay: number;
  bulls: number;
  rank: number | null;
  players: number;
  prizes: RangePrizes | null;
  bay: RangeBay | null;
  friendBays: { id: string; name: string; by: string; members: number }[];
  reason: string | null;
}

const asGame = (g: unknown): RangeGame => (GAMES.includes(g as RangeGame) ? (g as RangeGame) : 'points');

function toBay(b: any): RangeBay | null {
  if (!b) return null;
  return {
    id: String(b.id),
    name: String(b.name ?? ''),
    mine: !!b.mine,
    score: num(b.score),
    members: (b.members ?? []).map((m: any) => ({ userId: String(m.user_id), name: String(m.name ?? ''), total: num(m.total), isMe: !!m.is_me })),
  };
}

export function toRangeState(d: any): RangeState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no) || 1,
    days: num(d?.days),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    isGlobal: !!d?.is_global,
    game: asGame(d?.game),
    tomorrow: d?.tomorrow ? asGame(d.tomorrow) : null,
    rotation: ((d?.rotation ?? GAMES) as unknown[]).map(asGame),
    lit: num(d?.lit) || 150,
    aroundNext: num(d?.around_next) || 25,
    wind: { x: num(d?.wind?.x), y: num(d?.wind?.y) },
    targets: (d?.targets ?? []).map((t: any) => ({ yd: num(t.yd), x: num(t.x), r: num(t.r), base: num(t.base) })),
    clubs: (d?.clubs ?? []).map((c: any) => ({ id: c.id as RangeClub, lo: num(c.lo), hi: num(c.hi), apex: num(c.apex) })),
    points: num(d?.points),
    bucket: {
      balls: num(d?.bucket?.balls),
      used: num(d?.bucket?.used),
      free: num(d?.bucket?.free),
      per: num(d?.bucket?.per) || 1500,
      ballsPer: num(d?.bucket?.balls_per) || 2,
      max: num(d?.bucket?.max),
      nextAt: numOrNull(d?.bucket?.next_at),
    },
    perks: {
      power: !!d?.perks?.power,
      steady: !!d?.perks?.steady,
      powerYd: num(d?.perks?.power_yd),
      strengthPts: num(d?.perks?.strength_pts),
      cardioPts: num(d?.perks?.cardio_pts),
      powerNeed: num(d?.perks?.power_need),
      steadyNeed: num(d?.perks?.steady_need),
    },
    golden: { ball: num(d?.golden?.ball), mult: num(d?.golden?.mult) || 3, used: !!d?.golden?.used, next: !!d?.golden?.next },
    sponsorMult: num(d?.sponsor_mult) || 2,
    sponsorTarget: numOrNull(d?.sponsor_target),
    balls: (d?.balls ?? []).map((b: any) => ({
      ball: num(b.ball),
      club: b.club as RangeClub,
      target: numOrNull(b.target),
      ring: (b.ring ?? null) as RangeRing | null,
      points: num(b.points),
      golden: !!b.golden,
      sponsor: !!b.sponsor,
      d: num(b.d),
      x: num(b.x),
    })),
    todayScore: num(d?.today_score),
    coinsToday: num(d?.coins_today),
    total: num(d?.total),
    bestDay: num(d?.best_day),
    bulls: num(d?.bulls),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: d?.prizes ? { places: (d.prizes.places ?? []).map(num), top10: num(d.prizes.top10) } : null,
    bay: toBay(d?.bay),
    friendBays: (d?.friend_bays ?? []).map((b: any) => ({ id: String(b.id), name: String(b.name), by: String(b.by ?? ''), members: num(b.members) })),
    reason: d?.reason ?? null,
  };
}

// Balls left in today's bucket.
export function ballsLeft(s: RangeState): number {
  if (!s.joined || s.over || !s.started || s.reason) return 0;
  return Math.max(0, s.bucket.balls - s.bucket.used);
}

export async function getRangeState(challengeId: string, steps?: number | null): Promise<RangeState> {
  return toRangeState(await rpc('range_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface RangeFlight {
  club: RangeClub;
  aim: number;
  yards: number;
  carry: number;
  side: number;
  d: number;
  x: number;
  apex: number;
  green: boolean;
  target: number | null;
  ring: RangeRing | null;
  onNext: boolean;
  litOff: number | null;
}

export interface RangeHit {
  ball: number;
  points: number;
  coins: number;
  golden: boolean;
  sponsor: boolean;
  target: number | null;
  ring: RangeRing | null;
  // Closest to the Lit Target: the target that was lit for this ball (0412:
  // a new one lights after every ball).
  lit: number | null;
  flight: RangeFlight;
  state: RangeState;
}

// aim: degrees off straight (+ right); yards: where you want it to stop;
// timing: -100..100 from the swing meter (0 dead centre, within 12 green).
export async function rangeHit(challengeId: string, club: RangeClub, aim: number, yards: number, timing: number): Promise<RangeHit> {
  const d = await rpc('range_hit', {
    p_challenge: challengeId,
    p_club: club,
    p_aim: Math.round(aim * 100) / 100,
    p_yards: Math.round(yards),
    p_timing: Math.round(timing),
  });
  const f = d?.flight ?? {};
  return {
    ball: num(d?.ball),
    points: num(d?.points),
    coins: num(d?.coins),
    golden: !!d?.golden,
    lit: numOrNull(d?.flight?.lit),
    sponsor: !!d?.sponsor,
    target: numOrNull(d?.target),
    ring: (d?.ring ?? null) as RangeRing | null,
    flight: {
      club: (f.club ?? club) as RangeClub,
      aim: num(f.aim),
      yards: num(f.yards),
      carry: num(f.carry),
      side: num(f.side),
      d: num(f.d),
      x: num(f.x),
      apex: num(f.apex) || 80,
      green: !!f.green,
      target: numOrNull(f.target),
      ring: (f.ring ?? null) as RangeRing | null,
      onNext: !!f.on_next,
      litOff: numOrNull(f.lit_off),
    },
    state: toRangeState(d?.state),
  };
}

// The line under the range after a ball.
// Around the Range says why a ball on another target scored nothing (Steve,
// Dec 2026: "I started hitting the balls and didnt get any points and
// realized it was around the Range"): `aroundOn` is the target you're on.
export function hitLine(h: RangeHit, game: RangeGame, aroundOn?: number | null): string {
  const ring = h.ring === 'bull' ? 'Bullseye' : h.ring === 'mid' ? 'Middle ring' : h.ring === 'outer' ? 'Outer ring' : null;
  const around = game === 'around' && aroundOn != null && !h.flight.onNext;
  const where =
    game === 'lit' && h.flight.litOff != null
      ? `${h.flight.litOff.toFixed(1)} yd from the lit target`
      : around && h.target != null
        ? `On the ${h.target}, but only the ${aroundOn} scores now`
        : around
          ? `${Math.round(h.flight.d)} yd, missed the ${aroundOn}`
          : h.target != null && ring
            ? `${ring} on the ${h.target}`
            : `${Math.round(h.flight.d)} yd, missed the targets`;
  const extras = [h.sponsor ? 'sponsor’s target ×2' : null, h.golden ? 'golden ball ×3' : null].filter(Boolean).join(' · ');
  return `${where} · ${h.points} pts${extras ? ` · ${extras}` : ''}`;
}

// ── The board ──

export type RangeTab = 'top' | 'friends' | 'bays';

export interface RangeBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  country: string | null;
  pos: number;
  tied: boolean;
  total: number;
  today: number;
  bestDay: number;
  bulls: number;
  isMe: boolean;
  isFriend: boolean;
}

export interface RangeBoardBay {
  id: string;
  name: string;
  score: number;
  pos: number;
  mine: boolean;
  members: string[];
}

export interface RangeBoard {
  rows: RangeBoardRow[];
  bays: RangeBoardBay[];
  players: number;
  more: number;
  status: 'live' | 'final' | 'upcoming';
}

export async function getRangeBoard(challengeId: string, tab: RangeTab = 'top'): Promise<RangeBoard> {
  const d = await rpc('range_board', { p_challenge: challengeId, p_tab: tab });
  return {
    rows: (d?.rows ?? []).map((r: any) => ({
      userId: String(r.user_id ?? ''),
      name: String(r.name ?? ''),
      initials: String(r.initials ?? ''),
      iconId: r.icon_id ?? null,
      frameId: r.frame_id ?? null,
      backgroundId: r.background_id ?? null,
      country: r.country ?? null,
      pos: num(r.pos),
      tied: !!r.tied,
      total: num(r.total),
      today: num(r.today),
      bestDay: num(r.best_day),
      bulls: num(r.bulls),
      isMe: !!r.is_me,
      isFriend: !!r.is_friend,
    })),
    bays: (d?.bays ?? []).map((b: any) => ({
      id: String(b.id),
      name: String(b.name),
      score: num(b.score),
      pos: num(b.pos),
      mine: !!b.mine,
      members: (b.members ?? []).map(String),
    })),
    players: num(d?.played ?? d?.field),
    more: num(d?.more),
    status: d?.status === 'final' ? 'final' : d?.status === 'upcoming' ? 'upcoming' : 'live',
  };
}

// ── Bays ──

export async function createBay(challengeId: string, name: string): Promise<RangeBay | null> {
  return toBay(await rpc('range_bay_create', { p_challenge: challengeId, p_name: name }));
}

export async function joinBay(bayId: string): Promise<RangeBay | null> {
  return toBay(await rpc('range_bay_join', { p_bay: bayId }));
}

export async function leaveBay(challengeId: string): Promise<void> {
  await rpc('range_bay_leave', { p_challenge: challengeId });
}

// ── Setting it up ──

export const DEFAULT_RANGE_PRIZES: RangePrizes = { places: [500, 300, 200], top10: 100 };

export async function setupGlobalRange(challengeId: string, prizes: RangePrizes | null, rotation: RangeGame[] | null): Promise<void> {
  await rpc('range_setup_global', { p_challenge: challengeId, p_prizes: prizes, p_rotation: rotation });
}

// A friends' or community game's games, the creator's pick in Create.
export async function setupRange(challengeId: string, rotation: RangeGame[]): Promise<void> {
  await rpc('range_setup', { p_challenge: challengeId, p_rotation: rotation });
}

// ── Admin ──

export interface RangeConfig {
  free_balls: number;
  per_pts: number;
  balls_per: number;
  max_balls: number;
  power_need: number;
  steady_need: number;
  power_yd: number;
  golden_mult: number;
  sponsor_mult: number;
  paw_rate: number;
  // Balls a visit to the sponsor's page gives, once a day (0369).
  sponsor_balls?: number;
}

export interface RangeOverview {
  gamesLive: number;
  gamesAll: number;
  globalsAll: number;
  players: number;
  playedEver: number;
  players7d: number;
  balls7d: number;
  days7d: number;
  avgBallsDay: number | null;
  moveBalls7d: number;
  byGame: Partial<Record<RangeGame, { days: number; avg: number }>>;
  clubs7d: Record<RangeClub, number>;
  rings7d: { bull: number; mid: number; outer: number; miss: number };
  green7d: number;
  power7d: number;
  steady7d: number;
  golden7d: number;
  sponsorHits7d: number;
  coins7d: number;
  bays: number;
  inBays: number;
  bestDay7d: { score: number; name: string } | null;
  prizeBonesAll: number;
  config: RangeConfig;
}

export async function getRangeOverview(): Promise<RangeOverview | null> {
  const { data, error } = await requireClient().rpc('admin_range_overview');
  if (error || !data) return null;
  const d = data as any;
  const byGame: RangeOverview['byGame'] = {};
  for (const g of GAMES) if (d.by_game?.[g]) byGame[g] = { days: num(d.by_game[g].days), avg: num(d.by_game[g].avg) };
  return {
    gamesLive: num(d.games_live),
    gamesAll: num(d.games_all),
    globalsAll: num(d.globals_all),
    players: num(d.players),
    playedEver: num(d.played_ever),
    players7d: num(d.players_7d),
    balls7d: num(d.balls_7d),
    days7d: num(d.days_7d),
    avgBallsDay: numOrNull(d.avg_balls_day),
    moveBalls7d: num(d.move_balls_7d),
    byGame,
    clubs7d: { wedge: num(d.clubs_7d?.wedge), iron: num(d.clubs_7d?.iron), driver: num(d.clubs_7d?.driver) },
    rings7d: { bull: num(d.rings_7d?.bull), mid: num(d.rings_7d?.mid), outer: num(d.rings_7d?.outer), miss: num(d.rings_7d?.miss) },
    green7d: num(d.green_7d),
    power7d: num(d.power_7d),
    steady7d: num(d.steady_7d),
    golden7d: num(d.golden_7d),
    sponsorHits7d: num(d.sponsor_hits_7d),
    coins7d: num(d.coins_7d),
    bays: num(d.bays),
    inBays: num(d.in_bays),
    bestDay7d: d.best_day_7d ? { score: num(d.best_day_7d.score), name: String(d.best_day_7d.name ?? '') } : null,
    prizeBonesAll: num(d.prize_bones_all),
    config: d.config as RangeConfig,
  };
}

export async function setRangeConfig(patch: Partial<RangeConfig>): Promise<RangeConfig> {
  return (await rpc('admin_set_range_config', { p_config: patch })) as RangeConfig;
}

export function rangeSummary(o: RangeOverview): string {
  return `${o.players7d} hit this week · ${o.balls7d.toLocaleString()} balls · ${o.rings7d.bull} bullseyes`;
}

// ── The sponsor's bonus ball (0369) ──
// Tap the sponsor between balls or after your last one; back from their page,
// a ball more today, once a day. Before 0369 (or with no sponsor) there's
// no offer, and the tap only opens their page.

export interface RangeSponsorOffer {
  balls: number;
  done: boolean;
}

export async function getRangeSponsorOffer(challengeId: string): Promise<RangeSponsorOffer> {
  try {
    const d = await rpc('range_sponsor_offer', { p_challenge: challengeId });
    return { balls: num(d?.balls), done: !!d?.done };
  } catch {
    return { balls: 0, done: false };
  }
}

export async function rangeSponsorVisit(challengeId: string): Promise<number> {
  const d = await rpc('range_sponsor_visit', { p_challenge: challengeId });
  return num(d?.balls);
}
