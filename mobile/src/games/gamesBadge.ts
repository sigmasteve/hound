// The Games tab's red count, shared with the Join pill so they always agree
// (Steve, Dec 31 2026: the new Globals to join as "a flag on the Games tab",
// "also in Yard Today": the tab bar shows over the yard and Classic alike).
// Invites and club games (games/joinable.ts), new community challenges (0434)
// and new Globals you could join (0481's my_global_new: published since you
// last opened Join's Games chip, never your own, never a test account). A
// brand-new account's quiet first day (onboarding/freshStart.ts) leaves the
// community and Global part out; an invite someone sent still counts.
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useFreshStart } from '../onboarding/freshStart';
import { useCommunityNew, useGlobalNew } from './communityNew';
import { joinableCount, onJoinableChanged, peekJoinable } from './joinable';

export function useGamesBadge(): { total: number; joinable: number; communityNew: number; globalNew: number } {
  const { user } = useAuth();
  const fresh = useFreshStart(user?.id);
  const [joinable, setJoinable] = useState(joinableCount(peekJoinable()));
  useEffect(() => onJoinableChanged((j) => setJoinable(joinableCount(j))), []);
  const community = useCommunityNew();
  const global = useGlobalNew();
  const communityNew = fresh ? 0 : community;
  const globalNew = fresh ? 0 : global;
  return { total: joinable + communityNew + globalNew, joinable, communityNew, globalNew };
}
