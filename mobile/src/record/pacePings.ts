import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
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
// So before that build, a split with Hound in the background or the phone
// locked is also a notification with the phone's own sound (Steve, Dec 2026:
// "I'm not hearing it when my phone is locked or app isn't open"; the GPS
// task keeps running then, and a local notification sounds on every build).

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
  // Moving time and distance (in the unit) so far, for the notification
  // (seen on an Apple Watch too). Splits saved before these were added lack them.
  totalMs?: number;
  dist?: number;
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
  return { n, unit, ms, avgMs, at: Date.now(), totalMs: movingMs, dist: track.distanceM / stepM(unit) };
}

// "9:42"
export function paceClock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// "28:46", or "1:04:09" past an hour.
export function timeClock(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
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

const SPLIT_ID = 'hound-pace-split';
const SPLIT_CHANNEL = 'pace-pings';
let channelReady: Promise<unknown> | null = null;

// The split as a notification that sounds: only while Hound isn't on the
// screen, and only on a build without background audio (with it, the chime
// and the voice are heard locked). One at a time: the next mile replaces it.
async function notifySplit(s: Split): Promise<void> {
  if (HAS_SPEECH || AppState.currentState === 'active') return;
  if (Platform.OS === 'android') {
    // Its own channel: the recording's live card is on a quiet one.
    channelReady ??= Notifications.setNotificationChannelAsync(SPLIT_CHANNEL, {
      name: 'Pace at each mile',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 200, 120, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    }).catch(() => {});
    await channelReady;
  }
  const u = s.unit === 'km' ? 'Km' : 'Mile';
  const per = s.unit === 'km' ? '/km' : '/mi';
  await Notifications.scheduleNotificationAsync({
    identifier: SPLIT_ID,
    content: {
      // The last mile up top; the run so far under it (Steve, Dec 2026: "add
      // the time to the watch of the workout or the pace, etc": a locked
      // iPhone hands this to the Apple Watch).
      title: `${u} ${s.n} · ${paceClock(s.ms)}${per}`,
      body: [
        s.totalMs != null ? `Time ${timeClock(s.totalMs)}` : null,
        s.dist != null ? `${s.dist.toFixed(2)} ${s.unit === 'km' ? 'km' : 'mi'}` : null,
        `Avg ${paceClock(s.avgMs)}${per}`,
      ]
        .filter(Boolean)
        .join(' · '),
      sound: 'default',
      color: '#7b6ee0',
      // Opens Record (no sessionId: a tap here isn't the live card's tap).
      data: { type: 'recording' },
    },
    trigger: Platform.OS === 'android' ? { channelId: SPLIT_CHANNEL } : null,
  });
}

// The chime, the buzz and (with speech) the words.
export async function announceSplit(s: Split): Promise<void> {
  if (!(await pingsOn())) return;
  note(true, null);
  buzz('success');
  notifySplit(s).catch(() => {});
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
