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
