import type { ActiveRecording } from './recorder';

// The live display on the lock screen (0332): an iPhone Live Activity
// (liveRecording.ios.ts) or Android's pinned notification
// (liveRecording.android.ts). Nothing on the web.
export function syncLiveRecording(_r: ActiveRecording | null): void {}
