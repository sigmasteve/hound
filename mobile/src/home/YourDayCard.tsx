import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { CheckIcon, ForkKnifeIcon, PersonSimpleTaiChiIcon, PlusIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { GoalProgress } from '../goals/goals';
import type { GoalStreak } from '../goals/goalStreakApi';
import { clockText, leftText, planLabel } from '../fasting/fasting';
import { hoursSince, type MyFasting } from '../fasting/fastingApi';
import { StreakPill, streakPillText } from '../fasting/StreakLadder';
import { fmtPts } from '../move/move';
import { HOLIDAY_CORNER, HolidayCorner } from '../holiday/HolidayDecor';
import { useHoliday } from '../holiday/HolidayContext';
import { useActiveRecording } from '../record/useActiveRecording';
import { liveClock, useLiveClock, useLiveSession, type LiveSession } from './liveSession';
import { LiveDot } from './LiveDot';
import { SectionLabel, sectionCard, sectionColor } from './sections';
import { useRouteHound } from '../record/RecordingCard';
import { movingMs } from '../record/recorder';
import { clock, metersToMiles } from '../record/track';
import { toUnit, unitLong, unitShort } from '../units/distance';

// Your day (Steve, Nov 2026: "I love the proposed Your day card"): the
// three things people come to Hound for, side by side at the top of
// Today. Steps (synced from Health or a watch), Fasting, and Move (your
// workouts and what you log or time in Hound). Fasting and Move show for
// the people who use them (the welcome wizard's checkboxes, or they
// already do); each ring opens its own screen. Workouts go with Move,
// which they earn (Steve, Nov 2026); without the Move ring they stay with
// steps ("Steps & workouts"). Water, when there's a water goal,
// is the row under the rings.
//
// Cleaner (Steve, Dec 2026, claude.ai/artifact/Xf6MzYHP8FsKjxAtWvuLWH): a
// ring only shows progress, with a tick once it's done (no "100%" or clock
// inside), and the number under it says it. Move keeps the day's total,
// steps + Move points (Steve, Dec 2026: people who focus on workouts more
// than steps should see a score for it), and just that: what workouts
// added is on the Move screen it opens (Steve: "streamlined").
//
// While a walk, run, hike or ride is recording (0322; Steve, Dec 2026:
// "the hound activity can show up inside the move circle on Today when I'm
// currently recording"), the Move ring has your hound in it with a red dot,
// the live clock and the miles under it, and opens the recording. It shows
// then even for people without the Move ring.

const DOING = { walk: 'Walking', run: 'Running', hike: 'Hiking', ride: 'Riding' } as const;

export interface DayPillars {
  fasting: boolean;
  move: boolean;
}

export type RingKind = 'steps' | 'fasting' | 'move';

export function YourDayCard({
  progress,
  streak,
  steps,
  workouts,
  fasting,
  now,
  movePts,
  pillars,
  needsSetup,
  water,
  breathless,
  onOpenSteps,
  onOpenFasting,
  onOpenStreak,
  onOpenMove,
  onOpenRecording,
  onRecordingSeen,
  onOpenStretch,
  onSetGoals,
  onHold,
}: {
  progress: GoalProgress[];
  streak: GoalStreak | null;
  steps: number | null;
  workouts: number;
  fasting: MyFasting | null;
  now: number;
  // What workouts and activities earned today, on top of steps; Move's big
  // number adds today's steps to it.
  movePts: number | null;
  pillars: DayPillars;
  needsSetup: boolean;
  water?: React.ReactNode;
  // Breathless minutes (0315), a bar above water's.
  breathless?: React.ReactNode;
  onOpenSteps: () => void;
  onOpenFasting: () => void;
  // Today's fasting streak pill (0415): the whole ladder.
  onOpenStreak?: () => void;
  onOpenMove: () => void;
  // A recording going on (0322): open it, and note it showed.
  onOpenRecording: () => void;
  onRecordingSeen?: () => void;
  // Just stretch going (Steve, Dec 2026: "When I'm stretching, something on
  // today should highlight it"): the Move ring shows it; a tap goes back.
  onOpenStretch?: () => void;
  onSetGoals: () => void;
  // Hold a ring for its shortcuts (0357).
  onHold?: (ring: RingKind) => void;
}) {
  const { colors, mode } = useTheme();
  // Today's section colours (sections.tsx): the card is your day's green, and
  // the Move ring is Move points' blue, as the Move board is.
  const dayC = sectionColor('day', mode);
  const moveC = sectionColor('move', mode);
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Today's goals, as the old Goals tile counted them: daily ones when there
  // are any, else the week's.
  const daily = progress.filter((p) => p.goal.period === 'day');
  const counted = daily.length > 0 ? daily : progress.filter((p) => p.goal.period === 'week');
  const done = counted.filter((p) => p.done).length;
  const stepGoal = progress.find((p) => p.goal.metric === 'steps' && p.goal.period === 'day');
  const stepPct = stepGoal ? Math.min(100, Math.round(stepGoal.pct)) : null;
  // Move's ring fills toward the day's step goal, as Move points (Steve, Dec
  // 2026: 10,000 is as easily two strength workouts as 10,000 steps). It
  // was the week's workout goal, which ticked with nothing saying why.
  const moveTarget = stepGoal?.goal.target ?? 10000;
  const moveTotal = movePts === null ? null : (steps ?? 0) + movePts;
  const movePct = moveTotal === null ? 0 : Math.min(100, Math.round((moveTotal / moveTarget) * 100));
  const moveDone = moveTotal !== null && moveTotal >= moveTarget;
  const workoutGoal = progress.find((p) => p.goal.metric === 'workouts' && p.goal.period === 'week' && !p.goal.activity);
  const workoutsText = workouts === 1 ? '1 workout' : `${workouts} workouts`;

  const o = fasting?.open ?? null;
  const h = o ? hoursSince(o.startedAt, now) : 0;
  const fastPct = o ? Math.min(100, (h / o.goalHours) * 100) : 0;
  const fastDone = !!o && h >= o.goalHours;
  // "🔥 5 · 2 to +100" under the ring, from a 2-day streak (0415).
  const pill = fasting && onOpenStreak ? streakPillText(fasting.numbers.streak, fasting.config) : null;

  const rec = useActiveRecording();
  const houndMark = useRouteHound(40, !!rec);
  const recording = !!rec;
  useEffect(() => {
    if (recording) onRecordingSeen?.();
    // Once when a recording first shows here, not every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);
  const recMi = rec ? toUnit(metersToMiles(rec.track.distanceM)).toFixed(2) : '';
  const recClock = rec ? clock(movingMs(rec)) : '';

  const steps0 = steps ?? 0;
  const live = useLiveSession();
  const stretch = !rec && live?.kind === 'stretch' && onOpenStretch ? live : null;
  const cols = 1 + (pillars.fasting ? 1 : 0) + (pillars.move || rec || stretch ? 1 : 0);
  const holiday = useHoliday();

  return (
    <View style={[styles.card, sectionCard('day', colors, mode)]}>
      <HolidayCorner />
      {/* Room for the corner piece, so it doesn't sit on the streak (Steve, Dec 2026). */}
      <View style={[styles.head, holiday && { paddingRight: HOLIDAY_CORNER - 2 }]}>
        <SectionLabel kind="day" text="Your day" />
        <Text style={styles.headRight}>
          {needsSetup ? '' : counted.length > 0 ? `${done} of ${counted.length} ${counted.length === 1 ? 'goal' : 'goals'}` : ''}
          {streak && streak.streak > 1 ? `  ·  🔥 ${streak.streak}` : ''}
        </Text>
      </View>
      <View style={styles.rings}>
        <Pillar
          label={pillars.move ? 'Steps' : 'Steps & workouts'}
          ring={<Ring pct={stepPct ?? 0} color={dayC} done={stepPct !== null && stepPct >= 100} colors={colors} />}
          big={steps === null ? '—' : steps0.toLocaleString()}
          sub={
            !pillars.move
              ? workoutsText
              : stepGoal
                ? stepGoal.done
                  ? 'Goal hit'
                  : `of ${stepGoal.goal.target.toLocaleString()}`
                : 'steps today'
          }
          onPress={onOpenSteps}
          onLongPress={onHold ? () => onHold('steps') : undefined}
          styles={styles}
          wide={cols === 1}
          a11y={pillars.move ? `Steps: ${steps0} steps. Open` : `Steps and workouts: ${steps0} steps, ${workouts} workouts. Open`}
        />
        {pillars.fasting && (
          <Pillar
            label="Fasting"
            ring={
              o ? (
                <Ring pct={fastPct} color={fastDone ? dayC : colors.amber} done={fastDone} colors={colors} />
              ) : (
                <Ring pct={0} color={colors.amber} icon={<ForkKnifeIcon size={18} color={colors.amber} weight="fill" />} colors={colors} />
              )
            }
            big={o ? (fastDone ? 'Goal hit' : leftText(o.goalHours - h)) : 'Start'}
            // "left of 18 h": "left · 18:6" read as part of the clock (Dec 2026);
            // between fasts "16:8 plan", not a bare "16:8" (Steve's staging review).
            sub={o ? (fastDone ? `${planLabel(o.goalHours)} fast` : `left of ${o.goalHours} h`) : fasting ? `${planLabel(fasting.planHours)} plan${fasting.numbers.streak > 0 && !pill ? ` · 🔥 ${fasting.numbers.streak}` : ''}` : 'Fasting'}
            onPress={onOpenFasting}
            onLongPress={onHold ? () => onHold('fasting') : undefined}
            styles={styles}
            a11y={o ? `Fasting, ${clockText(h)} of ${o.goalHours} hours. Open` : 'Fasting. Start a fast'}
          />
        )}
        {rec ? (
          <Pillar
            label={rec.pausedAt != null ? 'Paused' : DOING[rec.kind]}
            ring={
              <Ring
                pct={movePct}
                color={moveC}
                icon={houndMark ?? <View style={styles.recDotBig} />}
                badge={<LiveDot paused={rec.pausedAt != null} ring={colors.surface} />}
                colors={colors}
              />
            }
            big={recClock}
            sub={`${recMi} ${unitShort()} · Open`}
            onPress={onOpenRecording}
            onLongPress={onHold ? () => onHold('move') : undefined}
            styles={styles}
            a11y={`Your ${rec.kind} is ${rec.pausedAt != null ? 'paused' : 'recording'}: ${recClock}, ${recMi} ${unitLong()}. Open`}
          />
        ) : stretch && onOpenStretch ? (
          <StretchPillar s={stretch} color={moveC} pct={movePct} colors={colors} styles={styles} onPress={onOpenStretch} onHold={onHold ? () => onHold('move') : undefined} />
        ) : pillars.move ? (
          <Pillar
            label="Move"
            ring={
              moveTotal === null ? (
                <Ring pct={0} color={moveC} icon={<PlusIcon size={18} color={moveC} weight="bold" />} colors={colors} />
              ) : (
                <Ring pct={movePct} color={moveC} done={moveDone} colors={colors} />
              )
            }
            // The total, as the Move screen and a Move points challenge count
            // it, against the same target as Steps.
            big={moveTotal === null ? '—' : fmtPts(moveTotal)}
            sub={moveTotal === null ? 'Move points' : moveDone ? 'Goal hit' : `of ${moveTarget.toLocaleString()}`}
            onPress={onOpenMove}
            onLongPress={onHold ? () => onHold('move') : undefined}
            styles={styles}
            a11y={`Move: ${steps0 + (movePts ?? 0)} of ${moveTarget} Move points today${moveDone ? ', goal hit' : ''}, ${workoutsText}. Open`}
          />
        ) : null}
      </View>
      {/* The fasting streak pill, across the card under the rings: inside the
          Fasting column it was cut off ("25 · 5 to…", Steve, Dec 2026). */}
      {pill && onOpenStreak ? <StreakPill text={pill} onPress={onOpenStreak} /> : null}
      {needsSetup && (
        <Pressable onPress={onSetGoals} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.link}>Set your goals ›</Text>
        </Pressable>
      )}
      {breathless}
      {water}
    </View>
  );
}

// Just stretch on the Move ring: its own clock, ticking here so Today
// doesn't redraw every second.
function StretchPillar({
  s,
  color,
  pct,
  colors,
  styles,
  onPress,
  onHold,
}: {
  s: LiveSession;
  color: string;
  pct: number;
  colors: Palette;
  styles: ReturnType<typeof makeStyles>;
  onPress: () => void;
  onHold?: () => void;
}) {
  const sec = useLiveClock(s);
  return (
    <Pillar
      label={s.paused ? 'Paused' : s.doing}
      ring={<Ring pct={pct} color={color} icon={<PersonSimpleTaiChiIcon size={20} color={colors.amber} weight="fill" />} badge={<LiveDot paused={s.paused} ring={colors.surface} />} colors={colors} />}
      big={liveClock(sec)}
      sub={`${s.sub} · Open`}
      onPress={onPress}
      onLongPress={onHold}
      styles={styles}
      a11y={`Just stretch is ${s.paused ? 'paused' : 'going'}: ${liveClock(sec)}. Open`}
    />
  );
}

function Pillar({
  label,
  ring,
  big,
  sub,
  sub2,
  extra,
  onPress,
  onLongPress,
  styles,
  wide,
  a11y,
}: {
  label: string;
  ring: React.ReactNode;
  big: string;
  sub: string;
  // A third line (Move's workouts).
  sub2?: string;
  // Under the lines (the fasting streak pill).
  extra?: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  styles: ReturnType<typeof makeStyles>;
  wide?: boolean;
  a11y: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.pillar, wide && styles.pillarWide]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint={onLongPress ? 'Hold for shortcuts' : undefined}
    >
      {ring}
      <View style={wide ? { flex: 1 } : { alignItems: 'center' }}>
        <Text style={[styles.label, wide && { textAlign: 'left' }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.big, wide && { textAlign: 'left' }]} numberOfLines={1} adjustsFontSizeToFit>
          {big}
        </Text>
        <Text style={[styles.sub, wide && { textAlign: 'left' }]} numberOfLines={1}>
          {sub}
        </Text>
        {sub2 ? (
          <Text style={[styles.sub, wide && { textAlign: 'left' }]} numberOfLines={1} adjustsFontSizeToFit>
            {sub2}
          </Text>
        ) : null}
        {extra}
      </View>
    </Pressable>
  );
}

// Progress only: a tick once it's done, an icon for a start, else empty.
function Ring({
  pct,
  color,
  done,
  icon,
  badge,
  colors,
}: {
  pct: number;
  color: string;
  done?: boolean;
  icon?: React.ReactNode;
  // A mark on the ring's top right (the recording's red dot).
  badge?: React.ReactNode;
  colors: Palette;
}) {
  const S = 54;
  const R = 23;
  const C = 2 * Math.PI * R;
  return (
    <View style={{ width: S, height: S, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={S} height={S} style={StyleSheet.absoluteFill}>
        <Circle cx={S / 2} cy={S / 2} r={R} stroke={withAlpha(colors.text, 0.1)} strokeWidth={6} fill="none" />
        {pct > 0 && (
          <Circle
            cx={S / 2}
            cy={S / 2}
            r={R}
            stroke={color}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${(C * Math.min(100, pct)) / 100} ${C}`}
            transform={`rotate(-90 ${S / 2} ${S / 2})`}
          />
        )}
      </Svg>
      {icon ?? (done ? <CheckIcon size={20} color={color} weight="bold" /> : null)}
      {badge ? <View style={{ position: 'absolute', top: 1, right: 1 }}>{badge}</View> : null}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 20, backgroundColor: colors.surface, padding: 14, gap: 10, overflow: 'hidden' },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    title: { fontSize: 17, fontFamily: font.headingSemibold, color: colors.text },
    headRight: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    rings: { flexDirection: 'row', gap: 6 },
    pillar: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 2 },
    pillarWide: { flexDirection: 'row', gap: 14 },
    label: { fontSize: 11.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    big: { fontSize: 17, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
    sub: { fontSize: 11.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#d6453d', borderWidth: 2, borderColor: colors.surface },
    recDotBig: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#d6453d' },
    link: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
  });
}
