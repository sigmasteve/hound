import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { HAS_3D } from '../health/nativeBuild';
import { getBoneState } from './bonePileApi';

// Whether Bone Pile shows (0390): a 1.3.0 build (3D) and Admin's switch on
// (bone_config.enabled), read each time the screen that offers it comes into
// view, like Fetch Trail's useFetchTrailState.
export function useBonePileOpen(): boolean {
  const [open, setOpen] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!HAS_3D) return;
      let live = true;
      getBoneState()
        .then((s) => live && setOpen(s.enabled))
        .catch(() => live && setOpen(false));
      return () => {
        live = false;
      };
    }, []),
  );
  return HAS_3D && open;
}

const ord = (n: number) => {
  const sfx = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${sfx[(v - 20) % 10] ?? sfx[v] ?? sfx[0]}`;
};

// Today's tile (0390): null while Bone Pile is closed, else its one line:
// your place today, how many played, or an invitation.
export function useBonePileToday(): { line: string } | null {
  const [t, setT] = useState<{ line: string } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!HAS_3D) return;
      let live = true;
      getBoneState()
        .then((s) => {
          if (!live) return;
          if (!s.enabled) return setT(null);
          const line = s.myPlace ? `${ord(s.myPlace)} of ${s.players} today` : s.players > 0 ? `${s.players} played today` : 'Be the first today';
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
