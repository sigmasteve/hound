import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { HAS_3D } from '../health/nativeBuild';
import { getFetchState, type FetchState } from './fetchApi';

// Whether Fetch Trail shows (Steve, Dec 2026: "Why don't I see Fetch Trail
// in my production 1.3.0" ... "Make the change to use the admin switch"):
// on a build with the 3D modules (1.3.0, HAS_3D) while Admin's "Fetch Trail
// is open" is on (fetch_config.enabled), on staging and production alike.
// It was staging only. Read whenever the screen comes into view; the last
// answer is kept for the session so the row doesn't flicker in.

let lastOpen = false;

export function useFetchTrailState(): { open: boolean; st: FetchState | null } {
  const [st, setSt] = useState<FetchState | null>(null);
  const [open, setOpen] = useState(HAS_3D && lastOpen);
  useFocusEffect(
    useCallback(() => {
      if (!HAS_3D) return;
      let live = true;
      getFetchState()
        .then((s) => {
          if (!live) return;
          lastOpen = s.enabled !== false;
          setOpen(lastOpen);
          setSt(s);
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );
  return { open, st };
}
