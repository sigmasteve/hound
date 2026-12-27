import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

// Whether a 3D view should have its GL view now: its screen is showing and
// Hound is in front. expo-gl stops sending drawing to the GPU while iOS has
// the app inactive (a phone call, Control Center) but the screen keeps
// drawing into it, and on coming back Putt-Putt's course was gone, only the
// hound left on the sky (Dec 2026, hole 10 after a call). So the canvas goes
// while Hound isn't in front and comes back with a fresh context; keep the
// world (its objects upload again), as the yard and Breakaway do.
export function useGlLive(): boolean {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  return focused && active;
}
