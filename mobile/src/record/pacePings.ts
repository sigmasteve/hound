import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { buzz, resetAudioMode } from '../celebrate/feedback';
import { HAS_SPEECH } from '../health/nativeBuild';
import { distanceUnit, type DistanceUnit } from '../units/distance';
import { mileSplits, type Track } from './track';
import { supabase } from '../lib/supabase';

// For Admin (0403): a split heard, or the bell.
function note(split: boolean, muted: boolean | null) {
  supabase?.rpc('note_pace_ping', { p_split: split, p_muted: muted }).then(
    () => {},
    () => {},
  );
}

// Pace pings on a recorded walk, run, hike or ride (Steve, Dec 2026: "audible
// pings for pace in Hound recorded runs in general. Ideally, verbally tell the
// user what their pace is for the last mile, and their overall pace - with
// the ability to mute"): at each mile (or km, the person's unit) a two-note
// chime and a buzz, the split and the average on Record, and on a build with
// text to speech (HAS_SPEECH, the next build) Hound says them: "Mile 3. Last
// mile, 9 42. Average, 9 55." Muted on Record's bell, kept on the phone. With
// the phone locked, sound needs the build's background audio mode (app.json's
// ios.infoPlist, the next build too); until then it plays while Hound is
// on the screen, and the buzz and the split on Record are there either way.

const KEY = 'hound.record.pings';
let on: boolean | null = null;

export async function pingsOn(): Promise<boolean> {
  if (on != null) return on;
  try {
    on = (await AsyncStorage.getItem(KEY)) !== '0';
  } catch {
    on = true;
  }
  return on;
}

export async function setPingsOn(v: boolean): Promise<void> {
  on = v;
  note(false, !v);
  await AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
}

export interface Split {
  // 1 for the first mile (or km).
  n: number;
  unit: DistanceUnit;
  // This one's time and the average per unit so far, ms.
  ms: number;
  avgMs: number;
  at: number;
}

const stepM = (u: DistanceUnit) => (u === 'km' ? 1000 : 1609.344);

// The newest whole mile (or km) passed, if it's past `said`.
export function newSplit(track: Track, said: number, movingMs: number, unit = distanceUnit()): Split | null {
  const n = Math.floor(track.distanceM / stepM(unit));
  if (n <= said || n < 1) return null;
  const splits = mileSplits(track.points, track.segStarts, stepM(unit));
  const ms = splits[n - 1] ?? splits[splits.length - 1];
  if (!ms) return null;
  const avgMs = movingMs / (track.distanceM / stepM(unit));
  return { n, unit, ms, avgMs, at: Date.now() };
}

// "9:42"
export function paceClock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// "9 minutes 42" for the voice.
function paceWords(ms: number): string {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m} minutes` : `${m} ${r < 10 ? 'oh ' : ''}${r}`;
}

export function splitLine(s: Split): string {
  const u = s.unit === 'km' ? 'Km' : 'Mile';
  return `${u} ${s.n} · ${paceClock(s.ms)} · avg ${paceClock(s.avgMs)}`;
}

let player: ReturnType<typeof createAudioPlayer> | null = null;

// The chime, the buzz and (with speech) the words.
export async function announceSplit(s: Split): Promise<void> {
  if (!(await pingsOn())) return;
  note(true, null);
  buzz('success');
  try {
    // Heard with the phone on silent and over music, which dips for it.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true });
    resetAudioMode();
    player?.remove();
    player = createAudioPlayer(require('../../assets/sounds/pace_ping.m4a'));
    player.play();
  } catch {
    // The buzz and the screen still say it.
  }
  if (HAS_SPEECH) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Speech = require('expo-speech') as typeof import('expo-speech');
      const word = s.unit === 'km' ? 'kilometer' : 'mile';
      setTimeout(() => {
        Speech.speak(`${s.unit === 'km' ? 'Kilometer' : 'Mile'} ${s.n}. Last ${word}, ${paceWords(s.ms)}. Average, ${paceWords(s.avgMs)}.`, { rate: 1.0 });
      }, 900);
    } catch {
      // No voice on this build.
    }
  }
}
