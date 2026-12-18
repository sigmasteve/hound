import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioSource } from 'expo-audio';
import { Platform } from 'react-native';
import { resetAudioMode } from '../celebrate/feedback';
import { HAS_SPEECH } from '../health/nativeBuild';

// A recording's spoken cues (the pace at each mile, paused / resumed): a chime,
// then your hound's words, over whatever is playing, which dips for them and
// comes straight back up after.
//
// Steve, Dec 2026, on a run with an audiobook: "the pace that was being said
// didn't finish" and "the volume on my audiobook and spotify went really low
// for the next 10 minutes". Both were the audio session: the chime's player
// switched it off as the chime ended, cutting the words off part-way, and the
// words switched it on again with nothing to switch it off, so the audiobook
// stayed dipped until the next mile's chime. Now the chime keeps the session
// (keepAudioSessionActive), the words wait for the chime, and the session is
// let go (notifying the other apps, which come back up) once the words are
// done. Cues queue, so a pause never cuts off a mile's pace.

let chain: Promise<void> = Promise.resolve();
let waiting = 0;
let player: ReturnType<typeof createAudioPlayer> | null = null;

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function chimeDone(p: ReturnType<typeof createAudioPlayer>): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(done, 2500);
    const sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) done();
    });
    function done() {
      clearTimeout(t);
      sub.remove();
      resolve();
    }
  });
}

function say(text: string): Promise<void> {
  return new Promise((resolve) => {
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      clearTimeout(t);
      resolve();
    };
    // A cue is a sentence; never hold the session longer than this.
    const t = setTimeout(done, 15000);
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Speech = require('expo-speech') as typeof import('expo-speech');
      Speech.speak(text, { rate: 1.0, onDone: done, onStopped: done, onError: done });
    } catch {
      done();
    }
  });
}

// Let the session go so music, a podcast or an audiobook comes back up.
async function release(): Promise<void> {
  try {
    await setIsAudioActiveAsync(false);
  } catch {
    // Nothing to let go.
  }
  // On Android "inactive" also stops Hound's own sounds playing until it's
  // turned back on; turning it on there only lifts that (focus is asked for
  // again when a sound plays). On iPhone it would dip the others again, and a
  // sound turns the session on as it plays anyway.
  if (Platform.OS === 'android') setIsAudioActiveAsync(true).catch(() => {});
}

async function run(sound: AudioSource, words: string | null): Promise<void> {
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true });
    if (Platform.OS === 'android') await setIsAudioActiveAsync(true).catch(() => {});
    resetAudioMode();
    player?.remove();
    player = createAudioPlayer(sound, { keepAudioSessionActive: true });
    player.play();
    await chimeDone(player);
  } catch {
    // The buzz and the screen still say it.
  }
  if (words && HAS_SPEECH) {
    await later(150);
    await say(words);
  }
  // Only once nothing else is queued, so back-to-back cues share one dip.
  if (waiting === 0) await release();
}

export function voiceCue(sound: AudioSource, words: string | null): Promise<void> {
  waiting += 1;
  chain = chain.then(async () => {
    waiting -= 1;
    await run(sound, words);
  });
  return chain;
}
