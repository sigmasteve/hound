import { buzz } from '../celebrate/feedback';
import { voiceCue } from './voiceCue';
import { pingsOn } from './pacePings';
import type { RecordKind } from './track';

// The pause cue (autoPause.ts): a soft two-note chime down as a stop pauses
// the recording, up as it carries on, and a buzz, heard over music like the
// pace pings and muted with them (Record's bell). The sounds are synthesized
// (scripts/sounds/make_pace_sounds.py). From 1.4.0 (HAS_SPEECH) your hound
// says it too, "Run paused" / "Run resumed" (Steve, Dec 2026: "Can we also add
// spoken signals"), for an auto-pause and for Pause and Resume by hand.
const WORD: Record<RecordKind, string> = { walk: 'Walk', run: 'Run', hike: 'Hike', ride: 'Ride' };

export async function autoPauseCue(way: 'down' | 'up', kind: RecordKind): Promise<void> {
  if (!(await pingsOn())) return;
  buzz(way === 'down' ? 'warning' : 'success');
  // Queued behind a mile's pace if one is being said, never cutting it off.
  voiceCue(
    way === 'down' ? require('../../assets/sounds/auto_pause.m4a') : require('../../assets/sounds/auto_resume.m4a'),
    `${WORD[kind]} ${way === 'down' ? 'paused' : 'resumed'}.`,
  ).catch(() => {});
}
