import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { HAS_3D } from '../health/nativeBuild';
import { localDayKey } from '../challenges/challengeDays';

// Today's view (0441): Classic (the sections) or the yard. Everyone starts on
// Classic. Admin's two switches: the yard as a choice in Customize Today, and a
// tour that offers it on the next open. Admins and test accounts can pick it
// before either. Only 3D builds
// (HAS_3D) ever see the yard. A copy is kept on the phone so Today doesn't wait.

export type TodayView = 'classic' | 'yard';
// The yard drawn in 3D (the default) or 2D from the Kennel's art (0447).
export type YardLook = '3d' | '2d';
export interface TodayViewState {
  view: TodayView;
  canPick: boolean;
  tour: boolean;
  look: YardLook;
}

const CLASSIC: TodayViewState = { view: 'classic', canPick: false, tour: false, look: '3d' };
// The phone's copy is per account (Dec 2026: a new account made on Steve's
// phone showed his yard for a second, from his copy, before the server said
// Classic). The copy in memory belongs to `cacheUser` and is dropped when the
// account changes.
const KEY = 'hound.today.view';
const keyFor = (userId: string) => `${KEY}.${userId}`;
let cache: TodayViewState | null = null;
let cacheUser: string | null = null;
const listeners = new Set<(s: TodayViewState) => void>();

function claimCacheFor(userId: string) {
  if (cacheUser !== userId) {
    cache = null;
    cacheUser = userId;
    // The old copy shared by every account on the phone.
    AsyncStorage.removeItem(KEY).catch(() => {});
  }
}

function publish(s: TodayViewState, userId: string) {
  if (userId !== cacheUser) return;
  cache = s;
  listeners.forEach((l) => l(s));
  AsyncStorage.setItem(keyFor(userId), JSON.stringify(s)).catch(() => {});
}

function parse(d: unknown): TodayViewState {
  const r = (d ?? {}) as Record<string, unknown>;
  return {
    view: r.view === 'yard' ? 'yard' : 'classic',
    canPick: r.can_pick === true || r.canPick === true,
    tour: r.tour === true,
    look: r.look === '2d' ? '2d' : '3d',
  };
}

async function signedInUser(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function loadTodayView(): Promise<TodayViewState> {
  if (!HAS_3D || !supabase) return CLASSIC;
  const userId = await signedInUser();
  if (!userId) return CLASSIC;
  const { data, error } = await supabase.rpc('my_today_view');
  // A server without 0441: Classic.
  if (error) return cacheUser === userId ? (cache ?? CLASSIC) : CLASSIC;
  const s = parse(data);
  publish(s, userId);
  return s;
}

export async function setTodayView(view: TodayView, tour?: 'yes' | 'no'): Promise<TodayViewState> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('set_today_view', { p_view: view, p_tour: tour ?? null });
  if (error) throw new Error(error.message);
  const s = parse(data);
  const userId = await signedInUser();
  if (userId) publish(s, userId);
  return s;
}

// 3D or 2D (0447). The phone's copy changes at once so the yard swaps without
// waiting; a server without 0447 keeps the pick on this phone only.
export async function setYardLook(look: YardLook): Promise<void> {
  const userId = await signedInUser();
  if (userId && cache) publish({ ...cache, look }, userId);
  if (!supabase) return;
  const { data, error } = await supabase.rpc('set_today_yard_look', { p_look: look });
  if (error) {
    noteTodayYard(look === '2d' ? 'look_two_d' : 'look_three_d');
    return;
  }
  if (userId) publish(parse(data), userId);
}

export function noteTodayYard(what: string): void {
  if (!supabase) return;
  supabase.rpc('note_today_yard', { p_what: what }).then(
    () => {},
    () => {},
  );
}

// The view, from this account's copy on the phone first, then the server.
export function useTodayView(userId: string | null | undefined): TodayViewState {
  const [s, setS] = useState<TodayViewState>(userId && cacheUser === userId && cache ? cache : CLASSIC);
  useEffect(() => {
    if (!HAS_3D || !userId) {
      setS(CLASSIC);
      return;
    }
    let live = true;
    claimCacheFor(userId);
    setS(cache ?? CLASSIC);
    if (!cache) {
      AsyncStorage.getItem(keyFor(userId))
        .then((raw) => {
          if (live && raw && !cache && cacheUser === userId) setS(parse(JSON.parse(raw)));
        })
        .catch(() => {});
    }
    loadTodayView()
      .then((v) => {
        if (live && cacheUser === userId) setS(v);
      })
      .catch(() => {});
    listeners.add(setS);
    return () => {
      live = false;
      listeners.delete(setS);
    };
  }, [userId]);
  return HAS_3D ? s : CLASSIC;
}

// The last thing tapped in the yard stays the action's default for the rest of
// the day (Steve, Dec 2026: "The last thing clicked can stay default for the
// rest of the day"). Kept on the phone, by the day.
const LAST = 'hound.yard.last';
export async function getYardLast(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST);
    if (!raw) return null;
    const { day, key } = JSON.parse(raw) as { day: string; key: string };
    return day === localDayKey(new Date()) ? key : null;
  } catch {
    return null;
  }
}
export function setYardLast(key: string) {
  AsyncStorage.setItem(LAST, JSON.stringify({ day: localDayKey(new Date()), key })).catch(() => {});
}

// The yard's labels, on to start (Steve: "Labels always on start"), and a
// button in the yard's corner to hide them (Steve, Dec 2026: "maybe give an
// option to hide them"), kept on the phone.
const LABELS = 'hound.yard.labels';
let labelsOn: boolean | null = null;
const labelListeners = new Set<(on: boolean) => void>();
export function useYardLabels(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(labelsOn ?? true);
  useEffect(() => {
    const l = (v: boolean) => setOn(v);
    labelListeners.add(l);
    if (labelsOn === null) {
      AsyncStorage.getItem(LABELS)
        .then((v) => {
          labelsOn = v !== 'off';
          labelListeners.forEach((x) => x(labelsOn!));
        })
        .catch(() => {});
    }
    return () => {
      labelListeners.delete(l);
    };
  }, []);
  const set = (v: boolean) => {
    labelsOn = v;
    labelListeners.forEach((x) => x(v));
    AsyncStorage.setItem(LABELS, v ? 'on' : 'off').catch(() => {});
    noteTodayYard(v ? 'labels_on' : 'labels_off');
  };
  return [on, set];
}
