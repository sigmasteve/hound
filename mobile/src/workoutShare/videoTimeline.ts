// The workout share video's timeline (Steve, Dec 2026: "a video which shows
// the Hound running around the track and the distance increasing. No more than
// 15-20 seconds"; the night sample he liked, WS6). Pure, so the 3D scene, the
// numbers drawn over it and the screen's progress bar all agree.
//
//   0 - 1.2 s     the whole stadium from above, your hound at the start
//   1.2 - 12.5 s  it runs a lap and a bit, the camera chasing it, the miles and
//                 the time counting up from 0
//   12.5 - 15 s   it slows to a stop, the camera pulls back up, and the card's
//                 numbers (the distance and the four you picked) fade in

export const VIDEO_W = 720;
export const VIDEO_H = 1280;
export const VIDEO_FPS = 30;
export const VIDEO_SECONDS = 15;
export const VIDEO_FRAMES = VIDEO_FPS * VIDEO_SECONDS;

export const RUN_FROM = 1.2;
export const RUN_TO = 12.5;
// The counting numbers fade out completely before the card's numbers come in,
// so the two never show on top of each other (Dec 2026, the first video from a
// phone: the running 2.09 ghosted behind the card's 2.1).
export const COUNT_OUT_FROM = 11.9;
export const COUNT_OUT_TO = 12.4;
export const END_FADE_FROM = 12.4;
export const END_FADE_TO = 13.1;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
export const smooth = (k: number) => {
  const m = clamp01(k);
  return m * m * (3 - 2 * m);
};

// How far through the run the hound is at t, 0..1 (eased at both ends).
export function runShare(t: number): number {
  return easeInOut(clamp01((t - RUN_FROM) / (RUN_TO - RUN_FROM)));
}

// How fast it's running at t, 0..1 of full speed (for its legs).
export function runPace(t: number): number {
  const k = clamp01((t - RUN_FROM) / (RUN_TO - RUN_FROM));
  if (k <= 0 || k >= 1) return 0;
  return Math.min(1, 4 * Math.min(k, 1 - k) + 0.25);
}

// The counting numbers: they reach the real ones a touch before the hound
// stops, so the last second of the run reads the real distance.
export function countShare(t: number): number {
  return easeInOut(clamp01((t - RUN_FROM) / (RUN_TO - 0.6 - RUN_FROM)));
}

// The counting numbers' opacity, and the card's numbers' that replace them.
export function countAlpha(t: number): number {
  return 1 - smooth((t - COUNT_OUT_FROM) / (COUNT_OUT_TO - COUNT_OUT_FROM));
}
export function endAlpha(t: number): number {
  return smooth((t - END_FADE_FROM) / (END_FADE_TO - END_FADE_FROM));
}

// "2.37" while counting (two places, so it visibly moves), in the run's unit.
export function countDistance(total: number, t: number): string {
  return (total * countShare(t)).toFixed(2);
}

// "18:22" or "1:04:09".
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function countClock(totalSeconds: number, t: number): string {
  return clockText(totalSeconds * countShare(t));
}
