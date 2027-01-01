import React, { type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components/Text';
import { color as C, font, withAlpha } from '../theme/tokens';
import { HoundMark } from '../brand/HoundMark';
import { formatAmount, goalTitle } from '../goals/goals';
import { stepsChangePct } from '../home/weeklyRecap';
import { ordinal } from '../challenges/shareResult';
import { CARD_HEIGHT, CARD_WIDTH } from './shareImage';
import { STORE_NAME, goalsHeadline, podiumSteps, weekRange, type MoveShareWorkout, type ShareContent, type ShareStat } from './ShareCard';

// The Stats picture (Steve, Jan 2027: "a default one to be with the details of
// the activity, without a picture of the Yard or Hound"; S1-S5 in project files
// share-stats/stats-first-mock.png). Every share sheet opens on it: the numbers
// big, like Apple's and Peloton's cards, no hound or yard, and no QR code or
// link (Steve: "I don't want everyone to think I'm selling to them"), only the
// paw H and "Hound: Fitness with Friends" (Steve: it "highlights the social
// aspect"). The hound and yard pictures stay one tap away in the sheet.

export type StatsDot = { label: string; state: 'on' | 'off' | 'freeze' | 'today' };

export interface StatsSpec {
  eyebrow: string;
  title: string;
  sub?: string | null;
  big?: { v: string; u?: string; color?: string } | null;
  dots?: StatsDot[];
  // A grid of up to four numbers, two a row.
  grid: ShareStat[];
  // The year's months as bars.
  bars?: number[];
  dotColor?: string;
  // Three across in place of two a row (the Move card's strength and health numbers).
  gridCols?: 2 | 3;
  // A day's split as one bar with its key (the Move card: steps, strength, other).
  split?: { label: string; v: string; color: string; share: number }[];
  // A short list (the Move card's workouts), biggest first, and a line after it.
  rows?: { name: string; sub: string; v: string; color?: string }[];
  more?: string | null;
}

const MEDALS = [C.gold, C.silver, C.bronze];
const FAST_ORANGE = '#f08a3c';

function clock(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m === 60 ? `${h + 1}:00` : `${h}:${String(m).padStart(2, '0')}`;
}

function hoursText(hours: number): string {
  return hours >= 10 ? `${Math.round(hours)} h` : `${Math.round(hours * 10) / 10} h`;
}

// What the Stats picture shows for a card, or null for a card whose picture is
// the point (a badge, an invite's code, a rivalry's bars, a route).
export function statsOf(c: ShareContent): StatsSpec | null {
  switch (c.kind) {
    case 'year': {
      const [first, ...rest] = c.stats;
      return {
        eyebrow: `MY ${c.year}`,
        title: c.title,
        sub: c.through ?? c.since,
        big: first ? { v: first.v, u: first.l } : null,
        grid: rest.slice(0, 4),
        bars: c.months,
      };
    }
    case 'fasting': {
      const f = c.fast;
      const grid: ShareStat[] = [];
      if (f?.longest) grid.push({ v: hoursText(f.longest), l: f.newLongest ? 'New longest!' : 'Longest' });
      if (f && c.streak >= 2) grid.push({ v: clock(f.hours), l: 'This fast' });
      if (c.bones > 0) grid.push({ v: `+${c.bones.toLocaleString()}`, l: 'Bones', color: C.gold });
      if (c.mult > 100) grid.push({ v: `×${c.mult / 100}`, l: 'on every fast now', color: C.green });
      const streakBig = { v: String(c.streak), u: c.streak === 1 ? 'day of fasting' : 'days in a row', color: undefined };
      return {
        eyebrow: 'FASTING',
        title: f ? `${clock(f.hours)} fast` : 'Fasting streak',
        sub: f ? (f.onPlan ? `${f.plan} plan done` : `Goal ${f.goalHours} h`) : null,
        big: f && c.streak < 2 ? { v: clock(f.hours), u: 'hours fasted' } : streakBig,
        grid: grid.slice(0, 4),
      };
    }
    case 'moment': {
      const [first, ...rest] = c.stats ?? [];
      return {
        eyebrow: c.eyebrow,
        title: `${c.emoji ? `${c.emoji} ` : ''}${c.title}`,
        sub: c.sub,
        big: first ? { v: first.v, u: first.l, color: first.color } : null,
        grid: rest.slice(0, 4),
      };
    }
    case 'streak': {
      const grid: ShareStat[] = [
        { v: String(Math.max(c.best, c.streak)), l: c.streak >= c.best ? 'Best ever (now)' : 'Best ever' },
        { v: String(c.nextStop), l: 'Next stop' },
      ];
      const frozen = c.week.filter((d) => d.state === 'freeze').length;
      if (frozen > 0) grid.push({ v: String(frozen), l: frozen === 1 ? 'Freeze used this week' : 'Freezes used this week' });
      return {
        eyebrow: 'HOUND STREAK',
        title: 'My Hound streak',
        sub: c.since ? `Since ${c.since}` : null,
        big: { v: String(c.streak), u: c.streak === 1 ? 'day' : 'days in a row' },
        dots: c.week.map((d) => ({ label: d.label, state: d.state })),
        dotColor: FAST_ORANGE,
        grid,
      };
    }
    case 'week': {
      const r = c.recap;
      const change = stepsChangePct(r);
      const grid: ShareStat[] = [];
      if (change !== null && change !== 0) grid.push({ v: `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}%`, l: 'vs the week before', color: change > 0 ? C.green : C.amber });
      grid.push({ v: String(r.challengesFinished), l: r.challengesFinished === 1 ? 'Challenge finished' : 'Challenges finished' });
      grid.push({ v: `+${r.scoreGained.toLocaleString()}`, l: 'Hound Score' });
      return {
        eyebrow: 'MY WEEK',
        title: weekRange(r.weekKey),
        big: r.stepsLastWeek !== null ? { v: r.stepsLastWeek.toLocaleString(), u: 'steps' } : null,
        grid,
      };
    }
    case 'goals':
      return {
        eyebrow: 'TODAY',
        title: goalsHeadline(c.progress),
        grid: c.progress.slice(0, 4).map((p) => ({
          v: p.done ? `✓ ${formatAmount(p.goal.metric, p.value)}` : formatAmount(p.goal.metric, p.value),
          l: p.done ? goalTitle(p.goal) : `${goalTitle(p.goal)} · of ${formatAmount(p.goal.metric, p.goal.target)}`,
          color: p.done ? C.green : undefined,
        })),
      };
    case 'challenge': {
      const o = c.outcome;
      const placed =
        o.type === 'ranked' ? { rank: o.rank, of: o.of } : o.type === 'golf' && o.place && o.of && o.of >= 3 ? { rank: o.place, of: o.of } : null;
      const podium = podiumSteps(c.podium);
      const mine = podium?.find((x) => x?.me);
      return {
        eyebrow: 'CHALLENGE',
        title: c.name,
        sub: c.line,
        big: placed
          ? { v: ordinal(placed.rank), u: `of ${placed.of.toLocaleString()}`, color: placed.rank <= 3 ? MEDALS[placed.rank - 1] : undefined }
          : null,
        grid: mine?.score ? [{ v: mine.score, l: 'Score' }] : [],
      };
    }
    case 'move': {
      const n = c.workouts.length;
      const min = c.workouts.reduce((a, w) => a + w.minutes, 0);
      const one = n === 1 ? c.workouts[0] : null;
      const shown = n >= 2 ? c.workouts.slice(0, 3) : [];
      const rest = c.workouts.slice(3);
      const restMin = rest.reduce((a, w) => a + w.minutes, 0);
      const grid: ShareStat[] = [];
      if (c.strength && c.strength.done > 0) grid.push({ v: `${c.strength.done} of ${c.strength.target}`, l: 'Strength this week' });
      if (c.resting != null) grid.push({ v: `${c.resting} bpm`, l: 'Resting heart rate' });
      if (c.breathless != null) grid.push({ v: `${c.breathless} min`, l: 'Breathless minutes', color: BREATHLESS });
      const sum = c.parts.reduce((a, p) => a + p.pts, 0);
      return {
        eyebrow: 'MOVE · TODAY',
        title: c.day,
        sub: one ? [one.name, `${one.minutes} min`, one.app].filter(Boolean).join(' · ') : n >= 2 ? `${n} workouts · ${min} min` : null,
        big: { v: c.total.toLocaleString(), u: 'Move points' },
        split: sum > 0 ? c.parts.filter((p) => p.pts > 0).map((p) => ({ label: p.label, v: p.pts.toLocaleString(), color: p.color, share: p.pts / sum })) : undefined,
        rows: shown.map((w) => ({ name: w.name, sub: `${w.minutes} min`, v: workoutPts(w), color: w.steps ? STEPS_BLUE : w.strength ? C.accent : C.amber })),
        more:
          rest.length > 0
            ? `+${rest.length} more · ${rest.length <= 2 ? `${rest.map((w) => w.name).join(', ')} · ` : ''}${restMin} min`
            : null,
        grid,
        gridCols: grid.length === 3 ? 3 : 2,
      };
    }
    default:
      return null;
  }
}

const STEPS_BLUE = '#4f9fe0';
const BREATHLESS = '#ff8a8a';
const workoutPts = (w: MoveShareWorkout) => (w.steps ? 'steps' : w.pts.toLocaleString());

export function StatsCard({ content, cardRef }: { content: ShareContent; cardRef?: Ref<View> }) {
  const s = statsOf(content);
  if (!s) return null;
  // A long number puts its unit underneath, so the number keeps the whole width.
  const stacked = !!s.big && s.big.v.length >= 6;
  const listed = !!s.rows?.length;
  // A list under it takes some of the number's room.
  const bigSize = s.big ? Math.min(listed ? 64 : 96, s.big.v.length <= 4 ? 96 : s.big.v.length <= 7 ? 76 : 58) : 0;
  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      <Svg style={StyleSheet.absoluteFill} width={CARD_WIDTH} height={CARD_HEIGHT}>
        <Defs>
          <RadialGradient id="statsGlow" cx="25%" cy="8%" rx="90%" ry="55%">
            <Stop offset="0" stopColor={C.accent} stopOpacity={0.34} />
            <Stop offset="1" stopColor={C.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={C.bg} />
        <Rect width="100%" height="100%" fill="url(#statsGlow)" />
      </Svg>

      <View style={{ gap: 4 }}>
        <Text style={styles.eyebrow} numberOfLines={1}>
          {s.eyebrow}
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {s.title}
        </Text>
        {s.sub ? (
          <Text style={styles.sub} numberOfLines={3}>
            {s.sub}
          </Text>
        ) : null}
      </View>

      <View style={[styles.middle, listed && { gap: 16 }]}>
        {s.big ? (
          <View style={stacked ? styles.bigCol : styles.bigRow}>
            <Text
              style={[styles.big, { fontSize: bigSize, lineHeight: Math.round(bigSize * 1.05) }, s.big.color ? { color: s.big.color } : null]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {s.big.v}
            </Text>
            {s.big.u ? (
              <Text style={[styles.bigU, stacked ? styles.bigUnder : null]} numberOfLines={2}>
                {s.big.u}
              </Text>
            ) : null}
          </View>
        ) : null}

        {s.dots && s.dots.length > 0 ? (
          <View style={styles.dots}>
            {s.dots.map((d, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  d.state === 'on' && { backgroundColor: s.dotColor ?? C.accent },
                  d.state === 'freeze' && { backgroundColor: '#7fb6ff' },
                  d.state === 'today' && { borderWidth: 2, borderColor: s.dotColor ?? C.accent },
                ]}
              >
                <Text style={[styles.dotText, (d.state === 'on' || d.state === 'freeze') && { color: C.bg, fontFamily: font.headingSemibold }]}>
                  {d.state === 'freeze' ? '❄' : d.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {s.split && s.split.length > 0 ? (
          <View style={{ gap: 9 }}>
            <View style={styles.splitBar}>
              {s.split.map((p) => (
                <View key={p.label} style={{ flex: p.share, backgroundColor: p.color }} />
              ))}
            </View>
            <View style={styles.splitKey}>
              {s.split.map((p) => (
                <View key={p.label} style={styles.splitItem}>
                  <View style={[styles.splitDot, { backgroundColor: p.color }]} />
                  <Text style={styles.splitL}>
                    {p.label} <Text style={styles.splitV}>{p.v}</Text>
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {s.rows && s.rows.length > 0 ? (
          <View style={styles.rows}>
            {s.rows.map((r, i) => (
              <View key={`${r.name}-${i}`} style={styles.rowLine}>
                <View style={[styles.rowDot, { backgroundColor: r.color ?? C.accent }]} />
                <Text style={styles.rowName} numberOfLines={1}>
                  {r.name}
                </Text>
                <Text style={styles.rowSub}>{r.sub}</Text>
                <Text style={styles.rowV}>{r.v}</Text>
              </View>
            ))}
            {s.more ? (
              <Text style={styles.rowMore} numberOfLines={1}>
                {s.more}
              </Text>
            ) : null}
          </View>
        ) : null}

        {s.grid.length > 0 ? (
          <View style={styles.grid}>
            {s.grid.map((x) => (
              <View key={x.l} style={[styles.cell, s.gridCols === 3 && styles.cell3]}>
                <Text style={[styles.cellL, s.gridCols === 3 && styles.cellL3]} numberOfLines={s.gridCols === 3 ? 2 : 1}>
                  {x.l}
                </Text>
                <Text style={[styles.cellV, s.gridCols === 3 && styles.cellV3, x.color ? { color: x.color } : null]} numberOfLines={1} adjustsFontSizeToFit>
                  {x.v}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {s.bars && s.bars.some((m) => m > 0) ? <Bars months={s.bars} /> : null}
      </View>

      <View style={styles.brand}>
        <HoundMark size={24} color="#b3a9f3" />
        <Text style={styles.brandText}>{STORE_NAME}</Text>
      </View>
    </View>
  );
}

function Bars({ months }: { months: number[] }) {
  const max = Math.max(1, ...months);
  const top = months.indexOf(Math.max(...months));
  return (
    <View style={styles.bars} accessibilityElementsHidden>
      {months.map((m, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: `${Math.max(6, (m / max) * 100)}%`,
            borderRadius: 3,
            backgroundColor: m <= 0 ? withAlpha(C.text, 0.1) : i === top ? C.gold : C.accent300,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    paddingHorizontal: 30,
    paddingTop: 34,
    paddingBottom: 28,
    backgroundColor: C.bg,
    overflow: 'hidden',
  },
  eyebrow: { fontFamily: font.headingSemibold, fontSize: 12.5, letterSpacing: 2, color: '#b3a9f3' },
  title: { fontFamily: font.headingSemibold, fontSize: 28, lineHeight: 33, color: C.text },
  sub: { fontSize: 14, lineHeight: 19, color: withAlpha(C.text, 0.62) },
  middle: { flex: 1, justifyContent: 'center', gap: 22 },
  bigRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bigCol: { alignItems: 'flex-start' },
  // Clear of the number's comma (Jan 2027: "14,793" touched its unit).
  bigUnder: { marginBottom: 0, marginTop: 6 },
  big: { fontFamily: font.headingSemibold, color: C.text, letterSpacing: -2, flexShrink: 1 },
  bigU: { fontFamily: font.headingSemibold, fontSize: 22, lineHeight: 26, color: '#b3a9f3', marginBottom: 10, flexShrink: 1 },
  dots: { flexDirection: 'row', gap: 8 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(C.text, 0.1),
  },
  dotText: { fontSize: 12, color: withAlpha(C.text, 0.6) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell: { width: '50%', paddingRight: 10, gap: 2 },
  cellL: { fontSize: 13, color: withAlpha(C.text, 0.6) },
  cellV: { fontFamily: font.headingSemibold, fontSize: 30, lineHeight: 36, color: C.text, letterSpacing: -0.5 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 52 },
  cell3: { width: '33.33%', paddingRight: 6 },
  cellL3: { fontSize: 12, lineHeight: 15, minHeight: 30 },
  cellV3: { fontSize: 24, lineHeight: 30 },
  splitBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 3 },
  splitKey: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  splitItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  splitDot: { width: 8, height: 8, borderRadius: 4 },
  splitL: { fontSize: 13, color: withAlpha(C.text, 0.75) },
  splitV: { fontFamily: font.headingSemibold, fontSize: 13, color: C.text },
  rows: { gap: 7, paddingTop: 12, borderTopWidth: 1, borderTopColor: withAlpha(C.text, 0.14) },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDot: { width: 10, height: 10, borderRadius: 3 },
  rowName: { flex: 1, fontFamily: font.headingSemibold, fontSize: 15, color: C.text },
  rowSub: { width: 56, textAlign: 'right', fontSize: 14, color: withAlpha(C.text, 0.62) },
  rowV: { width: 58, textAlign: 'right', fontFamily: font.headingSemibold, fontSize: 15, color: C.text },
  rowMore: { paddingLeft: 18, fontSize: 13, color: withAlpha(C.text, 0.62) },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandText: { fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(C.text, 0.85) },
});
