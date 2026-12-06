import { HAS_3D } from '../health/nativeBuild';
import { isStagingApp } from '../lib/appVersion';
import { noteRecordingLive } from './recordApi';
import { liveCard, liveThrottle, type LiveCard } from './liveCard';
import type { ActiveRecording } from './recorder';

// The recording as an iPhone Live Activity (0332): the Lock Screen and the
// Dynamic Island, for as long as it records. 1.3.0's widget extension
// already carries expo-widgets' Live Activity (named by the layout it's
// handed, liveLayout.tsx), so this comes by update; 1.2.0 phones never load
// it (HAS_3D, a lazy require). Updated from wherever the recording changes:
// the screen, and the background location task with the phone locked.

type Activity = { update(p: LiveCard): Promise<void>; end(policy?: 'default' | 'immediate', p?: LiveCard): Promise<void>; getId(): string };
type Factory = { start(p: LiveCard, url?: string): Activity; getInstances(): Activity[] };

let factory: Factory | null | undefined;
function getFactory(): Factory | null {
  if (factory !== undefined) return factory;
  factory = null;
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createLiveActivity } = require('expo-widgets');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { RecordingLiveLayout } = require('./liveLayout');
    factory = createLiveActivity('HoundRecording', RecordingLiveLayout) as Factory;
  } catch {
    factory = null;
  }
  return factory;
}

const url = `${isStagingApp() ? 'hound-staging' : 'hound'}://record?from=live`;
let current: { session: string; activity: Activity } | null = null;
let ending = false;
const due = liveThrottle();

export function syncLiveRecording(r: ActiveRecording | null): void {
  const f = getFactory();
  if (!f) return;
  try {
    if (!r) {
      // Finished or thrown away: take it off the Lock Screen.
      const all = current ? [current.activity] : f.getInstances();
      current = null;
      if (!ending) {
        ending = true;
        Promise.all(all.map((a) => a.end('immediate').catch(() => {}))).finally(() => {
          ending = false;
        });
      }
      return;
    }
    const card = liveCard(r, url);
    if (!current || current.session !== r.sessionId) {
      // One a recording: pick up the one already showing (Hound was closed
      // and opened again), else start it.
      const showing = f.getInstances();
      const activity = showing[0] ?? f.start(card, url);
      for (const extra of showing.slice(1)) extra.end('immediate').catch(() => {});
      current = { session: r.sessionId, activity };
      if (!showing.length) noteRecordingLive(r.sessionId, 'ios');
      activity.update(card).catch(() => {});
      return;
    }
    if (due(card)) current.activity.update(card).catch(() => {});
  } catch {
    // Live Activities off for Hound, or an iPhone too old for them: the
    // recording carries on regardless.
  }
}
