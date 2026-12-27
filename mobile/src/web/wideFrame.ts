import { Platform, useWindowDimensions } from 'react-native';

// Hound on the web runs in a phone-width frame of itself on a computer
// (webFrame.ts). These screens use the room instead (Steve, Dec 2026: "Widen
// admin, sponsor reports and challenge page"; W1-W2 on the design canvas):
// while one is the screen showing, the frame widens to the window, and it's a
// phone again once it's gone. A challenge's page gets a middle width, since
// its game pictures are drawn to the width of the screen: at a computer's full
// width a court would be taller than the window.
export type FrameSize = 'phone' | 'medium' | 'wide';

const ROUTE_SIZE: Record<string, FrameSize> = {
  Admin: 'wide',
  AdminUserDetail: 'wide',
  SponsorReport: 'wide',
  SponsorFinance: 'wide',
  ChallengeDetail: 'medium',
};

let last: FrameSize = 'phone';

// Called with the root navigator's focused route whenever it changes
// (RootNavigator). Does nothing on a phone, or on the web outside the frame.
export function frameForRoute(name: string | undefined) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (window.self === window.top) return;
  const size = (name && ROUTE_SIZE[name]) || 'phone';
  if (size === last) return;
  last = size;
  try {
    window.parent.postMessage({ type: 'hound-frame', size }, window.location.origin);
  } catch {
    // A parent on another origin never made this frame.
  }
}

// The roomy layout (the sidebar, the card grid, the item beside its list):
// the web, in a window at least this wide. Phones and tablets keep their
// layout as it is.
export const WIDE_MIN = 900;
export function useWideWeb(): { wide: boolean; width: number } {
  const { width } = useWindowDimensions();
  return { wide: Platform.OS === 'web' && width >= WIDE_MIN, width };
}
