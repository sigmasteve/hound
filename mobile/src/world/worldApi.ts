import { supabase } from '../lib/supabase';
import type { WorldStop } from './geo';

// Walk Around the World's reads and notes (0402_world_tour.sql).

export interface WorldStopState extends WorldStop {
  fromCountry: number | null;
  by: string | null;
  // One of my passport's stamps: I walked in the leg that got us here.
  mine: boolean;
}

export interface WorldMoment {
  lap: number;
  stop: number;
  day: number;
  totalMi: number;
  fromCountry: number;
  by: string | null;
  byMe: boolean;
  reachedAt: string;
}

// A lap round the world, on the records board: days for 24,901 miles.
export interface WorldRecord {
  challengeId: string;
  name: string;
  lap: number;
  days: number;
  walkers: number;
  finishedAt: string;
  here: boolean;
}

export interface WorldState {
  goal: number;
  total: number;
  // The lap the pack is on (2 once it's been round once), and how far into it.
  lap: number;
  lapTotal: number;
  lapStartedAt: string;
  laps: number;
  records: WorldRecord[];
  today: number;
  mine: number;
  day: number;
  days: number;
  over: boolean;
  walkers: number;
  myRank: number | null;
  stops: WorldStopState[];
  countries: { code: string; miles: number; hounds: number }[];
  countryCount: number;
  moment: WorldMoment | null;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

function client() {
  if (!supabase) throw new Error('Not connected.');
  return supabase;
}

// Null when the challenge isn't a world tour (or 0402 hasn't run).
export async function getWorldState(challengeId: string): Promise<WorldState | null> {
  const { data, error } = await client().rpc('world_state', { p_challenge: challengeId });
  if (error) {
    if (/world_state/.test(error.message)) return null;
    throw new Error(error.message);
  }
  const d = data as any;
  if (!d) return null;
  return {
    goal: num(d.goal),
    total: num(d.total),
    lap: num(d.lap) || 1,
    lapTotal: num(d.lapTotal ?? d.total),
    lapStartedAt: String(d.lapStartedAt ?? ''),
    laps: num(d.laps),
    records: ((d.records ?? []) as any[]).map((r) => ({
      challengeId: String(r.challengeId),
      name: String(r.name ?? ''),
      lap: num(r.lap),
      days: num(r.days),
      walkers: num(r.walkers),
      finishedAt: String(r.finishedAt ?? ''),
      here: !!r.here,
    })),
    today: num(d.today),
    mine: num(d.mine),
    day: num(d.day),
    days: num(d.days),
    over: !!d.over,
    walkers: num(d.walkers),
    myRank: d.myRank == null ? null : num(d.myRank),
    stops: ((d.stops ?? []) as any[]).map((s) => ({
      no: num(s.no),
      city: String(s.city),
      country: String(s.country),
      a3: s.a3 ? String(s.a3) : null,
      countryName: String(s.countryName ?? s.country),
      lon: num(s.lon),
      lat: num(s.lat),
      landmark: String(s.landmark ?? ''),
      big: !!s.big,
      at: num(s.at),
      reachedDay: s.reachedDay == null ? null : num(s.reachedDay),
      reachedAt: s.reachedAt ? String(s.reachedAt) : null,
      fromCountry: s.fromCountry == null ? null : num(s.fromCountry),
      by: s.by ? String(s.by) : null,
      mine: !!s.mine,
    })),
    countries: ((d.countries ?? []) as any[]).map((c) => ({ code: String(c.code), miles: num(c.miles), hounds: num(c.hounds) })),
    countryCount: num(d.countryCount),
    moment: d.moment
      ? {
          lap: num(d.moment.lap) || 1,
          stop: num(d.moment.stop),
          day: num(d.moment.day),
          totalMi: num(d.moment.totalMi),
          fromCountry: num(d.moment.fromCountry),
          by: d.moment.by ? String(d.moment.by) : null,
          byMe: !!d.moment.byMe,
          reachedAt: String(d.moment.reachedAt ?? ''),
        }
      : null,
  };
}

export async function noteWorldMoment(challengeId: string, lap: number, stop: number, action: 'seen' | 'stamp' | 'share'): Promise<void> {
  const { error } = await client().rpc('note_world_moment', { p_challenge: challengeId, p_lap: lap, p_stop: stop, p_action: action });
  if (error) throw new Error(error.message);
}

export function noteWorld(challengeId: string, kind: 'map' | 'globe' | 'spin' | 'passport'): void {
  supabase?.rpc('note_world', { p_challenge: challengeId, p_kind: kind }).then(
    () => {},
    () => {},
  );
}

export function noteWorldPushOpen(challengeId: string, lap: number, stop: number): void {
  supabase?.rpc('note_world_push_open', { p_challenge: challengeId, p_lap: lap, p_stop: stop }).then(
    () => {},
    () => {},
  );
}

// ── Admin ──

export interface WorldAdmin {
  challenges: {
    id: string;
    name: string;
    goal: number;
    live: boolean;
    total: number;
    reached: number;
    laps: number;
    fastestDays: number | null;
    last: string | null;
    pushes: number;
    opened: number;
    seen: number;
    stamped: number;
    shared: number;
  }[];
  views: Record<string, { people: number; times: number }>;
  globetrotters: number;
}

export async function getWorldAdmin(): Promise<WorldAdmin> {
  const { data, error } = await client().rpc('admin_world_overview');
  if (error) throw new Error(error.message);
  const d = data as any;
  return {
    challenges: ((d?.challenges ?? []) as any[]).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      goal: num(c.goal),
      live: !!c.live,
      total: num(c.total),
      reached: num(c.reached),
      laps: num(c.laps),
      fastestDays: c.fastestDays == null ? null : num(c.fastestDays),
      last: c.last ? String(c.last) : null,
      pushes: num(c.pushes),
      opened: num(c.opened),
      seen: num(c.seen),
      stamped: num(c.stamped),
      shared: num(c.shared),
    })),
    views: Object.fromEntries(Object.entries(d?.views ?? {}).map(([k, v]: [string, any]) => [k, { people: num(v?.people), times: num(v?.times) }])),
    globetrotters: num(d?.globetrotters),
  };
}

export async function setWorldTour(challengeId: string, on: boolean): Promise<void> {
  const { error } = await client().rpc('admin_set_world_tour', { p_challenge: challengeId, p_on: on });
  if (error) throw new Error(error.message);
}
