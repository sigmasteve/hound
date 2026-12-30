import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon, CheckCircleIcon, PencilSimpleIcon, PersonSimpleRunIcon, TargetIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { AddMilesSheet } from './AddMilesSheet';
import { usePinnedAction } from './PinnedAction';
import { SegmentedControl } from './SegmentedControl';
import { useHealthProvider } from '../health/HealthContext';
import type { WorkoutSample } from '../health/types';
import { getChallengeDays, localDayKey, workoutCounts } from '../challenges/challengeDays';
import { syncChallengeProgressFromDevice } from '../challenges/deviceSync';
import { hasMilesChoices, milesCount, milesModeOf, mphText, onFootWhy, type MilesMode } from '../challenges/milesCount';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { toUnit, unitLong, useDistanceUnit } from '../units/distance';
import type { BoardEntry } from '../challenges/board';
import type { Challenge } from '../challenges/types';
import {
  getHandMiles,
  getWorkoutSkips,
  MILES_ACTIVITIES,
  milesText,
  setMilesCounts,
  skipWorkout,
  type HandMilesEntry,
  type HandMilesState,
} from '../challenges/handMilesApi';
import { AroundYou, RulesFold } from './picture/PictureFirst';

// A miles challenge's own card (0304), on its page:
// - With a goal for each person ("100 miles each"): everyone's bar to the
//   goal, who's reached it, and how many have.
// - With miles by hand on: "Add miles" pinned to the page (Steve's rule:
//   every action seen without scrolling), the sheet, and your entries:
//   tap one to change its miles, day or activity, or delete it. Hand miles
//   are marked ✎ on the bars.
// - Counting logged workouts (0307): your phone's workouts in it, which
//   count, and Don't count / Count again on each; the creator picks on
//   foot (walks, runs, hikes), rides only (0525) or both. After a change the phone
//   counts again and the page reads the board.
// Picture first (components/picture/PictureFirst.tsx): the bars around you,
// one short line a part, and the explanations in one fold at the end.

// Why Peloton's speed decided it (0308): "a bike, top speed 27 mph", "on
// the Tread, top speed 6 mph".
function speedNote(w: WorkoutSample): string {
  const why = onFootWhy(w);
  if (why.by === 'name' || w.maxSpeedMps == null) return '';
  return why.by === 'speed_ride' ? ` · a bike, top speed ${mphText(w.maxSpeedMps)}` : ` · on the Tread, top speed ${mphText(w.maxSpeedMps)}`;
}

