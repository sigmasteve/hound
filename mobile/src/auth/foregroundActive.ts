// Records "this person used Hound" only while Hound is on screen (Steve, Dec
// 2026: "I want to make sure background syncs do not count as active"). iOS
// starts Hound in the background for its hourly sync or a location task and
// still mounts the app, so a report at mount counted on Admin (Active N min
// ago, the User directory's tiles) with nobody looking. Here nothing is
// written until the app is in the front ('active'); a background launch
// stays 'background' and writes nothing. Every later return to the front
// (Hound left running in the background) records it again, at most once
// every 5 minutes.

export interface AppStateLike {
  currentState: string;
  addEventListener(type: 'change', fn: (state: string) => void): { remove(): void };
}

export const RETOUCH_MS = 5 * 60_000;

export function watchForegroundActive(
  appState: AppStateLike,
  onFirst: () => void,
  onReturn: () => void,
  now: () => number = Date.now,
): () => void {
  let reported = false;
  let lastTouch = 0;
  const onActive = () => {
    if (!reported) {
      reported = true;
      lastTouch = now();
      onFirst();
    } else if (now() - lastTouch > RETOUCH_MS) {
      lastTouch = now();
      onReturn();
    }
  };
  if (appState.currentState === 'active') onActive();
  const sub = appState.addEventListener('change', (st) => {
    if (st === 'active') onActive();
  });
  return () => sub.remove();
}
