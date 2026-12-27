import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { resetAudioMode } from '../celebrate/feedback';
import { HAS_SPEECH } from '../health/nativeBuild';
import type { StillSound, StillVoice } from './sessions';

// Be still's sound (0472): a loop under the voice that fades out at the end,
// and the voice itself (expo-speech, 1.4.0).
//
// Music keeps playing (Steve, Dec 2026: "can we connect or play spotify or
// apple music while the countdown is on"): the session mixes with other apps,
// never stopping them, so Spotify or Apple Music can be the sound (pick
// Quiet). The voice is spoken over the music rather than dipping it: dipping
// needs the audio session let go after each line, and with the phone locked
// that would let iOS put Hound to sleep mid-session. Quiet still plays a
// near-silent loop for the same reason, so the session goes on with the phone
// locked (1.4.0's background audio; on 1.3.0 Hound must stay open).

const SOURCES: Record<StillSound, number> = {
  rain: require('../../assets/sounds/still_rain.m4a'),
  crickets: require('../../assets/sounds/still_crickets.m4a'),
  fire: require('../../assets/sounds/still_fire.m4a'),
  brown: require('../../assets/sounds/still_brown.m4a'),
  quiet: require('../../assets/sounds/still_quiet.m4a'),
};

// How loud each one sits under the voice.
const LEVEL: Record<StillSound, number> = { rain: 0.6, crickets: 0.55, fire: 0.6, brown: 0.5, quiet: 0.2 };

let player: ReturnType<typeof createAudioPlayer> | null = null;
let current: StillSound | null = null;
let level = 1;

export async function startSound(sound: StillSound): Promise<void> {
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: true });
    if (Platform.OS === 'android') await setIsAudioActiveAsync(true).catch(() => {});
    resetAudioMode();
    player?.remove();
    player = createAudioPlayer(SOURCES[sound], { keepAudioSessionActive: true });
    player.loop = true;
    current = sound;
    level = 1;
    player.volume = LEVEL[sound];
    player.play();
  } catch {
    player = null;
    current = null;
  }
}

export function pauseSound(paused: boolean): void {
  try {
    if (paused) player?.pause();
    else player?.play();
  } catch {
    // Nothing playing.
  }
}

// 0..1 of the sound's own level: the fade over the last 2 minutes.
export function setSoundLevel(k: number): void {
  if (!player || !current) return;
  level = Math.max(0, Math.min(1, k));
  try {
    player.volume = LEVEL[current] * level;
  } catch {
    // Gone.
  }
}

export async function stopSound(): Promise<void> {
  stopVoice();
  try {
    player?.pause();
    player?.remove();
  } catch {
    // Already gone.
  }
  player = null;
  current = null;
  // Let the session go, so anything else playing comes back up.
  try {
    await setIsAudioActiveAsync(false);
  } catch {
    // Nothing to let go.
  }
  if (Platform.OS === 'android') setIsAudioActiveAsync(true).catch(() => {});
}

// The voice, slow and low. Only on 1.4.0; on 1.3.0 the words are on screen.
export const CAN_SPEAK = HAS_SPEECH;

export function speak(text: string): void {
  if (!HAS_SPEECH) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Speech = require('expo-speech') as typeof import('expo-speech');
    Speech.speak(text.replace(/[^\p{L}\p{N}\s.,!?'’:-]/gu, ''), { rate: 0.82, pitch: 0.95 });
  } catch {
    // The words are on screen.
  }
}

export function stopVoice(): void {
  if (!HAS_SPEECH) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    (require('expo-speech') as typeof import('expo-speech')).stop();
  } catch {
    // Nothing to stop.
  }
}

// The picks on S2, kept on the phone.
export interface StillPrefs {
  voice: StillVoice;
  sound: StillSound;
  timer: number;
  // Just sound's length, in minutes.
  soundMin: number;
}
const KEY = 'hound.still.prefs';
export const DEFAULT_PREFS: StillPrefs = { voice: HAS_SPEECH ? 'spoken' : 'words', sound: 'rain', timer: 15, soundMin: 30 };

export async function getStillPrefs(): Promise<StillPrefs> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    const p = { ...DEFAULT_PREFS, ...(v ? (JSON.parse(v) as Partial<StillPrefs>) : {}) };
    if (p.voice === 'spoken' && !HAS_SPEECH) p.voice = 'words';
    return p;
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function setStillPrefs(p: StillPrefs): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}
