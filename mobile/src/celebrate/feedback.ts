import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { getCelebratePrefs } from './prefs';

// The sound and the buzz that go with a celebration (from 0.11.0; both are
// native). The sounds are made for Hound (assets/sounds): a party horn when
// every goal is done, a pop for one goal, a sad trombone for a missed day.
// Kennel Lanes' own (Dec 2026, synthesized for Hound): the ball's roll,
// the pins' crash in three sizes, and a gutter ball. The rep coach's yip,
// bark, whine and howl (0348). Hound Pinball's flipper, bumper, ramp, drain
// and multiball (0353, scripts/sounds/make_pinball_sounds.py).
export type CelebrateSound =
  | 'party'
  | 'pop'
  | 'womp'
  | 'lanesRoll'
  | 'lanesCrashSmall'
  | 'lanesCrashMid'
  | 'lanesCrashBig'
  | 'lanesGutter'
  | 'repsYip'
  | 'repsBark'
  | 'repsWhine'
  | 'repsHowl'
  | 'pinballFlip'
  | 'pinballBumper'
  | 'pinballRamp'
  | 'pinballDrain'
  | 'pinballMultiball'
  // A soft two-note chime: a stretch changing (Recover), Record's pace pings' sound.
  | 'chime';

const SOURCES: Record<CelebrateSound, number> = {
  party: require('../../assets/sounds/party.m4a'),
  pop: require('../../assets/sounds/pop.m4a'),
  womp: require('../../assets/sounds/womp.m4a'),
  lanesRoll: require('../../assets/sounds/lanes_roll.m4a'),
  lanesCrashSmall: require('../../assets/sounds/lanes_crash_small.m4a'),
  lanesCrashMid: require('../../assets/sounds/lanes_crash_mid.m4a'),
  lanesCrashBig: require('../../assets/sounds/lanes_crash_big.m4a'),
  lanesGutter: require('../../assets/sounds/lanes_gutter.m4a'),
  // The rep coach (0348, synthesized: scripts/sounds/make_reps_sounds.py).
  repsYip: require('../../assets/sounds/reps_yip.m4a'),
  repsBark: require('../../assets/sounds/reps_bark.m4a'),
  repsWhine: require('../../assets/sounds/reps_whine.m4a'),
  repsHowl: require('../../assets/sounds/reps_howl.m4a'),
  chime: require('../../assets/sounds/pace_ping.m4a'),
  // Hound Pinball (0353, synthesized: scripts/sounds/make_pinball_sounds.py).
  pinballFlip: require('../../assets/sounds/pinball_flip.m4a'),
  pinballBumper: require('../../assets/sounds/pinball_bumper.m4a'),
  pinballRamp: require('../../assets/sounds/pinball_ramp.m4a'),
  pinballDrain: require('../../assets/sounds/pinball_drain.m4a'),
  pinballMultiball: require('../../assets/sounds/pinball_multiball.m4a'),
};

let audioModeSet = false;

// Another sound changed the audio mode (a recorded run's pace ping plays
// on silent and over music): the next celebration sets its own again.
export function resetAudioMode(): void {
  audioModeSet = false;
}

export async function playSound(sound: CelebrateSound): Promise<void> {
  try {
    if (!(await getCelebratePrefs()).sounds) return;
    if (!audioModeSet) {
      // A phone on silent stays silent, and music or a podcast keeps
      // playing underneath.
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
      audioModeSet = true;
    }
    const player = createAudioPlayer(SOURCES[sound]);
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish) {
        sub.remove();
        player.remove();
      }
    });
    player.play();
  } catch {
    // A celebration without sound is still a celebration.
  }
}

// Success for every goal, a light tap for one, a warning for a missed day.
export function buzz(kind: 'success' | 'light' | 'warning'): void {
  if (Platform.OS === 'web') return;
  const done =
    kind === 'light'
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.notificationAsync(
          kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
        );
  done.catch(() => {});
}
