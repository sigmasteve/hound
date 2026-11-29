import React, { createContext, useContext, useEffect, useState } from 'react';
import { challengeCounts } from '../move/moveApi';

// What a game calls your day's count (Steve, Nov 2026): "steps", or
// "Move points" in a challenge that counts them (0289). The challenge's
// page and each game's own screen say which (StepsWordProvider); cards,
// boards and screens under it read it with useStepsWord.

type Counts = 'steps' | 'move';
const Ctx = createContext<Counts>('steps');

// Given the challenge's setting (the page has it), or its id (a game's
// own screen: read once, cached in challengeCounts).
export function StepsWordProvider({ counts, challengeId, children }: { counts?: Counts; challengeId?: string; children: React.ReactNode }) {
  const [read, setRead] = useState<Counts>('steps');
  useEffect(() => {
    if (counts || !challengeId) return;
    let live = true;
    challengeCounts(challengeId)
      .then((c) => live && setRead(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [counts, challengeId]);
  return <Ctx.Provider value={counts ?? read}>{children}</Ctx.Provider>;
}

// sw: "steps" or "Move points"; SW: the same at the start of a sentence.
export function useStepsWord(): { sw: string; SW: string; move: boolean } {
  const c = useContext(Ctx);
  return c === 'move' ? { sw: 'Move points', SW: 'Move points', move: true } : { sw: 'steps', SW: 'Steps', move: false };
}
