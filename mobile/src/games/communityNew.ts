// New community challenges you could join (0434): community challenges live
// in Games → Join now, so the Games tab counts them (with invites and club
// games) and Join's Community chip says how many are new, until the chip is
// opened (mark_community_seen). Shared so they agree.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { markCommunitySeen } from '../clubs/clubsApi';

let n = 0;
let lastAt = 0;
const listeners = new Set<(v: number) => void>();
const set = (v: number) => {
  if (v === n) return;
  n = v;
  listeners.forEach((l) => l(v));
};

export function refreshCommunityNew(force = false): void {
  if (!supabase || (!force && Date.now() - lastAt < 30_000)) return;
  lastAt = Date.now();
  supabase
    .rpc('my_community_new')
    .then(({ data, error }) => {
      // A server before 0434 has no my_community_new: no count.
      if (!error) set(Number(data ?? 0));
    }, () => {});
}

// Opening the Community chip: they're seen.
export function seeCommunity(): void {
  set(0);
  markCommunitySeen().catch(() => {});
}

export function useCommunityNew(): number {
  const [v, setV] = useState(n);
  useEffect(() => {
    listeners.add(setV);
    refreshCommunityNew();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshCommunityNew(true));
    return () => {
      listeners.delete(setV);
      sub.remove();
    };
  }, []);
  return v;
}

// New Globals you could join (0481): the same count on Games, with a dot on
// Join's Games chip, until the chip is opened (mark_globals_seen) or you join.
let gn = 0;
let gLastAt = 0;
const gListeners = new Set<(v: number) => void>();
const gSet = (v: number) => {
  if (v === gn) return;
  gn = v;
  gListeners.forEach((l) => l(v));
};

export function refreshGlobalNew(force = false): void {
  if (!supabase || (!force && Date.now() - gLastAt < 30_000)) return;
  gLastAt = Date.now();
  supabase
    .rpc('my_global_new')
    .then(({ data, error }) => {
      // A server before 0481 has no my_global_new: no count.
      if (!error) gSet(Number(data ?? 0));
    }, () => {});
}

// Opening Join's Games chip: they're seen.
export function seeGlobals(): void {
  gSet(0);
  if (supabase) supabase.rpc('mark_globals_seen').then(() => {}, () => {});
}

// Joining one: read the count again.
export function globalJoined(): void {
  refreshGlobalNew(true);
}

export function useGlobalNew(): number {
  const [v, setV] = useState(gn);
  useEffect(() => {
    gListeners.add(setV);
    refreshGlobalNew();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshGlobalNew(true));
    return () => {
      gListeners.delete(setV);
      sub.remove();
    };
  }, []);
  return v;
}
