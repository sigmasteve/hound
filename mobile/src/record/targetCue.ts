import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { buzz } from '../celebrate/feedback';
import { voiceCue } from './voiceCue';
import { timeClock } from './pacePings';
import { targetById } from './target';
import type { RecordKind } from './track';

// The target reached (target.ts): a chime, a buzz, the words on a build with
// speech ("5K done. 28 minutes 46."), and, with Hound not on the screen, a
// notification that sounds on every build (a locked iPhone hands it to the
// Watch). Always, even with the pace pings muted: it's what was asked for.

const ID = 'hound-record-target';
const CHANNEL = 'record-target';
let channel: Promise<unknown> | null = null;

const DOING: Record<RecordKind, string> = {
  walk: 'walk',
  run: 'run',
  hike: 'hike',
  ride: 'ride',
};

// How the voice says each target.
const SAY: Record<string, string> = {
  '1mi': 'One mile',
  '1k': 'One kilometer',
  '5k': '5 K',
  '10k': '10 K',
  half: 'Half marathon',
};

function timeWords(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mins = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  return `${h > 0 ? `${h} ${h === 1 ? 'hour' : 'hours'} ` : ''}${mins}${r ? ` ${r < 10 ? 'oh ' : ''}${r}` : ''}`;
}

export async function announceTarget(kind: RecordKind, targetId: string | null, ms: number): Promise<void> {
  const t = targetById(targetId);
  const label = t?.label ?? 'Distance';
  buzz('success');
  if (AppState.currentState !== 'active') {
    try {
      if (Platform.OS === 'android') {
        channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
          name: 'Stop at a distance',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 300, 150, 300, 150, 300],
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }).catch(() => {});
        await channel;
      }
      await Notifications.scheduleNotificationAsync({
        identifier: ID,
        content: {
          title: `${label} done · ${timeClock(ms)}`,
          body: `Your ${DOING[kind]} is paused. Open Hound to save it or keep going.`,
          sound: 'default',
          color: '#7b6ee0',
          data: { type: 'recording' },
        },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
      });
    } catch {
      // The chime and the screen still say it.
    }
  }
  await voiceCue(require('../../assets/sounds/pace_ping.m4a'), `${SAY[t?.id ?? ''] ?? 'Distance'} done. ${timeWords(ms)}.`);
}
