import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { ChallengeKind } from '../data/sampleData';
import { levelProgressForXp, xpForLevel } from './leveling';

// Starting a game opens by Hound level (0421; Steve, Dec 2026: "instead of
// gating them by bones, can we gate by Levels within Hound? ... everyone
// can still join ... They just cannot start them"). The server says each
// game's level and whether you can start it now (my_game_levels), and
// refuses to make one above your level (challenge_unlock_guard); this is
// what the app shows. With Admin's switch off, the old Bones gates
// (`on` false: each game's `bones` against `earned`).

export interface GameLevelInfo {
  level: number;
  bones: number | null;
  kept: boolean;
  open: boolean;
}

export interface GameLevels {
  on: boolean;
  level: number;
  xp: number;
  earned: number;
  bypass: boolean;
  games: Partial<Record<ChallengeKind, GameLevelInfo>>;
}

// The levels 0421 starts with, for the first open before the server's
// answer (and Hound on a phone that can't reach it). Admin changes them.
export const DEFAULT_GAME_LEVELS: Partial<Record<ChallengeKind, number>> = {
  steps: 0, streak: 0, distance: 0, tictacgo: 0,
  journey: 2, checklist: 2, chess: 2,
  golf: 4, puttputt: 4, hoops: 4, horse: 4, bowling: 4, ramproll: 4, range: 4, pinball: 4, rally: 4,
  bout: 4, longshot: 4, bullseye: 4, dunk: 4, threept: 4, breakaway: 4, football: 4, shootout: 4,
  derby: 4, nets: 4,
  roulette: 5, slots: 5, craps: 5, houndopoly: 5, bingo: 5, soccer: 5, cricket: 5, baseball: 5,
  packs: 5, tag: 5, hunt: 5,
  seventyfive: 7, titlebout: 7, doors: 7,
};

// About 155 XP a week for someone who opens Hound and hits their goals.
export const XP_PER_DAY = 22;

const CACHE_KEY = 'hound.gameLevels.v1';

function fromRow(raw: any): GameLevels {
  const games: GameLevels['games'] = {};
  for (const [k, v] of Object.entries((raw?.games ?? {}) as Record<string, any>)) {
    games[k as ChallengeKind] = {
      level: Number(v?.level ?? 0),
      bones: v?.bones == null ? null : Number(v.bones),
      kept: !!v?.kept,
      open: !!v?.open,
    };
  }
  return {
    on: !!raw?.on,
    level: Number(raw?.level ?? 0),
    xp: Number(raw?.xp ?? 0),
    earned: Number(raw?.earned ?? 0),
    bypass: !!raw?.bypass,
    games,
  };
}

export async function getMyGameLevels(): Promise<GameLevels> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('my_game_levels');
  if (error) throw new Error(error.message);
  return fromRow(data);
}

export type GameLevelNote = 'locked_tap' | 'see_coming' | 'levelup_start' | 'push_open' | 'start_refused';

export function noteGameLevel(what: GameLevelNote, kind?: string): void {
  if (!supabase) return;
  supabase.rpc('note_game_level', { p_what: what, p_kind: kind ?? null }).then(
    () => {},
    () => {},
  );
}

