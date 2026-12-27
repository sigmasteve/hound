import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getSniffState } from './sniffApi';

// Today's paper for Today (0455): null while it can't be read (offline, a
// server before 0455, or Admin has it off), else whether it's been read and a
// line about the day. Steve, Dec 2026: "it can be something that shows and
// once the turn is done, it goes away".
export interface SniffToday {
  unread: boolean;
  // The paper's read and the Bonus 5 has opened (Move points) but isn't
  // finished: the paper comes back for it (Steve, Dec 2026).
  bonus: boolean;
  line: string;
  streak: number;
  // Your place today once read, and how many have read it (Games → Playing).
  place: number | null;
  players: number;
}

export const ord = (n: number) => {
  const sfx = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${sfx[(v - 20) % 10] ?? sfx[v] ?? sfx[0]}`;
};

// Today reads again once the paper's read (or a new day comes).
const listeners = new Set<() => void>();
export function sniffChanged() {
  for (const l of listeners) l();
}

export function useDailySniff(): SniffToday | null {
  const [t, setT] = useState<SniffToday | null>(null);
  const load = useCallback(() => {
    getSniffState()
      .then((s) => {
        if (!s.enabled) return setT(null);
        const line = s.read
          ? s.myPlace
            ? `${ord(s.myPlace)} of ${s.players} today`
            : 'Read today'
          : s.players > 0
            ? `${s.players} read it today`
            : 'Today’s 10 trivia questions';
        const bonus = s.read && s.perks.bonus && !s.bonusRun?.done;
        setT({ unread: !s.read, bonus, line, streak: s.streak, place: s.read ? s.myPlace : null, players: s.players });
      })
      .catch(() => setT(null));
  }, []);
  useFocusEffect(load);
  useEffect(() => {
    listeners.add(load);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && load());
    return () => {
      listeners.delete(load);
      sub.remove();
    };
  }, [load]);
  return t;
}
