import { HomeButton } from '../components/HomeButton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeftIcon, BarbellIcon, ChartLineUpIcon, CompassIcon, HashIcon, InfoIcon, RecordIcon, TargetIcon, CaretDownIcon, HeartbeatIcon, CheckSquareIcon, FootprintsIcon, MapTrifoldIcon, PlayIcon, ShareNetworkIcon, PlusIcon, SquareIcon, UsersThreeIcon, FlagCheckeredIcon, WindIcon, MoonStarsIcon } from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { FriendPickList } from '../components/FriendPickList';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import type { Friend } from '../friends/types';
import { SNACK_WINDOWS, getMySnacks, setSnackSettings, startMovePack, type MySnacks, type SnackWindow } from './moveApi';
import { saveSnackNudges } from './snackNudges';
import { useAuth } from '../auth/AuthContext';
import { askForPush, getPushPermission } from '../notifications/pushPermission';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { TileSheet } from '../home/TodayTiles';
import { useHealthProvider } from '../health/HealthContext';
import { restingExplained, useRestingHeartRate } from '../health/useRestingHeartRate';
import { isHoundApp } from '../health/dedupeWorkouts';
import { LogWorkoutSheet } from '../workouts/LogWorkoutSheet';
import { invalidateLoggedSamples } from '../workouts/loggedWorkouts';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ACTIVITY_LABEL, ROUTINES, STRETCHES, STRETCH_OPEN, TEMPLATES, fmtPts, isStrength, isStretchRoutine, recoverForWorkout, recoverPick, routineById, routineMinutes } from './move';
import { SESSIONS, STILL_INDIGO, afterTitle, isEvening } from '../still/sessions';
import { finishLeftOpen, getStillState, takeToShow, type StillFinish, type StillState } from '../still/stillApi';
import { getOpenStretch } from './MoveStretchOpenScreen';
import { noteStretch } from './stretchApi';
import { StretchHound, useStretchHoundName } from './StretchHound';
import { StretchLiveCard } from './StretchLiveCard';
import { liveClock, useLiveClock, useLiveSession } from '../home/liveSession';
import { emptyMove, getMoveHrConfig, getMyMove, setStrengthTarget, type MoveItem, type MyMove } from './moveApi';
import { offlineEnabled } from '../offline/offlineConfig';
import { isNetworkError } from '../offline/network';
import { ActivityIcon, StrengthWeeks, activityColor } from './MoveParts';
import { OfflineStrip } from '../offline/OfflineStrip';
import { onSynced } from '../offline/outbox';
import { onAppSynced, syncAllChallenges } from '../challenges/appSync';
import { getWorkoutSyncLog, onWorkoutSync, type WorkoutSyncLog } from '../workouts/workoutSyncLog';
import { RecordReps } from '../record/RecordReps';
import { cachedRaceState, getRaceState, onRaceState, type RaceState } from '../train/trainApi';
import { raceTitle, todayTraining } from '../train/trainView';
import { getMyRecordings, getPastRecordings, type Recording } from '../record/recordApi';
import { HoundBadge, RECORDING_NAME, RecordingCard } from '../record/RecordingCard';
import { WorkoutShareSheet } from '../workoutShare/WorkoutShareSheet';
import { MoveShareSheet } from './MoveShareSheet';
import { workKindOf, type WorkPart } from './todaysWork';
import { WhatWasThisSheet } from './WhatWasThisSheet';
import { askWhatItWas, saidName } from './workoutLabels';
import type { MoveShareWorkout } from '../share/ShareCard';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { SNACKS_FRESH_MS, moveMemo } from './moveMemo';
import { fmtDist } from '../units/distance';

// Move (0270): today's Move points by where they came from (your phone's
// steps, workouts from a watch, logged by hand, timed in Hound), then one
// card of tiles for the rest (the race plan, past walks, snacks, Move's own
// pages), and every way in pinned: Record, Count reps, Session, Log.
// Streamlined (Steve, Jan 2027: "clean up many of the pages"; the Move
// before/after in /mnt/project-files/page-cleanup/): the strength goal is a
// chip on Today's card, the rules sit behind the ⓘ by TODAY.

// 'friends': picking who to move with (Move together, 0275); 'snacks':
// Movement snacks' settings.
type Sheet = null | 'routine' | 'strength' | 'goal' | 'friends' | 'snacks' | 'log';

// Today's list shows this many rows, then See all (an Other still to be named always shows).

// A page of Move's own (Goals, Stats & records, Journeys, Health data), a tile on Move.
export type MoveLink = { key: string; label: string; sub?: string; Icon: React.ComponentType<{ size?: number; color?: string; weight?: 'bold' }>; onPress: () => void };

// A recording's session ref (0317): its own card, not a row.
const RECORD_REFS = new Set(['walk', 'run', 'hike', 'ride']);

const GOAL_NOTES: Record<number, string> = {
  1: 'One strength session a week. Every bit counts.',
  2: 'A good start: two days of strength, with rest between.',
  3: 'The usual advice for steady progress.',
  4: 'Four a week: split the body across days.',
  5: 'Five a week: keep the hard days apart.',
};

function itemTag(i: MoveItem): string {
  switch (i.kind) {
    case 'hound':
      return '✓ Timed';
    case 'hand':
      return i.countedMin < i.minutes ? `Logged by hand · ${i.countedMin} of ${i.minutes} min count` : 'Logged by hand';
    case 'covered':
      return 'Your watch counted this one';
    default:
      return 'From your watch or Health';
  }
}

