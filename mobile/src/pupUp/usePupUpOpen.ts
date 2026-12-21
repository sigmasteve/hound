import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { HAS_3D } from '../health/nativeBuild';
import { getPupState } from './pupApi';

// Whether Pup Up shows (0449): a 1.3.0 build and either Admin's "Open to
// everyone" (pup_config.enabled) or this person on Admin's testers list
// (pup_testers; admins always). The server says which in `can_play`, read
// each time the screen that offers it comes into view, like Bone Pile's.
// Web and older phones never see it (Steve, Dec 2026: no new changes there).
export function usePupUpOpen(): boolean {
  return usePupUpToday() !== null;
}

const ord = (n: number) => {
  const sfx = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${sfx[(v - 20) % 10] ?? sfx[v] ?? sfx[0]}`;
};

// Today's tile: null while Pup Up isn't open to this person, else its one line.
export function usePupUpToday(): { line: string } | null {
  const [t, setT] = useState<{ line: string } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!HAS_3D) return;
      let live = true;
      getPupState()
        .then((s) => {
          if (!live) return;
          if (!s.canPlay) return setT(null);
          const line = s.myPlace ? `${ord(s.myPlace)} of ${s.players} today` : s.players > 0 ? `${s.players} played today` : 'Today’s yard is ready';
          setT({ line });
        })
        .catch(() => live && setT(null));
      return () => {
        live = false;
      };
    }, []),
  );
  return HAS_3D ? t : null;
}
