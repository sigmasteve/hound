import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

// Who swings in the 3D golf games (Golf, Putt-Putt, Hound Range; Steve,
// Dec 2026: "some users want a more human-centric experience potential with
// the club moving as well ... allow a selection"; "if we going to a guy, we
// should also have a woman with a cap"): your hound, a man or a woman, with a
// skin tone of your pick. One choice for all three, kept on the phone
// (no import of three here, so a screen can read it on any build). Each pick
// is noted for Admin (note_golfer, 0366).

export type GolferKind = 'hound' | 'man' | 'woman';
export type GolferTone = 1 | 2 | 3 | 4 | 5;
export interface GolferPref {
  kind: GolferKind;
  tone: GolferTone;
}
// 0377: and who bats in the 3D ballpark (the Home Run Derby, Baseball).
export type GolferGame = 'golf' | 'puttputt' | 'range' | 'derby' | 'baseball' | 'horse' | 'threept' | 'dunk' | 'breakaway';

const KEY = 'hound.golfer';
const DEFAULT: GolferPref = { kind: 'hound', tone: 3 };
let current: GolferPref | null = null;
const listeners = new Set<(p: GolferPref) => void>();

function parse(v: string | null): GolferPref {
  try {
    const o = v ? JSON.parse(v) : null;
    const kind: GolferKind = o?.kind === 'woman' ? 'woman' : o?.kind === 'man' || o?.kind === 'person' ? 'man' : 'hound';
    const tone = [1, 2, 3, 4, 5].includes(o?.tone) ? (o.tone as GolferTone) : 3;
    return { kind, tone };
  } catch {
    return DEFAULT;
  }
}

export function useGolfer(): [GolferPref, (p: GolferPref, game: GolferGame) => void] {
  const [pref, setPref] = useState<GolferPref>(current ?? DEFAULT);
  useEffect(() => {
    listeners.add(setPref);
    if (!current) {
      AsyncStorage.getItem(KEY)
        .then((v) => {
          current = parse(v);
          listeners.forEach((l) => l(current!));
        })
        .catch(() => {});
    }
    return () => {
      listeners.delete(setPref);
    };
  }, []);
  const set = (p: GolferPref, game: GolferGame) => {
    current = p;
    listeners.forEach((l) => l(p));
    AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
    supabase?.rpc('note_golfer', { p_kind: p.kind, p_tone: p.tone, p_game: game }).then(
      () => {},
      () => {},
    );
  };
  return [pref, set];
}

// ── Admin → Overview → Games → Who swings in 3D golf ──

export interface GolferOverview {
  chose: number;
  hound: number;
  man: number;
  woman: number;
  tones: Record<string, number>;
  byGame: Partial<Record<GolferGame, number>>;
  changes7d: number;
  people7d: number;
}

export async function getGolferOverview(): Promise<GolferOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_golfer_overview');
  if (error || !data) return null;
  const d = data as any;
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    chose: n(d.chose),
    hound: n(d.hound),
    man: n(d.man),
    woman: n(d.woman),
    tones: Object.fromEntries(Object.entries(d.tones ?? {}).map(([k, v]) => [k, n(v)])),
    byGame: Object.fromEntries(Object.entries(d.by_game ?? {}).map(([k, v]) => [k, n(v)])),
    changes7d: n(d.changes_7d),
    people7d: n(d.people_7d),
  };
}

export function golferSummary(o: GolferOverview): string {
  return o.chose === 0 ? 'Nobody has changed it yet (everyone starts with their hound)' : `${o.man} man · ${o.woman} woman · ${o.hound} back to the hound`;
}