export function MoveScreen({
  onBack,
  onStartRoutine,
  onBreathe,
  onBeStill,
  onStartStrength,
  onSnack,
  onOpenTogether,
  onRecord,
  onReps,
  onPastRecordings,
  onTrain,
  openLog = false,
  openStretch = false,
  openStill = false,
  embedded = false,
  footer,
  links = [],
}: {
  onBack: () => void;
  onStartRoutine: (routineId: string) => void;
  // Breathe (0469): its levels, on a track.
  onBreathe?: (track: 'calm' | 'cardio') => void;
  // Be still (0472): a wind-down or sleep session, with the day's sport for
  // "After your workout".
  onBeStill?: (sessionId: string, sport: 'run' | 'ride' | 'lift' | null) => void;
  onStartStrength: (templateId: string) => void;
  // Movement snacks and Move together (0275).
  onSnack: () => void;
  onOpenTogether: (packId: string) => void;
  // 0317: record a walk, run, hike or ride; count reps.
  onRecord: () => void;
  onReps: () => void;
  // 0321: every walk, run, hike and ride before today's.
  onPastRecordings: () => void;
  // 0404: training for a race.
  onTrain?: () => void;
  // Opened from a widget's "Log activity" (1.3.0): the log sheet first.
  openLog?: boolean;
  // From the Move ring's hold menu (Recover): the session sheet, on Recover.
  openStretch?: boolean;
  // From the Move ring's hold menu (Wind down): the session sheet, on Be still.
  openStill?: boolean;
  // On the Move tab (tabs/MoveTab.tsx): no Back row (the tab bar and the
  // top bar are there), and the tab's own rows under the list.
  embedded?: boolean;
  footer?: React.ReactNode;
  // Goals, Stats & records, Journeys and Health data: tiles in Move's one card.
  links?: MoveLink[];
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Apple Health handing Hound only its own workouts (Dec 2026: after 1.3.0
  // asked to save workouts, Workouts could fall off Hound's read list), so
  // rides and gym sessions from other apps stop counting: say so here.
  const [syncLog, setSyncLog] = useState<WorkoutSyncLog | null>(null);
  useEffect(() => {
    getWorkoutSyncLog().then(setSyncLog);
    return onWorkoutSync(setSyncLog);
  }, []);
  // A short workout scored by heart rate is capped at a brisk walk (0362):
  // the list says so when the cap is what it earned.
  const { user } = useAuth();
  const memo = moveMemo(user?.id);
  // The loader reads the memo through a ref, so the account arriving a moment
  // after the screen doesn't make it read everything twice.
  const memoRef = useRef(memo);
  memoRef.current = memo;
  const [shortCap, setShortCap] = useState<{ min: number; cap: number } | null>(memo.shortCap ?? null);
  useEffect(() => {
    if (memo.shortCap !== undefined) return;
    getMoveHrConfig()
      .then((c) => setShortCap((memo.shortCap = c?.short ?? null)))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onlyHound = !!syncLog && syncLog.read > 0 && Object.keys(syncLog.byApp).every((a) => isHoundApp(a));
  const [asking, setAsking] = useState(false);
  const askHealthAgain = async () => {
    if (!health.requestWorkoutAccess) return;
    setAsking(true);
    await health.requestWorkoutAccess().catch(() => false);
    setAsking(false);
    syncAllChallenges(health, { force: true }).catch(() => {});
  };
  const health = useHealthProvider();
  // Your resting heart rate as rides are scored against it (Steve, Dec 2026).
  const resting = useRestingHeartRate();
  const [me, setMe] = useState<MyMove | null | undefined>(memo.me);
  const [steps, setSteps] = useState<number | null>(memo.steps ?? null);
  const [recordings, setRecordings] = useState<Recording[]>(memo.recordings ?? []);
  // The recording whose details are open (one at a time).
  const [openRec, setOpenRec] = useState<string | null>(null);
  // Your hound, to stand at the end of a recorded route; and a share open.
  const [kennel, setKennel] = useState<Kennel | null>(memo.kennel ?? null);
  const [sharing, setSharing] = useState<Recording | null>(null);
  const [sharingDay, setSharingDay] = useState(false);
  // The Other you're saying what it was (0547).
  const [naming, setNaming] = useState<MoveItem | null>(null);
  // Whether there's any recording at all, for Your walks & rides.
  const [hasPast, setHasPast] = useState(!!memo.hasPast);
  // The race plan, if any (0404): its week on the Train row.
  // With a plan, the row says so (Steve, Dec 2026: "highlight 'training in
  // progress' or something similar"): the race's name, a badge and the week.
  const [trainLine, setTrainLine] = useState<string | null>(null);
  const [training, setTraining] = useState<{ title: string; badge: string } | null>(null);
  useEffect(() => {
    const show = (st: RaceState) => {
      const t = todayTraining(st);
      setTrainLine(t ? (t.plan.status === 'done' ? 'Finished! ›' : `Week ${t.week} of ${t.plan.weeks} ›`) : null);
      setTraining(t ? { title: raceTitle(t.plan), badge: t.plan.status === 'done' ? 'Finished' : t.plan.status === 'paused' ? 'Paused' : 'In training' } : null);
    };
    const c = cachedRaceState();
    if (c) show(c);
    getRaceState().then(show).catch(() => {});
    return onRaceState(show);
  }, []);
  const [error, setError] = useState<string | null>(null);
  // Offline, with no copy of today's numbers kept yet.
  const [noCopy, setNoCopy] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(openStretch || openStill ? 'routine' : null);
  // Start a session's sides (Recover, Dec 2026): stretching first, and from
  // 8 PM Be still (S1).
  const [sessionSide, setSessionSide] = useState<'recover' | 'breathe' | 'still' | 'strength'>(
    onBeStill && (openStill || (!openStretch && isEvening())) ? 'still' : 'recover',
  );
  const [stretchGoing, setStretchGoing] = useState(false);
  const houndName = useStretchHoundName();
  useEffect(() => {
    if (openStretch) {
      setSessionSide('recover');
      setSheet('routine');
    }
  }, [openStretch]);
  useEffect(() => {
    if (openStill && onBeStill) {
      setSessionSide('still');
      setSheet('routine');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openStill]);
  useEffect(() => {
    if (sheet === 'routine' && onBeStill && !openStretch && !openStill && isEvening()) setSessionSide('still');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);
  useEffect(() => {
    if (sheet !== 'routine') return;
    getOpenStretch().then((x) => setStretchGoing(!!x));
    noteStretch('sheet');
  }, [sheet]);
  const [logOpen, setLogOpen] = useState(openLog);
  useEffect(() => {
    if (openLog) setLogOpen(true);
  }, [openLog]);
  const [goalPick, setGoalPick] = useState(2);
  // Today's list past its first rows (See all).
  const [allRows, setAllRows] = useState(false);
  const [saving, setSaving] = useState(false);
  // Movement snacks (0275): null before 0275 is run.
  const [snacks, setSnacks] = useState<MySnacks | null>(memo.snacks ?? null);
  // Move together (0275): routines start with friends; which routine, and who.
  const [together, setTogether] = useState(false);
  const [togetherRoutine, setTogetherRoutine] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    if (sheet === 'friends' && friends === null) {
      supabaseFriendsProvider
        .listFriends()
        .then((f) => setFriends(f.filter((x) => x.status === 'accepted')))
        .catch(() => setFriends([]));
    }
  }, [sheet, friends]);

  const saveSnacks = async (enabled: boolean, windows: SnackWindow[]) => {
    if (!snacks) return;
    const next = { ...snacks, enabled, windows };
    memo.snacks = next;
    setSnacks(next);
    try {
      await setSnackSettings(enabled, windows);
      // Nudges are the phone's own notifications: ask once, when turning on.
      if (enabled && user?.id && (await getPushPermission().catch(() => null)) === 'undetermined') await askForPush(user.id).catch(() => {});
      await saveSnackNudges(next);
    } catch (e) {
      memo.snacks = snacks;
      setSnacks(snacks);
      Alert.alert('Movement snacks', e instanceof Error ? e.message : 'Could not save that.');
    }
  };

  const startTogether = async () => {
    const r = togetherRoutine ? routineById(togetherRoutine) : undefined;
    if (!r || picked.length === 0) return;
    setSaving(true);
    try {
      const packId = await startMovePack(r.id, r.name, routineMinutes(r), picked);
      setSheet(null);
      setPicked([]);
      onOpenTogether(packId);
    } catch (e) {
      Alert.alert('Move together', e instanceof Error ? e.message : 'Could not start it.');
    } finally {
      setSaving(false);
    }
  };

  // full: on opening Move; after a sync only today's numbers change.
  const load = useCallback(
    (full = true) => {
      getMyMove()
        .then((m) => {
          memoRef.current.me = m ?? undefined;
          setMe(m);
          setNoCopy(false);
          setError(null);
        })
        .catch((e) => {
          // Offline with nothing kept from before (0271): open anyway, so you
          // can still start a routine, log strength or log an activity.
          if (offlineEnabled() && isNetworkError(e)) {
            setMe(emptyMove());
            setNoCopy(true);
            setError(null);
          } else setError(e instanceof Error ? e.message : 'Could not load Move.');
        });
      getMyRecordings().then((rs) => {
        memoRef.current.recordings = rs;
        setRecordings(rs);
        if (rs.length > 0) {
          memoRef.current.hasPast = true;
          setHasPast(true);
          if (memoRef.current.kennel === undefined)
            getKennel()
              .then((k) => setKennel((memoRef.current.kennel = k)))
              .catch(() => {});
        }
      });
      health
        .getSnapshot()
        .then((s) => setSteps((memoRef.current.steps = Math.round(s.stepsToday))))
        .catch(() => setSteps(null));
      if (!full) return;
      if (!memoRef.current.hasPast)
        getPastRecordings(null, 1).then((rs) => {
          memoRef.current.hasPast = !!rs && rs.length > 0;
          setHasPast(memoRef.current.hasPast);
        });
      if (memoRef.current.snacksAt === undefined || Date.now() - memoRef.current.snacksAt > SNACKS_FRESH_MS)
        getMySnacks()
          .then((m) => {
            memoRef.current.snacks = m;
            memoRef.current.snacksAt = Date.now();
            setSnacks(m);
            if (m) saveSnackNudges(m).catch(() => {});
          })
          .catch(() => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [health],
  );

  useFocusEffect(
    useCallback(() => {
      load();
      // Bring in Health's latest workouts (a ride since Hound last synced);
      // when that's done, read again.
      syncAllChallenges(health).catch(() => {});
    }, [load, health]),
  );
  // Something saved offline just synced (0271), or Health's workouts and
  // steps did: show the real numbers.
  useEffect(() => onSynced(() => load(false)), [load]);
  useEffect(() => onAppSynced(() => load(false)), [load]);

  // Walks, runs and hikes from a watch earn nothing on top of their steps,
  // so they're left out; anything Hound timed or recorded always shows
  // (Steve, Dec 2026: "visibility into the things done by Hound"), and a
  // recording has its own row at the top (which opens its card), so not a
  // second one.
  const recorded = new Set(recordings.map((r) => r.sourceId).filter(Boolean));
  // Hound's own: timed or recorded on the phone, or recorded on the Apple
  // Watch (1.4.1, saved to Health and read back like any watch workout). A
  // walk's points are its steps, so a Watch walk scores 0 and must still show.
  const byHound = (i: MoveItem) => i.kind === 'hound' || i.kind === 'covered' || (i.kind === 'device' && isHoundApp(i.app));
  // Hound saves a phone recording to Health, and the phone reads that copy back
  // as a workout of its own with its own id, so the recording's id doesn't
  // catch it (Steve, Jan 2027: one run showed twice). A watch or Health workout
  // that shares at least half its time with a recording is that recording: the
  // share card's rule (todaysWork.ts's isRecordingCopy), so a short walk right
  // after a run still shows.
  const recSpans = recordings.map((r) => {
    const a = Date.parse(r.startedAt);
    return [a, a + r.minutes * 60_000] as const;
  });
  const copyOfRecording = (i: MoveItem) => {
    if (i.kind !== 'device') return false;
    const a0 = Date.parse(i.occurredAt);
    const a1 = a0 + i.minutes * 60_000;
    return recSpans.some(([b0, b1]) => {
      const shared = Math.min(a1, b1) - Math.max(a0, b0);
      return shared > 0 && shared >= 0.5 * Math.min(a1 - a0, b1 - b0);
    });
  };
  const items = (me?.items ?? []).filter(
    (i) => !recorded.has(i.sourceId) && !copyOfRecording(i) && !(byHound(i) && i.ref && RECORD_REFS.has(i.ref)) && (i.activity !== 'steps' || i.pts > 0 || byHound(i)),
  );
  const strengthPts = items.filter((i) => isStrength(i.activity)).reduce((a, i) => a + i.pts, 0);
  const otherPts = (me?.pts ?? 0) - strengthPts;
  const total = (steps ?? 0) + (me?.pts ?? 0);
  // `pts`, not `value`: the worklets Babel plugin (from the camera's
  // packages) treats `x.value` in an inline style as a Reanimated shared
  // value and adds a require of react-native-reanimated, which Hound doesn't
  // have, so the iOS dev bundle failed (Dec 2026).
  const parts = [
    { label: 'Steps', pts: steps ?? 0, color: activityColor('steps', colors) },
    { label: 'Strength', pts: strengthPts, color: colors.accent },
    { label: 'Other activity', pts: otherPts, color: colors.amber },
  ].filter((p) => p.pts > 0);
  const g = me?.strength;
  // The bottom bar: four across, or two rows of two when the words wouldn't
  // fit whole (a small phone, or larger text), so a label never gets cut.
  const win = useWindowDimensions();
  const barRows2 = win.width / Math.max(1, win.fontScale) < 340;
  const actW = barRows2 ? styles.act2 : null;
  // The tiles the same way: four across, three, or two, so a name stays whole.
  const eff = win.width / Math.max(1, win.fontScale);
  const tileW = { width: eff >= 340 ? '25%' : eff >= 250 ? '33.33%' : '50%' } as const;
  // Today's list: recordings, Steps, then the workouts.
  const listOrder = [...recordings.map((r) => `r:${r.id}`), 'steps', ...items.map((i) => `i:${i.sourceId}`)];
  // What earned points shows; rows worth 0 (a copy counted once, a walk's
  // steps already in Steps) wait behind See all (Steve, Jan 2 2027), an
  // unnamed Other that's a copy too. A recording and Steps always show, and
  // when every workout is worth 0 they show with their reasons.
  const earning = items.filter((i) => i.pts > 0);
  const mustShow = new Set([
    'steps',
    ...recordings.map((r) => `r:${r.id}`),
    ...items.filter((i) => i.pts > 0 || earning.length === 0).map((i) => `i:${i.sourceId}`),
  ]);
  const visibleRows = new Set(allRows ? listOrder : listOrder.filter((k) => mustShow.has(k)));
  const hiddenRows = listOrder.length - visibleRows.size;
  // How Move points are counted, and today's limit by hand (the ⓘ by TODAY).
  const explainRules = () =>
    Alert.alert(
      'How Move points count',
      `Workouts earn points by how hard they are (Help explains). Walks and runs earn their steps. Timed in Hound, or from a watch, counts in full; by hand, up to ${me?.handCapMin ?? 60} minutes a day.${
        me ? `\n\nLogged by hand today: ${Math.min(me.handMin, me.handCapMin)} of ${me.handCapMin} min count.` : ''
      }`,
    );
  // The rest of Move, one card of tiles: the race plan, past walks, snacks, then Move's own pages.
  const tiles: (MoveLink & { on?: boolean; a11y?: string })[] = [
    ...(onTrain
      ? [
          {
            key: 'train',
            label: training ? training.title : 'Race plan',
            sub: training ? training.badge : undefined,
            Icon: FlagCheckeredIcon,
            on: !!training,
            a11y: training ? `${training.badge}: ${training.title}. ${trainLine ?? ''}` : 'Train for a race',
            onPress: onTrain,
          },
        ]
      : []),
    ...(hasPast ? [{ key: 'past', label: 'Walks & rides', Icon: MapTrifoldIcon, a11y: 'Your walks and rides, to see or share one', onPress: onPastRecordings }] : []),
    ...(snacks
      ? [
          {
            key: 'snacks',
            label: 'Snacks',
            sub: snacks.enabled && snacks.windows.length > 0 ? `${snacks.today.paid}/${snacks.maxDay} today` : snacks.bones > 0 ? `+${snacks.bones} Bones` : undefined,
            Icon: FootprintsIcon,
            a11y: 'Movement snacks',
            onPress: () => setSheet('snacks'),
          },
        ]
      : []),
    ...links,
  ];
  // Today's work (TW B): everything today that isn't a Hound recording (the
  // sheet adds those with their seconds), walks and runs from a watch too,
  // each counted once.
  const workItems: WorkPart[] = (me?.items ?? [])
    .filter((i) => i.kind !== 'dup' && i.kind !== 'covered' && !recorded.has(i.sourceId) && !(byHound(i) && i.ref && RECORD_REFS.has(i.ref)) && i.minutes > 0)
    .map((i) => {
      const said = i.kind === 'device' ? saidName(i) : (ACTIVITY_LABEL[i.activity] ?? i.name);
      const kind = workKindOf(i.activity, `${i.name} ${said}`);
      return {
        id: i.sourceId,
        kind,
        name: i.ref ? (routineById(i.ref)?.name ?? TEMPLATES.find((t) => t.id === i.ref)?.name ?? said) : said,
        startedAt: i.occurredAt,
        seconds: i.minutes * 60,
        distanceMi: null,
        pts: i.activity === 'steps' ? 0 : i.pts,
      };
    });
  // Today's workouts for the share card (MV6-MV7): the recordings and the rest,
  // each counted once (a 'dup' is another app's copy of a session that counts).
  const shareWorkouts: MoveShareWorkout[] = [
    ...recordings.map((r) => ({ name: RECORDING_NAME[r.kind], minutes: r.minutes, pts: r.pts, app: null, steps: r.kind !== 'ride', strength: false })),
    ...items
      .filter((i) => i.kind !== 'dup' && i.kind !== 'covered' && i.activity !== 'steps')
      .map((i) => ({
        name: i.ref
          ? (routineById(i.ref)?.name ?? TEMPLATES.find((t) => t.id === i.ref)?.name ?? ACTIVITY_LABEL[i.activity] ?? i.name)
          : i.kind === 'device'
            ? saidName(i)
            : (ACTIVITY_LABEL[i.activity] ?? i.name),
        minutes: i.minutes,
        pts: i.pts,
        app: i.kind === 'device' ? i.app : null,
        steps: false,
        strength: isStrength(i.activity),
      })),
    ...items
      .filter((i) => i.kind !== 'dup' && i.kind !== 'covered' && i.activity === 'steps')
      .map((i) => ({ name: i.name || 'Walk', minutes: i.minutes, pts: i.pts, app: i.kind === 'device' ? i.app : null, steps: true, strength: false })),
  ];

  // On the Move tab the app's tab bar sat under this one and the two took a
  // fifth of the screen, so there it's one thin row under Today's card, not
  // pinned (Steve, Jan 2027: "A's slim, in B's location"); opened over the
  // tabs it's the screen's bottom bar as before.
  const slim = embedded && !barRows2;
  const inPage = embedded;
  const actS = slim ? { minHeight: 40, flexDirection: 'row' as const, gap: 5, paddingHorizontal: 4 } : null;
  const actionButtons = (
    <>
          {/* Every way to start, in one bar (Record and Count reps were at the top, the rest here). */}
          <Pressable style={[styles.act, actW, actS]} onPress={onRecord} accessibilityRole="button" accessibilityLabel="Record a walk, run, hike or ride">
            <RecordIcon size={slim ? 16 : 20} color={colors.accentActive} weight="fill" />
            <Text style={styles.actText} numberOfLines={2}>Record</Text>
          </Pressable>
          <Pressable style={[styles.act, actW, actS]} onPress={onReps} accessibilityRole="button" accessibilityLabel="Count reps">
            <HashIcon size={slim ? 16 : 20} color={colors.accentActive} weight="bold" />
            <Text style={styles.actText} numberOfLines={2}>{slim ? 'Reps' : 'Count reps'}</Text>
          </Pressable>
          <SessionAct styles={styles} colors={colors} actW={actS ? { ...(actW ?? {}), ...actS } : actW} onStart={() => setSheet('routine')} onOpen={() => onStartRoutine(STRETCH_OPEN)} />
          <Pressable style={[styles.act, actW, actS]} onPress={() => setSheet('log')} accessibilityRole="button" accessibilityLabel="Log an activity or strength">
            <PlusIcon size={slim ? 16 : 20} color={colors.accentActive} weight="bold" />
            <Text style={styles.actText} numberOfLines={2}>Log</Text>
          </Pressable>
    </>
  );
  return (
    <SafeAreaView style={styles.root} edges={embedded ? [] : ['top', 'bottom']}>
      {!embedded && (
        <View style={styles.top}>
          <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
            <ArrowLeftIcon size={20} color={colors.accentActive} />
          </Pressable>
          <Text style={[text.h4, { flex: 1, textAlign: 'center' }]}>Move</Text>
          <View style={{ width: 20 }} />
          <HomeButton />
        </View>
      )}
      <OfflineStrip cacheKeys={['move:my', 'move:rates']} />
      <ScrollView contentContainerStyle={styles.body}>
        {onlyHound && health.requestWorkoutAccess && (
          <View style={styles.healthWarn}>
            <Text style={styles.strong}>Workouts from your other apps aren’t reaching Hound</Text>
            <Text style={styles.small}>
              {health.platformLabel} is sharing only the workouts Hound saved, so rides and gym sessions from your watch or other apps don’t count. Ask
              again and allow Workouts (or Settings → Health → Data Access & Devices → Hound → Workouts: Full Access).
            </Text>
            <Button label={asking ? 'Asking…' : 'Ask Apple Health again'} small onPress={askHealthAgain} disabled={asking} />
          </View>
        )}
        <StretchLiveCard onOpen={() => onStartRoutine(STRETCH_OPEN)} />
        <RecordReps onRecord={onRecord} onReps={onReps} liveOnly />
        {me === undefined && !error && <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />}
        {error && <Text style={styles.small}>{error}</Text>}
        {noCopy && (
          <View style={styles.card}>
            <Text style={styles.strong}>No connection</Text>
            <Text style={styles.small}>
              Today’s Move points show once you’re back online. You can still start a routine, log strength or log an activity: they’re saved on
              your phone and sync later.
            </Text>
          </View>
        )}
        {me === null && (
          <View style={styles.card}>
            <Text style={styles.strong}>Move points are on their way</Text>
            <Text style={styles.small}>Routines, strength logs and Move points open once Hound’s server is updated.</Text>
          </View>
        )}
        {me && (
          <>
            <View style={styles.card}>
              <View style={styles.between}>
                {/* The rules (how workouts score, the daily limit by hand) behind the ⓘ: they were two paragraphs on the page (Steve, Jan 2027: "clean up many of the pages"). */}
                <Pressable onPress={explainRules} hitSlop={8} style={styles.todayLabel} accessibilityRole="button" accessibilityLabel="Today. How Move points are counted">
                  <Text style={styles.label}>TODAY</Text>
                  <InfoIcon size={13} color={withAlpha(colors.text, 0.55)} weight="bold" />
                </Pressable>
                {/* The strength goal as one chip (it was a card of its own and this line too); the sheet has the weeks. */}
                {g && (
                  <Pressable
                    onPress={() => {
                      setGoalPick(g.target);
                      setSheet('goal');
                    }}
                    hitSlop={6}
                    style={styles.goalChip}
                    accessibilityRole="button"
                    accessibilityLabel={g.set || g.thisWeek > 0 ? `Strength goal: ${g.thisWeek} of ${g.target} this week. Change it` : 'Set a strength goal'}
                  >
                    <BarbellIcon size={13} color={colors.amber} weight="bold" />
                    <Text style={[styles.small, { color: colors.amber, fontFamily: font.headingSemibold }]}>
                      {g.set || g.thisWeek > 0 ? `${g.thisWeek} of ${g.target} this week ›` : 'Strength goal ›'}
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.bigRow}>
                <Text style={[styles.big, { flex: 1 }]}>
                  {fmtPts(total)} <Text style={styles.bigUnit}>Move points</Text>
                </Text>
                {/* Share today (MV1): only once today has something to show. */}
                {total > 0 && (
                  <Pressable onPress={() => setSharingDay(true)} style={styles.sharePill} accessibilityRole="button" accessibilityLabel="Share today's Move points">
                    <ShareNetworkIcon size={15} color={colors.accentActive} weight="bold" />
                    <Text style={styles.shareText}>Share</Text>
                  </Pressable>
                )}
              </View>
              {total > 0 && (
                <>
                  <View style={styles.stack}>
                    {parts.map((p) => (
                      <View key={p.label} style={{ flex: p.pts, backgroundColor: p.color }} />
                    ))}
                  </View>
                  <View style={styles.key}>
                    {parts.map((p) => (
                      <View key={p.label} style={styles.keyItem}>
                        <View style={[styles.keyDot, { backgroundColor: p.color }]} />
                        <Text style={styles.small}>
                          {p.label} {fmtPts(p.pts)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
              {resting && (
                <Pressable
                  onPress={() => Alert.alert(`Resting heart rate: ${resting.bpm} bpm`, restingExplained(resting))}
                  style={styles.restRow}
                  accessibilityRole="button"
                  accessibilityLabel={`Resting heart rate ${resting.bpm} beats a minute. How it's used`}
                >
                  <HeartbeatIcon size={14} color={withAlpha(colors.text, 0.6)} weight="bold" />
                  <Text style={styles.small}>Resting heart rate {resting.bpm} bpm</Text>
                  <Text style={[styles.small, { color: colors.accentActive }]}>ⓘ</Text>
                </Pressable>
              )}
            </View>
            {inPage && <View style={[styles.inPageBar, barRows2 && { flexWrap: 'wrap' }]}>{actionButtons}</View>}

            <View style={[styles.card, { paddingVertical: 4 }]}>
              {/* Recorded in Hound (0320): a row each, like the workouts under
                  them; a tap opens its route, numbers and Share (Steve, Dec
                  2026: "list the activities and then clicking on it, expands
                  the details. This view takes up a lot of permanent space"). */}
              {recordings.filter((r) => visibleRows.has(`r:${r.id}`)).map((r) => {
                const open = openRec === r.id;
                const time = new Date(r.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
                return (
                  <View key={r.id}>
                    <Pressable
                      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                      onPress={() => setOpenRec(open ? null : r.id)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      accessibilityLabel={`${RECORDING_NAME[r.kind]} recorded in Hound at ${time}, ${fmtDist(r.distanceMi, { digits: 2, long: true })} in ${r.minutes} minutes. ${open ? 'Hide' : 'Show'} the route and numbers`}
                    >
                      <ActivityIcon activity={r.kind === 'ride' ? 'cycling' : 'steps'} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[styles.strong, { flexShrink: 1 }]} numberOfLines={1}>
                            {RECORDING_NAME[r.kind]}
                          </Text>
                          <HoundBadge />
                        </View>
                        <Text style={styles.small} numberOfLines={1}>
                          {time} · {r.minutes} min{r.steps != null && r.kind !== 'ride' ? ` · ${fmtPts(r.steps)} steps` : ''}
                        </Text>
                      </View>
                      <Text style={styles.pts}>{fmtDist(r.distanceMi, { digits: 2 })}</Text>
                      <CaretDownIcon size={14} color={colors.accentActive} weight="bold" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
                    </Pressable>
                    {open && <RecordingCard r={r} kennel={kennel} embedded onShare={(_c, rec) => setSharing(rec)} />}
                  </View>
                );
              })}
              {visibleRows.has('steps') && (
              <View style={styles.row}>
                  <ActivityIcon activity="steps" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.strong}>Steps</Text>
                    <Text style={styles.small}>{steps === null ? 'Health isn’t connected' : 'From your phone or watch'}</Text>
                  </View>
                  <Text style={styles.pts}>{steps === null ? '—' : fmtPts(steps)}</Text>
                </View>
              )}
              {items.filter((i) => visibleRows.has(`i:${i.sourceId}`)).map((i) => {
                // A watch or Health workout goes by its own name and the app
                // that recorded it ("Cross Training · Peloton"), and says how
                // it was scored on its own line, so nothing's cut off (0293).
                const fromHealth = i.kind === 'device' || i.kind === 'dup';
                const title = i.ref
                  ? (routineById(i.ref)?.name ?? TEMPLATES.find((t) => t.id === i.ref)?.name ?? ACTIVITY_LABEL[i.activity])
                  : fromHealth
                    ? saidName(i)
                    : (ACTIVITY_LABEL[i.activity] ?? i.name);
                const how =
                  i.kind === 'dup'
                    ? `Same session as ${i.countedAs ?? 'another app'}'s: counted once`
                    : i.effort
                      ? `By heart rate${i.effort.rest ? ` above ${i.effort.rest} bpm` : ''} · ${i.effort.hr} min${i.effort.walk > 0 ? ` · ${i.effort.walk} min walking` : ''}${
                          shortCap && i.minutes < shortCap.min && i.minutes > 0 && i.pts === i.minutes * shortCap.cap
                            ? ` · short, so ${shortCap.cap} a minute at most`
                            : ''
                        }`
                      : fromHealth || i.kind === 'hand'
                        ? `Scored as ${(i.labelKind ? null : ACTIVITY_LABEL[i.activity]) ?? 'Workout'}${i.steps > 0 ? ` · ${fmtPts(i.steps)} steps already counted` : ''}`
                        : null;
                return (
                  <View key={i.sourceId} style={[styles.row, i.kind === 'dup' && { opacity: 0.55 }]}>
                    <ActivityIcon activity={i.activity} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.strong, { flexShrink: 1 }]} numberOfLines={1}>
                          {title}
                        </Text>
                        {byHound(i) && <HoundBadge />}
                      </View>
                      <Text style={styles.small} numberOfLines={1}>
                        {/* Counted reps (0373) are scored by the rep: say how many. */}
                        {i.reps != null && i.kind !== 'covered' ? `${i.reps} reps · ${i.minutes} min · ✓ Counted` : `${i.minutes} min · ${fromHealth ? (i.app ?? 'Watch or Health') : itemTag(i)}`}
                        {i.prs > 0 ? ` · ${i.prs} new best` : ''}
                      </Text>
                      {how && (
                        <Text style={styles.small} numberOfLines={2}>
                          {how}
                        </Text>
                      )}
                      {/* Health sent it as "Other": ask once, and a small Edit after (0547). */}
                      {askWhatItWas(i) ? (
                        <Pressable onPress={() => setNaming(i)} hitSlop={6} style={styles.askPill} accessibilityRole="button" accessibilityLabel={`What was this? ${i.name}, ${i.minutes} minutes`}>
                          <Text style={styles.shareText}>What was this? ›</Text>
                        </Pressable>
                      ) : (
                        (i.label || i.labelKind) &&
                        i.canLabel && (
                          <Pressable onPress={() => setNaming(i)} hitSlop={8} style={{ alignSelf: 'flex-start' }} accessibilityRole="button" accessibilityLabel={`Change what ${title} was`}>
                            <Text style={[styles.small, { color: colors.accentActive }]}>Edit</Text>
                          </Pressable>
                        )
                      )}
                    </View>
                    <Text style={styles.pts}>{fmtPts(i.pts)}</Text>
                  </View>
                );
              })}
              {(hiddenRows > 0 || (allRows && listOrder.length > mustShow.size)) && (
                <Pressable onPress={() => setAllRows((v) => !v)} style={styles.seeAll} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: allRows }}>
                  <Text style={styles.link}>{allRows ? 'Show less' : `See all ${listOrder.length}`}</Text>
                  <CaretDownIcon size={13} color={colors.accentActive} weight="bold" style={{ transform: [{ rotate: allRows ? '180deg' : '0deg' }] }} />
                </Pressable>
              )}
              {items.length === 0 && recordings.length === 0 && <Text style={[styles.small, { paddingVertical: 10 }]}>No workouts yet today. Record, count reps, start a session or log one {inPage ? 'above' : 'below'}.</Text>}
            </View>

            {/* Everything else on Move, one card of tiles (it was five rows and cards,
                and Your steps' four under them). */}
            {tiles.length > 0 && (
              <View style={[styles.card, styles.tiles]}>
                {tiles.map((t) => (
                  <Pressable key={t.key} onPress={t.onPress} style={({ pressed }) => [styles.tile, tileW, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={t.a11y ?? t.label}>
                    <View style={[styles.tileIcon, t.on && { backgroundColor: withAlpha(colors.green, 0.22), borderWidth: 1.5, borderColor: colors.green }]}>
                      <t.Icon size={20} color={t.on ? colors.green : colors.accentActive} weight="bold" />
                    </View>
                    <Text style={styles.tileText} numberOfLines={2}>
                      {t.label}
                    </Text>
                    {t.sub ? (
                      <Text style={[styles.tileSub, t.on && { color: colors.green }]} numberOfLines={1}>
                        {t.sub}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
        {footer}
      </ScrollView>
      {me && !inPage && (
        <View style={[styles.pinned, barRows2 && { flexWrap: 'wrap' }]}>
          {actionButtons}
        </View>
      )}
      {sheet === 'log' && (
        <TileSheet title="Log" onClose={() => setSheet(null)}>
          <Pressable
            style={styles.pick}
            onPress={() => {
              setSheet(null);
              setLogOpen(true);
            }}
            accessibilityRole="button"
          >
            <ActivityIcon activity="other" size={38} />
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>Log an activity</Text>
              <Text style={styles.small}>A class, a game, a ride without a watch</Text>
            </View>
          </Pressable>
          <Pressable style={styles.pick} onPress={() => setSheet('strength')} accessibilityRole="button">
            <ActivityIcon activity="strength_light" size={38} />
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>Log strength</Text>
              <Text style={styles.small}>Sets and weights, timed while it’s open</Text>
            </View>
          </Pressable>
        </TileSheet>
      )}

      {sheet === 'routine' && (
        <TileSheet title="Start a session" onClose={() => setSheet(null)}>
          <View style={styles.tseg}>
            {(['recover', ...(onBreathe ? ['breathe'] : []), ...(onBeStill ? ['still'] : []), 'strength'] as ('recover' | 'breathe' | 'still' | 'strength')[]).map((t) => (
              <Pressable
                key={t}
                style={[styles.tsegBtn, sessionSide === t && styles.tsegOn]}
                onPress={() => setSessionSide(t)}
                accessibilityRole="button"
                accessibilityState={{ selected: sessionSide === t }}
              >
                <Text style={[styles.tsegText, sessionSide === t && { color: '#fff' }]}>{t === 'recover' ? 'Recover' : t === 'breathe' ? 'Breathe' : t === 'still' ? 'Be still' : 'Strength'}</Text>
              </Pressable>
            ))}
          </View>
          {sessionSide === 'recover' ? (
            <RecoverSide
              styles={styles}
              colors={colors}
              houndName={houndName}
              going={stretchGoing}
              pick={recoverPick(me?.items ?? [])}
              onStart={(id, fromPick) => {
                if (fromPick) noteStretch('pick_tap', id);
                setSheet(null);
                onStartRoutine(id);
              }}
            />
          ) : sessionSide === 'still' && onBeStill ? (
            <StillSide
              styles={styles}
              colors={colors}
              sport={todaySport(me?.items ?? [])}
              onOpen={(id, sport) => {
                setSheet(null);
                onBeStill(id, sport);
              }}
            />
          ) : sessionSide === 'breathe' && onBreathe ? (
            <BreatheSide
              styles={styles}
              colors={colors}
              onOpen={(track) => {
                setSheet(null);
                onBreathe(track);
              }}
            />
          ) : (
            <>
            {/* Move together (0275): the same routine with friends. */}
            <View style={styles.tseg}>
              {[false, true].map((t) => (
                <Pressable
                  key={String(t)}
                  style={[styles.tsegBtn, together === t && styles.tsegOn]}
                  onPress={() => setTogether(t)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: together === t }}
                >
                  {t && <UsersThreeIcon size={15} color={together ? '#fff' : colors.accentActive} weight="fill" />}
                  <Text style={[styles.tsegText, together === t && { color: '#fff' }]}>{t ? 'With friends' : 'Just me'}</Text>
                </Pressable>
              ))}
            </View>
            {together && (
              <Text style={styles.small}>
                Pick a routine, then who. Each of you does it on your own phone; when everyone who joins finishes, you each get Bones.
              </Text>
            )}
            {ROUTINES.filter((r) => !isStretchRoutine(r.id)).map((r) => (
              <Pressable
                key={r.id}
                style={styles.pick}
                onPress={() => {
                  if (together) {
                    setTogetherRoutine(r.id);
                    setSheet('friends');
                    return;
                  }
                  setSheet(null);
                  onStartRoutine(r.id);
                }}
                accessibilityRole="button"
              >
                <ActivityIcon activity={r.id.startsWith('stretch') ? 'stretching' : 'strength_light'} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{r.name}</Text>
                  <Text style={styles.small}>
                    {r.gear} · {r.moves.length} moves{r.rounds > 1 ? ` × ${r.rounds}` : ''} · {r.workSec} s on, {r.restSec} s rest
                  </Text>
                </View>
                <Text style={styles.small}>{routineMinutes(r)} min</Text>
              </Pressable>
            ))}
              <Text style={styles.small}>Hound times it, so it counts in full: ✓ Timed.</Text>
            </>
          )}
        </TileSheet>
      )}
      {sheet === 'friends' && (
        <TileSheet title={`Move together: ${routineById(togetherRoutine ?? '')?.short ?? 'routine'}`} onClose={() => setSheet(null)}>
          <Text style={styles.small}>Friends get a notification and an hour to join. You can start as soon as you like.</Text>
          {friends === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : friends.length === 0 ? (
            <Text style={styles.small}>Add friends to move together.</Text>
          ) : (
            <FriendPickList
              items={friends}
              pickedIds={picked}
              onUnpick={(id) => setPicked((p) => p.filter((x) => x !== id))}
              renderItem={(f) => {
                const on = picked.includes(f.userId);
                return (
                  <Pressable
                    style={styles.friend}
                    onPress={() => setPicked((p) => (on ? p.filter((x) => x !== f.userId) : p.length >= 10 ? p : [...p, f.userId]))}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    {on ? <CheckSquareIcon size={22} color={colors.accentActive} weight="fill" /> : <SquareIcon size={22} color={withAlpha(colors.text, 0.4)} />}
                    <Avatar initials={f.initials} tint={colors.accent800} size={32} fontSize={12} frameId={f.frameId} backgroundId={f.backgroundId} iconId={f.iconId} />
                    <Text style={[styles.strong, { flex: 1 }]} numberOfLines={1}>
                      {f.name}
                    </Text>
                  </Pressable>
                );
              }}
            />
          )}
          <Button
            label={saving ? 'Inviting…' : picked.length ? `Invite ${picked.length} and open the lobby` : 'Pick friends to invite'}
            variant="primary"
            block
            disabled={saving || picked.length === 0}
            onPress={startTogether}
          />
        </TileSheet>
      )}
      {sheet === 'snacks' && snacks && (
        <TileSheet title="Movement snacks" onClose={() => setSheet(null)}>
          <Text style={styles.small}>
            A nudge now and then: {snacks.steps} steps in the next {snacks.minutes} minutes, counted by your phone. +{snacks.bones} Bones each, up to{' '}
            {snacks.maxDay} a day.
          </Text>
          <View style={styles.between}>
            <Text style={styles.strong}>Nudge me</Text>
            <Switch ios_backgroundColor={withAlpha(colors.text, 0.3)}
              value={snacks.enabled}
              onValueChange={(v) => saveSnacks(v, v && snacks.windows.length === 0 ? ['midday', 'afternoon'] : snacks.windows)}
              trackColor={{ true: colors.accent }}
            />
          </View>
          {snacks.enabled && (
            <>
              <Text style={styles.label}>WHEN (ONE NUDGE IN EACH)</Text>
              <View style={styles.chips}>
                {SNACK_WINDOWS.map((w) => {
                  const on = snacks.windows.includes(w.id);
                  return (
                    <Pressable
                      key={w.id}
                      style={[styles.chip, on && styles.chipOn]}
                      onPress={() => saveSnacks(true, on ? snacks.windows.filter((x) => x !== w.id) : [...snacks.windows, w.id])}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={[styles.chipText, on && { color: '#fff' }]}>{w.label}</Text>
                      <Text style={[styles.chipSub, on && { color: 'rgba(255,255,255,0.8)' }]}>
                        {w.from > 12 ? w.from - 12 : w.from}–{w.to > 12 ? w.to - 12 : w.to}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          <Text style={styles.small}>
            Today: {snacks.today.done} done · {snacks.today.paid} of {snacks.maxDay} with Bones.
          </Text>
          <Button
            label="Take one now"
            variant="primary"
            block
            onPress={() => {
              setSheet(null);
              onSnack();
            }}
          />
        </TileSheet>
      )}
      {sheet === 'strength' && (
        <TileSheet title="Log strength" onClose={() => setSheet(null)}>
          {TEMPLATES.map((t) => (
            <Pressable
              key={t.id}
              style={styles.pick}
              onPress={() => {
                setSheet(null);
                onStartStrength(t.id);
              }}
              accessibilityRole="button"
            >
              <ActivityIcon activity="strength_light" size={38} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{t.name}</Text>
                <Text style={styles.small} numberOfLines={1}>
                  {t.exercises.length ? t.exercises.join(', ') : 'Add your own exercises'}
                </Text>
              </View>
            </Pressable>
          ))}
          <Text style={styles.small}>It times you while it’s open. Tick sets as you go; weights are optional.</Text>
        </TileSheet>
      )}
      {sheet === 'goal' && (
        <TileSheet title="Your strength goal" onClose={() => setSheet(null)}>
          {g && (
            <View style={{ gap: 6 }}>
              <StrengthWeeks goal={g} />
              <Text style={styles.small}>
                {g.streak > 0 ? `Week streak: ${g.streak}. ` : ''}
                {g.thisWeek >= g.target ? 'This week’s done. ' : `${g.target - g.thisWeek} to go this week. `}A week counts when you reach your goal.
              </Text>
            </View>
          )}
          <Text style={styles.label}>STRENGTH SESSIONS A WEEK</Text>
          <Text style={[styles.big, { textAlign: 'center', fontSize: 52, lineHeight: 58 }]}>{goalPick}</Text>
          <Text style={[styles.small, { textAlign: 'center' }]}>{GOAL_NOTES[goalPick]}</Text>
          <View style={styles.seg}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setGoalPick(n)}
                style={[styles.segBtn, goalPick === n && styles.segOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: goalPick === n }}
              >
                <Text style={[styles.segText, goalPick === n && { color: colors.text }]}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.small}>A routine, a strength log, or strength from your watch or logged by hand. One a day counts toward the week.</Text>
          <Button
            label={saving ? 'Saving…' : 'Save'}
            variant="primary"
            block
            disabled={saving}
            onPress={async () => {
              setSaving(true);
              try {
                const s = await setStrengthTarget(goalPick);
                setMe((m) => (m ? { ...m, strength: s } : m));
                setSheet(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not save.');
              } finally {
                setSaving(false);
              }
            }}
          />
        </TileSheet>
      )}
      <LogWorkoutSheet
        visible={logOpen}
        onClose={() => setLogOpen(false)}
        onChanged={() => {
          invalidateLoggedSamples();
          load();
        }}
      />
      {sharing && <WorkoutShareSheet recording={sharing} onClose={() => setSharing(null)} />}
      {naming && <WhatWasThisSheet item={naming} recent={me?.labels ?? []} onClose={() => setNaming(null)} onSaved={load} />}
      {sharingDay && (
        <MoveShareSheet
          total={total}
          parts={parts}
          workouts={shareWorkouts}
          recordings={recordings}
          workItems={workItems}
          resting={resting?.bpm ?? null}
          onClose={() => setSharingDay(false)}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
    body: { padding: 16, gap: 12, paddingBottom: 24 },
    healthWarn: { gap: 6, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.amber, backgroundColor: withAlpha(colors.amber, 0.1), alignItems: 'flex-start' },
    card: { borderRadius: 16, backgroundColor: colors.surface, padding: 12, gap: 6 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 9,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.08),
    },
    label: { fontSize: 11, letterSpacing: 0.7, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    big: { fontSize: 34, lineHeight: 40, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    bigUnit: { fontSize: 14, fontFamily: font.body, color: withAlpha(colors.text, 0.6) },
    bigRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    sharePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: colors.accentActive,
    },
    askPill: {
      alignSelf: 'flex-start',
      marginTop: 6,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.5),
      paddingVertical: 5,
      paddingHorizontal: 12,
    },
    shareText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.accentActive },
    stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.06), gap: 2 },
    key: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    keyItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    restRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, alignSelf: 'flex-start' },
    keyDot: { width: 8, height: 8, borderRadius: 2 },
    strong: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    pts: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    todayLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    goalChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 14, backgroundColor: withAlpha(colors.amber, 0.12) },
    seeAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 0, paddingVertical: 14, paddingHorizontal: 4 },
    tile: { width: '25%', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
    tileIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.accent, 0.14) },
    tileText: { fontSize: 12.5, lineHeight: 16, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
    tileSub: { fontSize: 11, color: withAlpha(colors.text, 0.55), textAlign: 'center' },
    link: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    pinned: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.1),
    },
    inPageBar: { flexDirection: 'row', gap: 6 },
    act: { flex: 1, minHeight: 64, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6 },
    act2: { flexBasis: '45%', flexDirection: 'row', minHeight: 48, gap: 8 },
    actText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
    tseg: { flexDirection: 'row', borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.06), padding: 3, gap: 3 },
    tsegBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingVertical: 8 },
    tsegOn: { backgroundColor: colors.accent },
    tsegText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    friend: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: withAlpha(colors.text, 0.06), alignItems: 'center' },
    chipOn: { backgroundColor: colors.accent },
    chipText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    chipSub: { fontSize: 11, color: withAlpha(colors.text, 0.55) },
    pick: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.08),
    },
    seg: { flexDirection: 'row', backgroundColor: withAlpha(colors.text, 0.06), borderRadius: 12, padding: 4, gap: 4 },
    segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 15, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
  });
}

// Start a session, pinned at the bottom: while Just stretch goes it says
// so, with the clock, and goes back to it rather than offering another.
function SessionAct({ styles, colors, actW, onStart, onOpen }: { styles: ReturnType<typeof makeStyles>; colors: Palette; actW: object | null; onStart: () => void; onOpen: () => void }) {
  const live = useLiveSession();
  const s = live?.kind === 'stretch' ? live : null;
  const secs = useLiveClock(s);
  if (s)
    return (
      <Pressable style={[styles.act, actW, { backgroundColor: withAlpha(colors.amber, 0.16), borderWidth: 1.5, borderColor: colors.amber }]} onPress={onOpen} accessibilityRole="button">
        <Text style={[styles.actText, { fontVariant: ['tabular-nums'] }]}>{liveClock(secs)}</Text>
        <Text style={styles.actText}>{s.paused ? 'Stretch paused' : 'Back to stretch'}</Text>
      </Pressable>
    );
  return (
    <Pressable style={[styles.act, actW]} onPress={onStart} accessibilityRole="button">
      <PlayIcon size={20} color={colors.accentActive} weight="fill" />
      <Text style={styles.actText} numberOfLines={2}>Session</Text>
    </Pressable>
  );
}

// Start a session → Recover (C1 and C11 on the design canvas): what to
// stretch now, picked from your last workout or the time of day, with Just
// stretch beside it; then every stretch by who it's for.
function RecoverSide({
  styles,
  colors,
  houndName,
  going,
  pick,
  onStart,
}: {
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  houndName: string;
  going: boolean;
  pick: { routineId: string; why: string };
  onStart: (routineId: string, fromPick?: boolean) => void;
}) {
  const r = routineById(pick.routineId);
  useEffect(() => {
    noteStretch('pick_seen', pick.routineId);
  }, [pick.routineId]);
  const daily = ['wake', 'bed', 'rest'];
  const list = [...STRETCHES.filter((x) => !daily.includes(x.for)), ...STRETCHES.filter((x) => daily.includes(x.for))];
  const desk = routineById('stretch5');
  return (
    <View style={{ gap: 10 }}>
      {going && <StretchLiveCard onOpen={() => onStart(STRETCH_OPEN)} />}
      {r && (
        <View style={{ borderRadius: 16, padding: 12, gap: 10, backgroundColor: withAlpha(colors.amber, 0.1), borderWidth: 1, borderColor: withAlpha(colors.amber, 0.35) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 96, height: 72, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <StretchHound size={66} mat={withAlpha(colors.amber, 0.4)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: colors.amber, fontFamily: font.headingSemibold, letterSpacing: 0.5 }]}>{pick.why.toUpperCase()}</Text>
              <Text style={styles.strong}>
                {r.name} · {routineMinutes(r)} min
              </Text>
              {'parts' in r && <Text style={styles.small}>{(r as { parts: string }).parts}</Text>}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!going && <Button label="Just stretch" style={{ flex: 1 }} onPress={() => onStart(STRETCH_OPEN)} />}
            <Button label={`Start with ${houndName}`} variant="primary" style={{ flex: 1.4 }} onPress={() => onStart(r.id, true)} />
          </View>
        </View>
      )}
      {[...list, ...(desk ? [desk] : [])].map((x) => (
        <Pressable key={x.id} style={styles.pick} onPress={() => onStart(x.id)} accessibilityRole="button">
          <ActivityIcon activity="stretching" size={38} />
          <View style={{ flex: 1 }}>
            <Text style={styles.strong}>{x.name}</Text>
            <Text style={styles.small} numberOfLines={1}>
              {'parts' in x ? (x as { parts: string }).parts : `${x.gear} · ${x.moves.length} stretches`}
            </Text>
          </View>
          <Text style={styles.small}>{routineMinutes(x)} min</Text>
        </Pressable>
      ))}
      <Text style={styles.small}>Stretching earns Move points by the minute, and Hound times it: ✓ Timed. Just stretch counts its first hour.</Text>
    </View>
  );
}

// The day's last workout's sport, for Be still's "After your workout".
function todaySport(items: { activity: string; name: string; ref: string | null; occurredAt: string; kind?: string }[]): 'run' | 'ride' | 'lift' | null {
  const today = new Date().toDateString();
  const list = items
    .filter((i) => i.kind !== 'dup' && new Date(i.occurredAt).toDateString() === today)
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  for (const i of list) {
    const f = recoverForWorkout(i.activity, i.name, i.ref);
    if (!f) continue;
    if (f.id === 'stretch_run') return 'run';
    if (f.id === 'stretch_ride') return 'ride';
    if (f.id === 'stretch_legs' || f.id === 'stretch_upper') return 'lift';
  }
  return null;
}

// Start a session → Be still (S1): your hound asleep in the night, this
// month's nights, last night's session once, and the sessions: Wind down and
// Sleep. "After your workout" shows on a day with a run, a ride or a lift.
function StillSide({
  styles,
  colors,
  sport,
  onOpen,
}: {
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  sport: 'run' | 'ride' | 'lift' | null;
  onOpen: (id: string, sport: 'run' | 'ride' | 'lift' | null) => void;
}) {
  const [st, setSt] = useState<StillState | null>(null);
  const [shown, setShown] = useState<StillFinish | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let s = await getStillState();
        if (s.open) {
          await finishLeftOpen(s);
          s = await getStillState();
        }
        if (!live) return;
        setSt(s);
        const r = await takeToShow();
        if (live) setShown(r);
      } catch {
        // The list still works.
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const ink = STILL_INDIGO;
  const rows = SESSIONS.filter((x) => x.id !== 'after' || sport);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#14163a' }}>
        <View style={{ width: 92, height: 66, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>
          <Text style={{ position: 'absolute', top: 2, right: 6, fontSize: 18, color: '#f5e9b8' }}>☾</Text>
          <StretchHound size={60} mat="#252a5c" mood="sleepy" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {shown ? (
            <>
              <Text style={[styles.small, { color: ink, fontFamily: font.headingSemibold, letterSpacing: 0.5 }]}>{shown.kind === 'sleep' ? 'LAST NIGHT' : 'YOUR LAST WIND-DOWN'}</Text>
              <Text style={[styles.strong, { color: '#e7e8fb' }]}>
                {Math.round(shown.seconds / 60)} calm minutes{shown.bones > 0 ? ` · +${shown.bones} Bones` : ''}
              </Text>
            </>
          ) : (
            <Text style={[styles.strong, { color: '#e7e8fb' }]}>Wind down, or fall asleep, with your hound</Text>
          )}
          <Text style={[styles.small, { color: 'rgba(231,232,251,0.65)' }]}>
            {st && st.nightsMonth > 0 ? `${st.nightsMonth} ${st.nightsMonth === 1 ? 'night' : 'nights'} this month · ` : ''}
            {st ? `${st.calmMinWeek} calm min this week` : 'Words, a voice and a sound to sleep to'}
          </Text>
        </View>
      </View>
      {(['wind', 'sleep'] as const).map((k) => (
        <View key={k} style={{ gap: 8 }}>
          <Text style={[styles.small, { fontFamily: font.headingSemibold, letterSpacing: 0.5 }]}>{k === 'wind' ? 'WIND DOWN · 5-10 MIN' : 'SLEEP · 20-40 MIN'}</Text>
          {rows
            .filter((x) => x.kind === k)
            .map((x) => (
              <Pressable key={x.id} style={[styles.pick, { borderBottomColor: ink }]} onPress={() => onOpen(x.id, sport)} accessibilityRole="button">
                <View style={{ width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(ink, 0.16) }}>
                  <MoonStarsIcon size={21} color={ink} weight="fill" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{x.id === 'after' ? afterTitle(sport) : x.title}</Text>
                  <Text style={styles.small} numberOfLines={1}>
                    {x.sub}
                  </Text>
                </View>
                <Text style={styles.small}>{x.minutes > 0 ? `${x.minutes} min` : 'Timer'}</Text>
              </Pressable>
            ))}
        </View>
      ))}
      <Text style={[styles.small, { color: withAlpha(colors.text, 0.6) }]}>
        No Move points: the day’s first calm session (this or Breathe) pays Bones and keeps your Hound streak. Playing your own music? Pick Quiet and it keeps playing.
      </Text>
    </View>
  );
}

// Start a session → Breathe (C4, C7): the two tracks, each opening its levels.
function BreatheSide({ styles, colors, onOpen }: { styles: ReturnType<typeof makeStyles>; colors: Palette; onOpen: (track: 'calm' | 'cardio') => void }) {
  const teal = '#4fc3b8';
  const rows: { track: 'calm' | 'cardio'; title: string; sub: string }[] = [
    { track: 'calm', title: 'Calm', sub: 'Slow breathing, box, the long sigh, wind down. Five levels, each calmer' },
    { track: 'cardio', title: 'Cardio', sub: 'Nose only on easy runs, then holds that build. 18 and over' },
  ];
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <Pressable key={r.track} style={[styles.pick, { borderBottomColor: teal }]} onPress={() => onOpen(r.track)} accessibilityRole="button">
          <View style={{ width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(teal, 0.16) }}>
            <WindIcon size={21} color={teal} weight="bold" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.strong}>{r.title}</Text>
            <Text style={styles.small}>{r.sub}</Text>
          </View>
          <Text style={[styles.strong, { color: teal }]}>Open</Text>
        </Pressable>
      ))}
      <Text style={styles.small}>Breathing isn’t Move points: the day’s first session pays Bones and keeps your Hound streak. Sit or lie down, never in water or driving.</Text>
    </View>
  );
}
