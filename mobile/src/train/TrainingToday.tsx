import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CheckIcon, FlagCheckeredIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { onAppSynced } from '../challenges/appSync';
import { distanceUnit } from '../units/distance';
import { SectionHead, sectionCard, sectionColor } from '../home/sections';
import { distText, finishClock, paceClock } from './plan';
import { checkinWaiting, useCheckin } from './PlanCheck';
import { cachedRaceState, getRaceState, noteRacePlan, onRaceState, setCoachWorkout, type RaceState } from './trainApi';
import { raceTitle, shortDay, todayTraining } from './trainView';
import { DoneWays } from './DoneWays';

// Today's card while you're training for a race (0404; Rt3 of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY), under Your day: the day's
// workout and its target, Start with Hound (Record, coached) or I'll use my
// watch (the run ticks it when it syncs), or the rest day and what's next.
// Only for someone with a plan; the race's finish shows here for 14 days.
// Someone who ticked Train for a race in the welcome wizard (Steve, Dec 2026:
// "it can be a small card added to Today, until they set one up") gets a
// small card instead until they make a plan or close it (kept on the phone).

const ASK_CLOSED = 'hound.train.ask.closed';

export function TrainingToday({
  onOpen,
  onRecord,
  wantsRace = false,
  onSetup,
  open = true,
  onToggle,
  inYard = false,
}: {
  onOpen: () => void;
  onRecord: () => void;
  wantsRace?: boolean;
  onSetup?: () => void;
  // Opens and closes like Today's other sections (closed by default; Steve,
  // Dec 2026: "If there's a workout for today or something missing, highlight
  // it with a flag, red #1, or something indicating to open it up").
  open?: boolean;
  onToggle?: () => void;
  // Under the yard, a running plan is the shoes on the driveway (Steve, Dec
  // 2026), so only the ask to pick a race (and a finished plan) shows here.
  inYard?: boolean;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [s, setS] = useState<RaceState | null>(cachedRaceState());
  const [askClosed, setAskClosed] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(ASK_CLOSED)
      .then((v) => setAskClosed(v === '1'))
      .catch(() => setAskClosed(false));
  }, []);

  useEffect(() => {
    const load = () => getRaceState().catch(() => {});
    load();
    const off1 = onRaceState(setS);
    const off2 = onAppSynced(load);
    return () => {
      off1();
      off2();
    };
  }, []);

  // This week's Monday check-in (0410): one more on the red count until
  // it's answered, and a line in the card that opens the plan.
  const checkin = useCheckin(s);
  const t = todayTraining(s);
  if (s?.enabled && !s.plan && wantsRace && askClosed === false && onSetup) {
    const c0 = sectionColor('day', mode);
    return (
      <Pressable onPress={onSetup} style={[styles.card, styles.ask, sectionCard('day', colors, mode)]} accessibilityRole="button" accessibilityLabel="Train for a race: pick your race">
        <FlagCheckeredIcon size={22} color={c0} weight="bold" />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Train for a race</Text>
          <Text style={styles.small}>Pick your race: Hound builds the weeks from where you are.</Text>
        </View>
        <Text style={[styles.go, { color: c0 }]}>Pick ›</Text>
        <Pressable
          onPress={() => {
            setAskClosed(true);
            AsyncStorage.setItem(ASK_CLOSED, '1').catch(() => {});
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Not now"
        >
          <XIcon size={16} color={withAlpha(colors.text, 0.5)} />
        </Pressable>
      </Pressable>
    );
  }
  if (!s?.plan || !t) return null;
  if (inYard && s.plan.status !== 'done') return null;
  const p = s.plan;
  const c = sectionColor('day', mode);
  const done = p.status === 'done';
  const w = t.today;
  const run = w && w.kind !== 'strength';
  // Closed, one line and a red count: today's workout not done yet, and any
  // run missed this week.
  const missed = (s.workouts ?? []).filter((x) => x.week === t.week && x.missed && !x.done).length;
  const checkinOn = checkinWaiting(checkin) && !done && p.status === 'active';
  const waiting = !done && p.status === 'active' ? (w && !w.done ? 1 : 0) + missed + (checkinOn ? 1 : 0) : 0;
  const summary = done
    ? 'Finished!'
    : p.status === 'paused'
      ? 'Paused'
      : w && w.done
        ? `✓ ${w.title}`
        : w
          ? w.kind === 'race' ? 'Race day!' : `Today: ${w.title}`
          : missed
            ? `${missed} missed this week`
            : t.next ? `Rest day · next ${shortDay(t.next.day, s.today!)}` : 'Rest day';

  if (onToggle && !open) {
    return (
      <View style={[styles.card, sectionCard('day', colors, mode)]}>
        <SectionHead kind="day" text="Training" open={false} onToggle={onToggle} summary={summary} badge={waiting} />
      </View>
    );
  }

  return (
    <View style={[styles.card, sectionCard('day', colors, mode)]}>
    {onToggle ? <SectionHead kind="day" text="Training" open onToggle={onToggle} /> : null}
    <Pressable onPress={onOpen} style={{ gap: 8 }} accessibilityRole="button" accessibilityLabel={`Training for ${raceTitle(p)}`}>
      <View style={styles.row}>
        <FlagCheckeredIcon size={16} color={c} weight="bold" />
        <Text style={[styles.kicker, { color: c }]}>{done ? 'FINISHED' : p.status === 'paused' ? (onToggle ? 'PAUSED' : 'TRAINING · PAUSED') : onToggle ? `WEEK ${t.week}` : `TRAINING · WEEK ${t.week}`}</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.small} numberOfLines={1}>
          {raceTitle(p)}
          {!done && t.daysToRace != null && t.daysToRace > 0 ? ` · ${t.daysToRace} day${t.daysToRace === 1 ? '' : 's'}` : ''}
        </Text>
      </View>
      {done ? (
        <Text style={styles.title}>
          {p.finish_s ? `You ran it in ${finishClock(p.finish_s)}` : 'You ran it!'} · +{s.finish_bones} Bones and the Finisher medal
        </Text>
      ) : w && w.done ? (
        <View style={styles.row}>
          <CheckIcon size={18} color={colors.green} weight="bold" />
          <Text style={[styles.title, { flex: 1 }]}>
            {w.title}: done{w.done_mi ? `, ${distText(w.done_mi, unit)}` : ''}{w.runs.length > 1 ? ` in ${w.runs.length} runs` : ''}
          </Text>
        </View>
      ) : w && p.status === 'active' ? (
        <>
          <Text style={styles.title}>{w.kind === 'race' ? `Race day! ${raceTitle(p)}` : w.title}</Text>
          {run ? (
            <Text style={styles.small}>
              {w.target.hr_max ? `Heart rate under ${w.target.hr_max}` : ''}
              {w.target.hr_max && w.target.pace_s ? ' or about ' : w.target.pace_s ? 'About ' : ''}
              {w.target.pace_s ? `${paceClock(w.target.pace_s, unit)} /${unit}` : ''}
              {w.kind === 'easy' || w.kind === 'long' ? '. Conversation pace.' : '.'}
            </Text>
          ) : (
            <Text style={styles.small}>A strength routine from Move, or your own at the gym.</Text>
          )}
          <DoneWays w={w} today={s.today!} onRecord={onRecord} />
        </>
      ) : (
        <Text style={styles.title}>
          {p.status === 'paused' ? 'Paused: back whenever you are' : 'Rest day'}
          {t.next && p.status === 'active' ? ` · next: ${t.next.title}, ${shortDay(t.next.day, s.today!)}` : ''}
        </Text>
      )}
      {checkinOn && checkin ? (
        <View style={[styles.checkin, { borderColor: withAlpha(checkin.tone === 'light' ? colors.amber : colors.green, 0.6) }]}>
          <Text style={{ fontSize: 16 }}>🐕</Text>
          <Text style={[styles.small, { flex: 1, color: colors.text }]} numberOfLines={2}>
            <Text style={{ fontFamily: font.headingSemibold }}>Monday check-in: </Text>
            {checkin.result.title}
          </Text>
          <Text style={[styles.go, { color: c, fontSize: 14 }]}>›</Text>
        </View>
      ) : null}
      {!done && t.weekMi > 0 && (
        <View style={styles.row}>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: c, width: `${Math.min(100, (t.weekDoneMi / t.weekMi) * 100)}%` }]} />
          </View>
          <Text style={styles.small}>
            {distText(t.weekDoneMi, unit).replace(` ${unit}`, '')} of {distText(t.weekMi, unit)} this week
          </Text>
        </View>
      )}
    </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 20, padding: 14, gap: 8 },
    ask: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    go: { fontFamily: font.headingSemibold, fontSize: 15 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    two: { flexDirection: 'row', gap: 8 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8 },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65), flexShrink: 1 },
    title: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.12) },
    fill: { height: 6, borderRadius: 3 },
    checkin: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 8 },
    primary: { minHeight: 44, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    secondary: { minHeight: 44, borderRadius: 14, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