function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function MilesCard({
  challenge,
  board,
  userId,
  onChanged,
  hideGoals,
}: {
  challenge: Challenge;
  board: BoardEntry[];
  userId: string | undefined;
  // After hand miles change, so the page reads the board again.
  onChanged: () => void;
  // Extended distance (0423) shows everyone against their own goal on its
  // own card; this one keeps Add miles and the workouts.
  hideGoals?: boolean;
}) {
  const { colors, text } = useTheme();
  // In the person's unit (0351); everything underneath stays in miles.
  const u = useDistanceUnit();
  const km = u === 'km';
  const d = (mi: number) => milesText(toUnit(mi, u));
  const whole = (mi: number) => (km ? Math.round(toUnit(mi, u)).toLocaleString() : milesText(mi));
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [state, setState] = useState<HandMilesState | null>(null);
  const [open, setOpen] = useState(false);
  // The entry being changed, or null when adding.
  const [editing, setEditing] = useState<HandMilesEntry | null>(null);
  const joined = !!userId && board.some((r) => r.userId === userId);
  const perPerson = !!challenge.distancePerPerson && !hideGoals;
  const goal = challenge.distanceGoalMi ?? 0;

  const load = useCallback(() => {
    if (!joined) return;
    getHandMiles(challenge.id)
      .then(setState)
      .catch(() => setState(null));
  }, [challenge.id, joined]);
  useEffect(load, [load]);

  // What counts (0307).
  const health = useHealthProvider();
  const choices = hasMilesChoices(challenge);
  const isCreator = !!userId && challenge.createdBy === userId;
  const [mode, setMode] = useState<MilesMode>(milesModeOf(challenge));
  useEffect(() => setMode(milesModeOf(challenge)), [challenge.milesOnFoot, challenge.milesRidesOnly]);
  const [workouts, setWorkouts] = useState<WorkoutSample[] | null>(null);
  const [skips, setSkips] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    if (!choices || !joined) return;
    let cancelled = false;
    (async () => {
      const [days, all, sk] = await Promise.all([getChallengeDays(challenge), health.getRecentWorkouts(200), getWorkoutSkips(challenge.id)]);
      if (cancelled) return;
      setSkips(sk);
      setWorkouts(
        all.filter((w) => (w.distanceMi ?? 0) > 0 && workoutCounts(days, w.when)).sort((a, b) => b.when.getTime() - a.when.getTime()),
      );
    })().catch(() => !cancelled && setWorkouts([]));
    return () => {
      cancelled = true;
    };
  }, [choices, joined, challenge, health]);

  // Count again on the phone with the new choices, then read the board.
  const recount = async (m: MilesMode) => {
    await syncChallengeProgressFromDevice({ ...challenge, milesOnFoot: m === 'foot', milesRidesOnly: m === 'rides' }, health);
    onChanged();
  };
  const toggle = async (w: WorkoutSample, skip: boolean) => {
    setBusy(w.id);
    try {
      setSkips(await skipWorkout(challenge.id, w.id, skip));
      await recount(mode);
    } catch (e) {
      Alert.alert('That didn’t save', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const pickMode = async (m: MilesMode) => {
    if (m === mode) return;
    const was = mode;
    setMode(m);
    setBusy('foot');
    try {
      await setMilesCounts(challenge.id, m);
      await recount(m);
    } catch (e) {
      setMode(was);
      Alert.alert('That didn’t save', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const canAdd = !!state && state.cap != null && !state.reason;
  const addNew = () => {
    setEditing(null);
    setOpen(true);
  };
  const pinned = usePinnedAction(canAdd ? { label: km ? 'Add distance' : 'Add miles', onPress: addNew } : null);

  const changed = (s: HandMilesState) => {
    setState(s);
    onChanged();
  };

  const people = board.filter((r) => !r.isBot);
  const reached = perPerson && goal > 0 ? people.filter((r) => r.totalDistanceMi >= goal).length : 0;
  const sorted = [...people].sort((a, b) => b.totalDistanceMi - a.totalDistanceMi);
  const mine = state?.entries ?? [];

  const showCounting = choices && joined;
  if (!perPerson && !canAdd && mine.length === 0 && !showCounting) return null;
  // The explanations, folded into one "How it works".
  const rules = [
    ...(perPerson && goal > 0 ? [`Everyone has their own ${whole(goal)} ${unitLong(undefined, u)} to cover. The board ranks the most ${km ? 'distance' : 'miles'}.`] : []),
    ...(canAdd || mine.length > 0
      ? [`Your phone’s ${km ? 'distance counts on its' : 'miles count on their'} own. Add what it missed by hand: a walk without your phone, a treadmill. Missed a few days? Add them back to the start.`]
      : []),
    ...(showCounting
      ? [
          `${mode === 'foot' ? 'Walks, runs and hikes count. Rides and other workouts don’t.' : mode === 'rides' ? 'Only bike rides count: Cycling, Spin and Peloton rides. Walks, runs and other workouts don’t.' : km ? 'Every workout’s distance counts, rides too.' : 'Every workout’s miles count, rides too.'}${
            isCreator ? ' You pick what counts, for everyone.' : ''
          } Leave out any of yours that shouldn’t count.`,
        ]
      : []),
  ];
  const listed = workouts ? (showAll ? workouts : workouts.slice(0, 6)) : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {perPerson && goal > 0 && (
        <>
          <View style={styles.head}>
            <TargetIcon size={16} color={colors.accent} />
            <Text style={[text.h4, { flex: 1 }]}>{whole(goal)} {unitLong(undefined, u)} each</Text>
            <Text style={styles.headNote}>
              {reached} of {people.length} there
            </Text>
          </View>
          <AroundYou
            rows={sorted}
            isMe={(r) => r.userId === userId}
            keyOf={(r) => r.userId}
            render={(r) => {
              const pct = Math.min(1, r.totalDistanceMi / goal);
              const done = r.totalDistanceMi >= goal;
              const hand = state?.byUser[r.userId] ?? 0;
              const isMe = r.userId === userId;
              return (
                <View style={styles.person}>
                  <Avatar initials={r.initials} tint={isMe ? TINT_A : TINT_N} size={28} fontSize={11} frameId={r.frameId} backgroundId={r.backgroundId} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.personTop}>
                      <Text style={[styles.name, isMe && { color: colors.accentActive }]} numberOfLines={1}>
                        {isMe ? 'You' : r.name}
                      </Text>
                      {done && <CheckCircleIcon size={15} color={colors.green} weight="fill" />}
                      <Text style={styles.miles}>
                        {milesText(Math.floor(toUnit(r.totalDistanceMi, u) * 10) / 10)}
                        <Text style={styles.of}> / {whole(goal)} {u}</Text>
                      </Text>
                    </View>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: done ? colors.green : colors.accent }]} />
                    </View>
                    {hand > 0 && <Text style={styles.hand}>✎ {d(hand)} {u} added by hand</Text>}
                  </View>
                </View>
              );
            }}
          />
        </>
      )}

      {(canAdd || mine.length > 0) && (
        <View style={{ gap: 8 }}>
          <View style={styles.head}>
            <PencilSimpleIcon size={16} color={colors.accent} />
            <Text style={[text.h4, { flex: 1 }]}>{km ? 'Your distance by hand' : 'Your miles by hand'}</Text>
            {state?.cap != null && <Text style={styles.headNote}>up to {d(state.cap)} {u} a day</Text>}
          </View>
          {mine.length === 0 ? (
            <Text style={styles.note}>Add what your phone missed.</Text>
          ) : (
            mine.slice(0, 10).map((e) => (
              <Pressable
                key={e.id}
                disabled={!e.canEdit}
                onPress={() => {
                  setEditing(e);
                  setOpen(true);
                }}
                style={styles.entry}
                accessibilityRole="button"
                accessibilityLabel={`${dayLabel(e.day)}, ${e.activity}, ${d(e.miles)} ${unitLong(undefined, u)}${e.canEdit ? '. Change it' : ''}`}
              >
                <Text style={styles.entryDay}>{dayLabel(e.day)}</Text>
                <Text style={styles.entryText}>
                  {MILES_ACTIVITIES.find((a) => a.id === e.activity)?.label} · <Text style={styles.entryMiles}>{d(e.miles)} {u}</Text>
                </Text>
                {e.canEdit && <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />}
              </Pressable>
            ))
          )}
          {mine.length > 0 && canAdd && <Text style={styles.note}>Tap one to change it or delete it.</Text>}
          {canAdd && !pinned && (
            <Pressable onPress={addNew} style={styles.add} accessibilityRole="button">
              <Text style={styles.addText}>{km ? 'Add distance' : 'Add miles'}</Text>
            </Pressable>
          )}
        </View>
      )}
      {showCounting && (
        <View style={{ gap: 8 }}>
          <View style={styles.head}>
            <PersonSimpleRunIcon size={16} color={colors.accent} />
            <Text style={[text.h4, { flex: 1 }]}>Your workouts</Text>
            {busy === 'foot' && <ActivityIndicator size="small" color={colors.accent} />}
          </View>
          {isCreator ? (
            <View style={{ gap: 5 }}>
              <Text style={styles.note}>What counts, for everyone</Text>
              <SegmentedControl
                options={[
                  { value: 'foot' as const, label: 'On foot' },
                  { value: 'rides' as const, label: 'Rides only' },
                  { value: 'both' as const, label: 'Both' },
                ]}
                value={mode}
                onChange={(v) => void pickMode(v)}
              />
            </View>
          ) : null}
          <Text style={styles.note}>
            {mode === 'foot' ? 'Walks, runs and hikes count.' : mode === 'rides' ? 'Only bike rides count.' : 'Walks, runs, hikes and rides count.'}
          </Text>
          {workouts == null ? (
            <ActivityIndicator color={colors.accent} />
          ) : workouts.length === 0 ? (
            <Text style={styles.note}>No workouts with {km ? 'a distance' : 'miles'} yet.</Text>
          ) : (
            listed.map((w) => {
              const how = milesCount({ milesOnFoot: mode === 'foot', milesRidesOnly: mode === 'rides' }, w, skips);
              const day = dayLabel(localDayKey(w.when));
              return (
                <View key={w.id} style={[styles.entry, how !== 'counts' && { opacity: 0.6 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.entryText} numberOfLines={1}>
                      {w.name} · <Text style={styles.entryMiles}>{d(w.distanceMi ?? 0)} {u}</Text>
                    </Text>
                    <Text style={styles.wDay}>
                      {day}
                      {how === 'counts'
                        ? ' · counts'
                        : how === 'left_out'
                          ? ' · left out'
                          : how === 'not_ride'
                            ? ' · not a ride, doesn’t count'
                            : ' · not on foot, doesn’t count'}
                      {speedNote(w)}
                    </Text>
                  </View>
                  {how !== 'not_on_foot' && how !== 'not_ride' &&
                    (busy === w.id ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : (
                      <Pressable
                        onPress={() => void toggle(w, how === 'counts')}
                        disabled={!!busy}
                        style={[styles.wBtn, how === 'left_out' && styles.wBtnOn]}
                        accessibilityRole="button"
                        accessibilityLabel={`${how === 'counts' ? 'Don’t count' : 'Count again'}: ${w.name}, ${day}`}
                      >
                        <Text style={styles.wBtnText}>{how === 'counts' ? 'Don’t count' : 'Count again'}</Text>
                      </Pressable>
                    ))}
                </View>
              );
            })
          )}
          {workouts && workouts.length > 6 && (
            <Pressable onPress={() => setShowAll((v) => !v)} accessibilityRole="button">
              <Text style={[styles.note, { color: colors.accentActive }]}>{showAll ? 'Show fewer' : `Show all ${workouts.length}`}</Text>
            </Pressable>
          )}
        </View>
      )}
      {rules.length > 0 && <RulesFold>{rules.join(' ')}</RulesFold>}
      {state && canAdd && (
        <AddMilesSheet visible={open} challengeId={challenge.id} state={state} editing={editing} onClose={() => setOpen(false)} onChanged={changed} />
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    personTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { flex: 1, fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    miles: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    of: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.1) },
    fill: { height: '100%', borderRadius: 4 },
    hand: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    entry: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    entryDay: { width: 92, fontSize: 13, color: withAlpha(colors.text, 0.65) },
    entryText: { flex: 1, fontSize: 14, color: colors.text },
    entryMiles: { fontFamily: font.headingSemibold },
    add: { marginTop: 4, alignItems: 'center', paddingVertical: 11, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.14), borderWidth: 1, borderColor: colors.green },
    addText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    wDay: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    wBtn: { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    wBtnOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12) },
    wBtnText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
  });
}
