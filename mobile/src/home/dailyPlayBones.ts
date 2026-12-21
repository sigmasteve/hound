import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';

// 25 Bones a day for playing Fetch Trail and Bone Pile (0414; Steve, Dec 2026:
// "add daily bones for playing fetch trail and bones pile. 25 bones the first
// time open each day"). The server pays them as the day's first run or pile
// starts (a trigger on each game's runs); the app only shows what's waiting:
// a "+25" on each game's tile on Today, a line before the first run, and a
// note as it lands.

export type DailyPlayGame = 'fetch' | 'bone' | 'pup' | 'sniff';
export interface DailyPlay {
  enabled: boolean;
  fetch: { bones: number; paid: boolean };
  bone: { bones: number; paid: boolean };
  // Pup Up (0449); paid (nothing waiting) on a server before it.
  pup: { bones: number; paid: boolean };
  // The Daily Sniff (0455); paid on a server before it.
  sniff: { bones: number; paid: boolean };
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

// Null when it can't be read (offline, or a server before 0414): nothing shows.
export async function getDailyPlayBones(now = new Date()): Promise<DailyPlay | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_daily_play_bones', { p_day: localDayKey(now) });
  if (error || !data) return null;
  const d = data as any;
  return {
    enabled: d.enabled === true,
    fetch: { bones: num(d.fetch?.bones), paid: d.fetch?.paid === true },
    bone: { bones: num(d.bone?.bones), paid: d.bone?.paid === true },
    pup: { bones: num(d.pup?.bones), paid: d.pup ? d.pup.paid === true : true },
    sniff: { bones: num(d.sniff?.bones), paid: d.sniff ? d.sniff.paid === true : true },
  };
}

// The Bones still waiting today in a game (0 once collected, or when off).
export function waitingBones(d: DailyPlay | null, game: DailyPlayGame): number {
  if (!d || !d.enabled) return 0;
  const g = d[game];
  return g.paid ? 0 : g.bones;
}

// Today's tiles read again after a game starts a run.
const listeners = new Set<() => void>();
export function dailyPlayChanged() {
  for (const l of listeners) l();
}

export function useDailyPlayBones(): [DailyPlay | null, () => void] {
  const [d, setD] = useState<DailyPlay | null>(null);
  const load = useCallback(() => {
    getDailyPlayBones().then(setD, () => {});
  }, []);
  useEffect(() => {
    load();
    listeners.add(load);
    // A new day while Hound sat in the background.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => {
      listeners.delete(load);
      sub.remove();
    };
  }, [load]);
  return [d, load];
}
