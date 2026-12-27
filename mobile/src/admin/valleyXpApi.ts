import { supabase } from '../lib/supabase';

// Bigger Valley XP (0512): the switch (one way on Admin, with an undo kept for
// us), the day's cap, the fading, each thing's XP, and What gets played.

export interface ValleyThing {
  id: string;
  grp: string;
  label: string;
  via: string;
  xp: number;
  afterN: number | null;
  afterXp: number | null;
  minSeconds: number | null;
  dayMax: number | null;
  enabled: boolean;
  fades: boolean;
  once: boolean;
}

export interface ValleyXp {
  big: boolean;
  bigAt: string | null;
  dayXpCap: number;
  secondPct: number;
  laterPct: number;
  lossPct: number;
  easyPct: number;
  paidLosses: number;
  bossRings: number;
  puzzlePts: number;
  placePts: number;
  doghousePts: number;
  buildPts: number;
  marksCap: number;
  things: ValleyThing[];
}

// null: the server doesn't have 0512 yet.
export async function getValleyXp(): Promise<ValleyXp | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_valley_overview');
  if (error || !d || !Array.isArray(d.things)) return null;
  return {
    big: !!d.big_xp,
    bigAt: d.big_at ?? null,
    dayXpCap: d.day_xp_cap ?? 500,
    secondPct: d.second_pct ?? 50,
    laterPct: d.later_pct ?? 25,
    lossPct: d.loss_pct ?? 25,
    easyPct: d.easy_pct ?? 50,
    paidLosses: d.paid_losses ?? 2,
    bossRings: d.boss_rings ?? 10,
    puzzlePts: d.puzzle_pts ?? 0,
    placePts: d.place_pts ?? 0,
    doghousePts: d.doghouse_pts ?? 0,
    buildPts: d.build_pts ?? 0,
    marksCap: d.marks_cap ?? 0,
    things: d.things.map((t: Record<string, unknown>) => ({
      id: String(t.id),
      grp: String(t.grp),
      label: String(t.label),
      via: String(t.via),
      xp: Number(t.xp ?? 0),
      afterN: t.after_n == null ? null : Number(t.after_n),
      afterXp: t.after_xp == null ? null : Number(t.after_xp),
      minSeconds: t.min_seconds == null ? null : Number(t.min_seconds),
      dayMax: t.day_max == null ? null : Number(t.day_max),
      enabled: t.enabled !== false,
      fades: !!t.fades,
      once: !!t.once,
    })),
  };
}

export interface BigPreview {
  on: boolean;
  bigAt: string | null;
  players: number;
  example: { level: number; points: number; nextAt: number } | null;
  active14d: number;
  activeNew: number;
  earnSince: string | null;
}

export async function getBigPreview(): Promise<BigPreview> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_big_preview');
  if (error) throw new Error(error.message);
  return toPreview(d);
}

function toPreview(d: Record<string, any> | null): BigPreview {
  return {
    on: !!d?.on,
    bigAt: d?.big_at ?? null,
    players: d?.players ?? 0,
    example: d?.example ? { level: d.example.level ?? 0, points: d.example.points ?? 0, nextAt: d.example.next_at ?? 0 } : null,
    active14d: d?.active_14d ?? 0,
    activeNew: d?.active_new ?? 0,
    earnSince: d?.earn_since ?? null,
  };
}

// On copies everyone's points and triples them; off puts the copy back.
export async function setBigXp(on: boolean): Promise<BigPreview> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_set_big_xp', { p_on: on });
  if (error) throw new Error(error.message);
  return toPreview(data);
}

export interface ValleyXpNumbers {
  day_xp_cap?: number;
  second_pct?: number;
  later_pct?: number;
  loss_pct?: number;
  easy_pct?: number;
  paid_losses?: number;
  boss_rings?: number;
  puzzle_pts?: number;
}

export async function setValleyXpNumbers(numbers: ValleyXpNumbers): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_valley', { p_xp_enabled: null, p_xp_per_level: null, p_numbers: numbers });
  if (error) throw new Error(error.message);
}

export async function setValleyThing(
  id: string,
  change: { xp?: number; minSeconds?: number; dayMax?: number; enabled?: boolean; afterN?: number; afterXp?: number }
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_valley_thing', {
    p_id: id,
    p_xp: change.xp ?? null,
    p_min_seconds: change.minSeconds ?? null,
    p_day_max: change.dayMax ?? null,
    p_enabled: change.enabled ?? null,
    p_after_n: change.afterN ?? null,
    p_after_xp: change.afterXp ?? null,
  });
  if (error) throw new Error(error.message);
}

export interface UsageThing {
  id: string;
  label: string;
  xp: number;
  xpPeople: number;
  plays: number;
  wins: number;
  people: number;
  free: number;
  easy: number;
  capped: number;
}

export interface ValleyUsage {
  days: number;
  things: UsageThing[];
  cap: number;
  big: boolean;
  cappedPeople: number;
  playsAfterCap: number;
  medianDayXp: number;
  level10People: number;
  level10Days: number | null;
  earnSince: string | null;
  xpSince: string | null;
}

// null: the server doesn't have 0512 yet.
export async function getValleyUsage(days: 7 | 30): Promise<ValleyUsage | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_usage', { p_days: days });
  if (error || !d) return null;
  return {
    days: d.days ?? days,
    things: (Array.isArray(d.things) ? d.things : []).map((t: Record<string, unknown>) => ({
      id: String(t.id),
      label: String(t.label ?? t.id),
      xp: Number(t.xp ?? 0),
      xpPeople: Number(t.xp_people ?? 0),
      plays: Number(t.plays ?? 0),
      wins: Number(t.wins ?? 0),
      people: Number(t.people ?? 0),
      free: Number(t.free ?? 0),
      easy: Number(t.easy ?? 0),
      capped: Number(t.capped ?? 0),
    })),
    cap: d.cap ?? 500,
    big: !!d.big,
    cappedPeople: d.capped_people ?? 0,
    playsAfterCap: d.plays_after_cap ?? 0,
    medianDayXp: d.median_day_xp ?? 0,
    level10People: d.level10_people ?? 0,
    level10Days: d.level10_days ?? null,
    earnSince: d.earn_since ?? null,
    xpSince: d.xp_since ?? null,
  };
}
