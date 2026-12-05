import React, { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { CheckIcon, ForkKnifeIcon, PlusIcon } from "phosphor-react-native";
import { Text } from "../components/Text";
import { useTheme } from "../theme/ThemeContext";
import { font, withAlpha, type Palette } from "../theme/tokens";
import type { GoalProgress } from "../goals/goals";
import type { GoalStreak } from "../goals/goalStreakApi";
import { clockText, leftText, planLabel } from "../fasting/fasting";
import { hoursSince, type MyFasting } from "../fasting/fastingApi";
import { fmtPts } from "../move/move";
import { HOLIDAY_CORNER, HolidayCorner } from "../holiday/HolidayDecor";
import { useHoliday } from "../holiday/HolidayContext";
import { useActiveRecording } from "../record/useActiveRecording";
import { useRouteHound } from "../record/RecordingCard";
import { movingMs } from "../record/recorder";
import { clock, metersToMiles } from "../record/track";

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

const DOING = {
  walk: "Walking",
  run: "Running",
  hike: "Hiking",
  ride: "Riding",
} as const;

export interface DayPillars {
  fasting: boolean;
  move: boolean;
}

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
  onOpenMove,
  onOpenRecording,
  onRecordingSeen,
  onSetGoals,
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
  onOpenMove: () => void;
  // A recording going on (0322): open it, and note it showed.
  onOpenRecording: () => void;
  onRecordingSeen?: () => void;
  onSetGoals: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Today's goals, as the old Goals tile counted them: daily ones when there
  // are any, else the week's.
  const daily = progress.filter((p) => p.goal.period === "day");
  const counted =
    daily.length > 0 ? daily : progress.filter((p) => p.goal.period === "week");
  const done = counted.filter((p) => p.done).length;
  const stepGoal = progress.find(
    (p) => p.goal.metric === "steps" && p.goal.period === "day",
  );
  const stepPct = stepGoal ? Math.min(100, Math.round(stepGoal.pct)) : null;
  // Move's ring fills toward the day's step goal, as Move points (Steve, Dec
  // 2026: 10,000 is as easily two strength workouts as 10,000 steps). It
  // was the week's workout goal, which ticked with nothing saying why.
  const moveTarget = stepGoal?.goal.target ?? 10000;
  const moveTotal = movePts === null ? null : (steps ?? 0) + movePts;
  const movePct =
    moveTotal === null
      ? 0
      : Math.min(100, Math.round((moveTotal / moveTarget) * 100));
  const moveDone = moveTotal !== null && moveTotal >= moveTarget;
  const workoutGoal = progress.find(
    (p) =>
      p.goal.metric === "workouts" &&
      p.goal.period === "week" &&
      !p.goal.activity,
  );
  const workoutsText = workouts === 1 ? "1 workout" : `${workouts} workouts`;

  const o = fasting?.open ?? null;
  const h = o ? hoursSince(o.startedAt, now) : 0;
  const fastPct = o ? Math.min(100, (h / o.goalHours) * 100) : 0;
  const fastDone = !!o && h >= o.goalHours;

  const rec = useActiveRecording();
  const houndMark = useRouteHound(40, !!rec);
  const recording = !!rec;
  useEffect(() => {
    if (recording) onRecordingSeen?.();
    // Once when a recording first shows here, not every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);
  const showMove = pillars.move || !!rec;

  const steps0 = steps ?? 0;
  const cols = 1 + (pillars.fasting ? 1 : 0) + (showMove ? 1 : 0);
  const blue = "#4f9fe0";
  const holiday = useHoliday();

  return (
    <View style={styles.card}>
      <HolidayCorner />
      {/* Room for the corner piece, so it doesn't sit on the streak (Steve, Dec 2026). */}
      <View
        style={[styles.head, holiday && { paddingRight: HOLIDAY_CORNER - 2 }]}
      >
        <Text style={styles.title}>Your day</Text>
        <Text style={styles.headRight}>
          {needsSetup
            ? ""
            : counted.length > 0
              ? `${done} of ${counted.length} ${counted.length === 1 ? "goal" : "goals"}`
              : ""}
          {streak && streak.streak > 1 ? `  ·  🔥 ${streak.streak}` : ""}
        </Text>
      </View>
      <View style={styles.rings}>
        <Pillar
          label={pillars.move ? "Steps" : "Steps & workouts"}
          ring={
            <Ring
              pct={stepPct ?? 0}
              color={stepPct !== null && stepPct >= 100 ? colors.green : blue}
              done={stepPct !== null && stepPct >= 100}
              colors={colors}
            />
          }
          big={steps === null ? "—" : steps0.toLocaleString()}
          sub={
            !pillars.move
              ? workoutsText
              : stepGoal
                ? stepGoal.done
                  ? "Goal hit"
                  : `of ${stepGoal.goal.target.toLocaleString()}`
                : "steps today"
          }
          onPress={onOpenSteps}
          styles={styles}
          wide={cols === 1}
          a11y={
            pillars.move
              ? `Steps: ${steps0} steps. Open`
              : `Steps and workouts: ${steps0} steps, ${workouts} workouts. Open`
          }
        />
        {pillars.fasting && (
          <Pillar
            label="Fasting"
            ring={
              o ? (
                <Ring
                  pct={fastPct}
                  color={fastDone ? colors.green : colors.amber}
                  done={fastDone}
                  colors={colors}
                />
              ) : (
                <Ring
                  pct={0}
                  color={colors.amber}
                  icon={
                    <ForkKnifeIcon
                      size={18}
                      color={colors.amber}
                      weight="fill"
                    />
                  }
                  colors={colors}
                />
              )
            }
            big={
              o ? (fastDone ? "Goal hit" : leftText(o.goalHours - h)) : "Start"
            }
            sub={
              o
                ? fastDone
                  ? `${planLabel(o.goalHours)} fast`
                  : `left · ${planLabel(o.goalHours)}`
                : fasting
                  ? `${planLabel(fasting.planHours)}${fasting.numbers.streak > 0 ? ` · 🔥 ${fasting.numbers.streak}` : ""}`
                  : "Fasting"
            }
            onPress={onOpenFasting}
            styles={styles}
            a11y={
              o
                ? `Fasting, ${clockText(h)} of ${o.goalHours} hours. Open`
                : "Fasting. Start a fast"
            }
          />
        )}
        {rec ? (
          <Pillar
            label={rec.pausedAt != null ? "Paused" : DOING[rec.kind]}
            ring={
              <Ring
                pct={movePct}
                color={colors.green}
                icon={houndMark ?? <View style={styles.recDotBig} />}
                badge={
                  <View
                    style={[
                      styles.recDot,
                      rec.pausedAt != null && { backgroundColor: colors.amber },
                    ]}
                  />
                }
                colors={colors}
              />
            }
            big={clock(movingMs(rec))}
            sub={`${metersToMiles(rec.track.distanceM).toFixed(2)} mi · Open`}
            onPress={onOpenRecording}
            styles={styles}
            a11y={`Your ${rec.kind} is ${rec.pausedAt != null ? "paused" : "recording"}: ${clock(movingMs(rec))}, ${metersToMiles(rec.track.distanceM).toFixed(2)} miles. Open`}
          />
        ) : pillars.move ? (
          <Pillar
            label="Move"
            ring={
              moveTotal === null ? (
                <Ring
                  pct={0}
                  color={colors.green}
                  icon={
                    <PlusIcon size={18} color={colors.green} weight="bold" />
                  }
                  colors={colors}
                />
              ) : (
                <Ring
                  pct={movePct}
                  color={colors.green}
                  done={moveDone}
                  colors={colors}
                />
              )
            }
            // The total, as the Move screen and a Move points challenge count
            // it, against the same target as Steps.
            big={moveTotal === null ? "—" : fmtPts(moveTotal)}
            sub={
              moveTotal === null
                ? "Move points"
                : moveDone
                  ? "Goal hit"
                  : `of ${moveTarget.toLocaleString()}`
            }
            onPress={onOpenMove}
            styles={styles}
            a11y={`Move: ${steps0 + (movePts ?? 0)} of ${moveTarget} Move points today${moveDone ? ", goal hit" : ""}, ${workoutsText}. Open`}
          />
        ) : null}
      </View>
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

function Pillar({
  label,
  ring,
  big,
  sub,
  sub2,
  onPress,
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
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  wide?: boolean;
  a11y: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.pillar, wide && styles.pillarWide]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      {ring}
      <View style={wide ? { flex: 1 } : { alignItems: "center" }}>
        <Text
          style={[styles.label, wide && { textAlign: "left" }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <Text
          style={[styles.big, wide && { textAlign: "left" }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {big}
        </Text>
        <Text
          style={[styles.sub, wide && { textAlign: "left" }]}
          numberOfLines={1}
        >
          {sub}
        </Text>
        {sub2 ? (
          <Text
            style={[styles.sub, wide && { textAlign: "left" }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {sub2}
          </Text>
        ) : null}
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
    <View
      style={{
        width: S,
        height: S,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={S} height={S} style={StyleSheet.absoluteFill}>
        <Circle
          cx={S / 2}
          cy={S / 2}
          r={R}
          stroke={withAlpha(colors.text, 0.1)}
          strokeWidth={6}
          fill="none"
        />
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
      {icon ??
        (done ? (
          <CheckIcon size={20} color={colors.green} weight="bold" />
        ) : null)}
      {badge ? (
        <View style={{ position: "absolute", top: 1, right: 1 }}>{badge}</View>
      ) : null}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: {
      borderRadius: 20,
      backgroundColor: colors.surface,
      padding: 14,
      gap: 10,
      overflow: "hidden",
    },
    head: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
    },
    title: {
      fontSize: 17,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    headRight: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    rings: { flexDirection: "row", gap: 6 },
    pillar: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 2 },
    pillarWide: { flexDirection: "row", gap: 14 },
    label: {
      fontSize: 11.5,
      color: withAlpha(colors.text, 0.6),
      textAlign: "center",
    },
    big: {
      fontSize: 17,
      fontFamily: font.headingSemibold,
      color: colors.text,
      textAlign: "center",
    },
    sub: {
      fontSize: 11.5,
      color: withAlpha(colors.text, 0.6),
      textAlign: "center",
    },
    recDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: "#d6453d",
      borderWidth: 2,
      borderColor: colors.surface,
    },
    recDotBig: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: "#d6453d",
    },
    link: {
      fontSize: 13.5,
      fontFamily: font.headingSemibold,
      color: colors.accentActive,
    },
  });
}
