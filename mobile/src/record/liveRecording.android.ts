import * as Notifications from 'expo-notifications';
import { noteRecordingLive } from './recordApi';
import { liveCard, liveThrottle } from './liveCard';
import { pauseRecording, resumeRecording, type ActiveRecording } from './recorder';

// The recording on Android's lock screen (0332): a pinned notification
// beside the GPS one Android already shows, with the time, the miles and
// the pace, kept up to date as the recording changes, and Pause / Resume /
// Finish. Pause and Resume work without opening Hound; Finish and a tap
// open the recording (notificationTaps.ts, type 'recording').

const ID = 'hound-recording-live';
const CHANNEL = 'recording-live';
const RUNNING = 'hound-rec-running';
const PAUSED = 'hound-rec-paused';
let ready: Promise<void> | null = null;
let shownFor: string | null = null;
let latest: ActiveRecording | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
const due = liveThrottle();

function setUp(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      // Quiet: it changes every few seconds, so no sound or buzz.
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Recording in Hound',
        importance: Notifications.AndroidImportance.LOW,
        sound: null,
        vibrationPattern: null,
        enableVibrate: false,
        showBadge: false,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
      await Notifications.setNotificationCategoryAsync(RUNNING, [
        { identifier: 'rec_pause', buttonTitle: 'Pause', options: { opensAppToForeground: false } },
        { identifier: 'rec_finish', buttonTitle: 'Finish', options: { opensAppToForeground: true } },
      ]);
      await Notifications.setNotificationCategoryAsync(PAUSED, [
        { identifier: 'rec_resume', buttonTitle: 'Resume', options: { opensAppToForeground: false } },
        { identifier: 'rec_finish', buttonTitle: 'Finish', options: { opensAppToForeground: true } },
      ]);
      Notifications.addNotificationResponseReceivedListener((res) => {
        if (res.notification.request.identifier !== ID) return;
        if (res.actionIdentifier === 'rec_pause') pauseRecording().catch(() => {});
        else if (res.actionIdentifier === 'rec_resume') resumeRecording().catch(() => {});
      });
    })().catch(() => {});
  }
  return ready;
}

export function syncLiveRecording(r: ActiveRecording | null): void {
  latest = r;
  // The clock moves even standing still (no new GPS fixes): every 5 s while
  // it records (the GPS's foreground service keeps Hound running).
  if (r && !ticker) ticker = setInterval(() => latest && show(latest), 5000);
  if (!r && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  show(r);
}

function show(r: ActiveRecording | null): void {
  if (!r) {
    shownFor = null;
    Notifications.dismissNotificationAsync(ID).catch(() => {});
    return;
  }
  const card = liveCard(r, 'hound://record');
  const first = shownFor !== r.sessionId;
  if (!first && !due(card)) return;
  shownFor = r.sessionId;
  setUp()
    .then(() =>
      Notifications.scheduleNotificationAsync({
        identifier: ID,
        content: {
          title: `${card.word} · ${card.clock}`,
          body: `${card.miles} ${card.unitShort ?? 'mi'} · ${card.pace} ${card.paceUnit}${card.split ? `\n${card.split}` : ''}`,
          sticky: true,
          autoDismiss: false,
          color: '#7b6ee0',
          priority: Notifications.AndroidNotificationPriority.LOW,
          categoryIdentifier: card.paused ? PAUSED : RUNNING,
          data: { type: 'recording', sessionId: r.sessionId },
        },
        trigger: { channelId: CHANNEL },
      }),
    )
    .then(() => {
      if (first) noteRecordingLive(r.sessionId, 'android');
    })
    .catch(() => {});
}
