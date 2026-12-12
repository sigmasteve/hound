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
