import { useEffect } from 'react';

// Keeps the screen on while `on` (Steve, Dec 2026: the phone locked itself
// mid-set while counting squats on the camera: no touches, so iOS's
// Auto-Lock ran). For screens you watch rather than touch: counting reps,
// a guided routine. expo-keep-awake's native module ships inside every Expo
// build (expo itself depends on it); loaded lazily and quietly, so a build
// without it just locks as before.
export function useStayAwake(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    let ka: typeof import('expo-keep-awake') | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      ka = require('expo-keep-awake');
    } catch {
      return;
    }
    const tag = `hound-${Math.random().toString(36).slice(2)}`;
    Promise.resolve(ka?.activateKeepAwakeAsync(tag)).catch(() => {});
    return () => {
      Promise.resolve(ka?.deactivateKeepAwake(tag)).catch(() => {});
    };
  }, [on]);
}
