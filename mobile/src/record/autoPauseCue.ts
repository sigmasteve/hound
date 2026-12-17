import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { buzz, resetAudioMode } from '../celebrate/feedback';
import { pingsOn } from './pacePings';
import { HAS_SPEECH } from '../health/nativeBuild';
import type { RecordKind } from './track';

// The pause cue (autoPause.ts): a soft two-note chime down as a stop pauses
// the recording, up as it carries on, and a buzz, heard over music like the
// pace pings and muted with them (Record's bell). The sounds are synthesized
// (scripts/sounds/make_pace_sounds.py). From 1.4.0 (HAS_SPEECH) your hound
// says it too, "Run paused" / "Run resumed" (Steve, Dec 2026: "Can we also add
// spoken signals"), for an auto-pause and for Pause and Resume by hand.
const WORD: Record<RecordKind, string> = { walk: 'Walk', run: 'Run', hike: 'Hike', ride: 'Ride' };
let player: ReturnType<typeof createAudioPlayer> | null = null;

export async function autoPauseCue(way: 'down' | 'up', kind: RecordKind): Promise<void> {
  if (!(await pingsOn())) return;
  buzz(way === 'down' ? 'warning' : 'success');
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true });
    resetAudioMode();
    player?.remove();
    player = createAudioPlayer(way === 'down' ? require('../../assets/sounds/auto_pause.m4a') : require('../../assets/sounds/auto_resume.m4a'));
    player.play();
  } catch {
    // The buzz and the screen still say it.
  }
  if (HAS_SPEECH) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Speech = require('expo-speech') as typeof import('expo-speech');
      Speech.stop();
      setTimeout(() => Speech.speak(`${WORD[kind]} ${way === 'down' ? 'paused' : 'resumed'}.`, { rate: 1.0 }), 500);
    } catch {
      // No voice on this build.
    }
  }
}