// Your game levels: the copy kept on the phone at once, then the server's.
// Null only on a first open with nothing kept, before the server answers.
export function useGameLevels(): { levels: GameLevels | null; reload: () => void } {
  const [levels, setLevels] = useState<GameLevels | null>(null);
  const load = useCallback(() => {
    if (!isSupabaseConfigured) return;
    getMyGameLevels()
      .then((gl) => {
        setLevels(gl);
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(gl)).catch(() => {});
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(CACHE_KEY)
      .then((raw) => {
        if (live && raw) setLevels((cur) => cur ?? (JSON.parse(raw) as GameLevels));
      })
      .catch(() => {});
    load();
    return () => {
      live = false;
    };
  }, [load]);
  return { levels, reload: load };
}

// A game's level: the server's, else 0421's default.
export function levelOf(gl: GameLevels | null, kind: ChallengeKind): number {
  return gl?.games[kind]?.level ?? DEFAULT_GAME_LEVELS[kind] ?? 0;
}

// What a game still needs before you can start it, or null when you can.
// Before the server's first answer nothing is locked (it refuses anyway).
export type GameLock = { level: number } | { bones: number };

export function lockOf(gl: GameLevels | null, kind: ChallengeKind): GameLock | null {
  if (!gl || gl.bypass) return null;
  const g = gl.games[kind];
  if (!g) return gl.on && levelOf(gl, kind) > gl.level ? { level: levelOf(gl, kind) } : null;
  if (g.open) return null;
  if (gl.on) return { level: g.level };
  return g.bones != null ? { bones: g.bones } : null;
}

// For sorting: how far off a lock is, in XP (levels) or Bones.
export function lockDistance(gl: GameLevels | null, lock: GameLock): number {
  if ('level' in lock) return Math.max(0, xpForLevel(lock.level) - (gl?.xp ?? 0));
  return Math.max(0, lock.bones - (gl?.earned ?? 0));
}

// "Level 4" / "250 Bones earned"
export function lockText(lock: GameLock, currencyName = 'Bones'): string {
  return 'level' in lock ? `Level ${lock.level}` : `${lock.bones.toLocaleString()} ${currencyName} earned`;
}

// "about 5 days" for the XP still to go.
export function daysToXp(xpToGo: number): string {
  if (xpToGo <= 0) return 'now';
  const days = Math.max(1, Math.round(xpToGo / XP_PER_DAY));
  if (days <= 1) return 'about a day';
  if (days < 10) return `about ${days} days`;
  const weeks = Math.round((days / 7) * 2) / 2;
  if (weeks < 5) return `about ${weeks === Math.floor(weeks) ? weeks : `${Math.floor(weeks)}½`} weeks`;
  return `about ${Math.round(days / 30)} month${Math.round(days / 30) === 1 ? '' : 's'}`;
}

// 0..1 of the way from where you are toward a level.
export function shareToLevel(xp: number, level: number): number {
  const need = xpForLevel(level);
  return need > 0 ? Math.max(0, Math.min(1, xp / need)) : 1;
}

// The next level that opens games you can't start yet, and those games
// (from `kinds`, e.g. the ones a screen offers).
export function nextLevelGames(
  gl: GameLevels | null,
  kinds: ChallengeKind[],
): { level: number; kinds: ChallengeKind[]; xpToGo: number } | null {
  if (!gl || !gl.on || gl.bypass) return null;
  let best: number | null = null;
  for (const k of kinds) {
    const lock = lockOf(gl, k);
    if (lock && 'level' in lock && (best === null || lock.level < best)) best = lock.level;
  }
  if (best === null) return null;
  const level = best;
  return {
    level,
    kinds: kinds.filter((k) => {
      const lock = lockOf(gl, k);
      return !!lock && 'level' in lock && lock.level === level;
    }),
    xpToGo: Math.max(0, xpForLevel(level) - gl.xp),
  };
}

// Every level that opens games, with the games: the ladder's "Games you
// can start". Level 0's are the ones open from the start.
export function gamesByLevel(gl: GameLevels | null, kinds: ChallengeKind[]): { level: number; kinds: ChallengeKind[] }[] {
  const by = new Map<number, ChallengeKind[]>();
  for (const k of kinds) {
    const l = levelOf(gl, k);
    by.set(l, [...(by.get(l) ?? []), k]);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([level, ks]) => ({ level, kinds: ks }));
}

// The games a level up from `from` to `to` opened.
export function gamesOpened(gl: GameLevels | null, kinds: ChallengeKind[], from: number, to: number): ChallengeKind[] {
  if (gl && !gl.on) return [];
  return kinds.filter((k) => {
    const l = levelOf(gl, k);
    return l > from && l <= to && l > 0;
  });
}

export function levelOfXp(xp: number): number {
  return levelProgressForXp(xp).level;
}

// ── Admin → Overview → Games → Game levels (0421) ──

export interface GameLevelsOverview {
  on: boolean;
  push: boolean;
  active30d: number;
  byLevel: { label: string; n: number }[];
  kept: number;
  lockedTaps7d: number;
  tappers7d: number;
  seeComing7d: number;
  refused7d: number;
  levelupStart7d: number;
  reached7d: number;
  pushed7d: number;
  pushOpened7d: number;
  games: { kind: ChallengeKind; level: number; canStart: number; made30d: number; lockedTaps7d: number }[];
}

export async function getGameLevelsOverview(): Promise<GameLevelsOverview> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('admin_game_levels_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const bl = (d.by_level ?? {}) as Record<string, number>;
  return {
    on: !!d.on,
    push: !!d.push,
    active30d: Number(d.active_30d ?? 0),
    byLevel: ['0-1', '2-3', '4', '5-6', '7+'].map((label) => ({ label, n: Number(bl[label] ?? 0) })),
    kept: Number(d.kept ?? 0),
    lockedTaps7d: Number(d.locked_taps_7d ?? 0),
    tappers7d: Number(d.tappers_7d ?? 0),
    seeComing7d: Number(d.see_coming_7d ?? 0),
    refused7d: Number(d.refused_7d ?? 0),
    levelupStart7d: Number(d.levelup_start_7d ?? 0),
    reached7d: Number(d.reached_7d ?? 0),
    pushed7d: Number(d.pushed_7d ?? 0),
    pushOpened7d: Number(d.push_opened_7d ?? 0),
    games: ((d.games ?? []) as any[]).map((g) => ({
      kind: g.kind as ChallengeKind,
      level: Number(g.level ?? 0),
      canStart: Number(g.can_start ?? 0),
      made30d: Number(g.made_30d ?? 0),
      lockedTaps7d: Number(g.locked_taps_7d ?? 0),
    })),
  };
}

export async function setGameLevel(kinds: ChallengeKind[], level: number): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_set_game_level', { p_kinds: kinds, p_level: level });
  if (error) throw new Error(error.message);
}

export async function setGameLevelsConfig(c: { on?: boolean; push?: boolean }): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_set_game_levels_config', { p_on: c.on ?? null, p_push: c.push ?? null });
  if (error) throw new Error(error.message);
}

export function gameLevelsSummary(o: GameLevelsOverview): string {
  if (!o.on) return 'Off: games open by Bones earned';
  const at4 = o.games.filter((g) => g.level >= 4).length;
  return `${at4} games from Level 4 · ${o.lockedTaps7d} taps on a locked game this week`;
}
