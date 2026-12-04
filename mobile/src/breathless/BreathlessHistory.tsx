import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, type GestureResponderEvent, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { HealthProvider } from '../health/types';
import { BREATHLESS_ORANGE } from '../home/BreathlessRow';
import { clockOf, fromHhmm, type BreathlessMax, type Stretch } from './breathless';
import { useBreathlessHistory } from './useBreathlessHistory';

// The Breathless screen's history (0316; Steve, Dec 2026: "see history or
// at least click on the bar graphs to see the total, along with adding a
// trend line"): 7, 30 or 90 days of bars against the goal, the 7-day
// average drawn over them, and the day you tap or drag to read out under
// the chart with when its minutes came.

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];
const H = 150;
const LABELS = 16;

interface Day {
  key: string;
  date: Date;
  minutes: number | null; // null: no heart rate that day
  stretches: Stretch[];
  avg: number | null; // the 7-day average to this day
}

export function BreathlessHistory({
  health,
  goal,
  max,
  today,
}: {
  health: HealthProvider;
  goal: number;
  max: BreathlessMax | null;
  today: { minutes: number; stretches: Stretch[]; hasHeartRate: boolean } | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [range, setRange] = useState<Range>(7);
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const h = useBreathlessHistory(health, range, max);
  useEffect(() => setSel(null), [range]);

  // Every day in the range (and the 6 before, for the average), today live.
  const days: Day[] = useMemo(() => {
    const all = h.keys.map((key, i): Omit<Day, 'avg'> => {
      const [y, m, d] = key.split('-').map(Number);
      const isToday = i === h.keys.length - 1;
      const row = h.byDay.get(key);
      const minutes = isToday
        ? today?.hasHeartRate
          ? today.minutes
          : row && row.zoneBpm != null
            ? row.minutes
            : null
        : row && row.zoneBpm != null
          ? row.minutes
          : null;
      const stretches = isToday && today?.hasHeartRate ? today.stretches : (row?.stretches ?? []).map((s) => ({ start: fromHhmm(s.start), min: s.min }));
      return { key, date: new Date(y, m - 1, d), minutes, stretches };
    });
    return all
      .map((d, i) => {
        const win = all.slice(Math.max(0, i - 6), i + 1).filter((x) => x.minutes != null);
        return { ...d, avg: win.length > 0 ? win.reduce((a, x) => a + (x.minutes ?? 0), 0) / win.length : null };
      })
      .slice(6);
  }, [h.keys, h.byDay, today]);

  const withData = days.filter((d) => d.minutes != null);
  const total = withData.reduce((a, d) => a + (d.minutes ?? 0), 0);
  const atGoal = withData.filter((d) => (d.minutes ?? 0) >= goal).length;
  const perDay = withData.length > 0 ? total / withData.length : 0;
  const selected = days[sel ?? days.length - 1];

  const n = days.length;
  const slot = n > 0 && w > 0 ? w / n : 0;
  const top = Math.max(goal * 1.4, ...days.map((d) => d.minutes ?? 0), ...days.map((d) => d.avg ?? 0), 1);
  const Y = (v: number) => H - (v / top) * (H - 8);
  const barW = Math.max(1.5, slot * (n <= 7 ? 0.62 : n <= 30 ? 0.7 : 0.78));
  const trend = days
    .map((d, i) => (d.avg == null ? null : `${(i * slot + slot / 2).toFixed(1)},${Y(d.avg).toFixed(1)}`))
    .filter((p): p is string => p != null)
    .join(' ');
  const labels = days
    .map((d, i) => {
      const last = i === n - 1;
      if (n === 7) return { i, text: last ? 'Today' : d.date.toLocaleDateString(undefined, { weekday: 'short' }) };
      if (n === 30) return (n - 1 - i) % 7 === 0 ? { i, text: last ? 'Today' : d.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) } : null;
      return d.date.getDate() === 1 && i < n - 6 ? { i, text: d.date.toLocaleDateString(undefined, { month: 'short' }) } : last ? { i, text: 'Today' } : null;
    })
    .filter((l): l is { i: number; text: string } => l != null);

  const pick = (e: GestureResponderEvent) => {
    if (slot <= 0) return;
    setSel(Math.max(0, Math.min(n - 1, Math.floor(e.nativeEvent.locationX / slot))));
  };

  return (
    <View style={styles.card}>
      <View style={styles.spread}>
        <Text style={styles.title}>History</Text>
        <View style={styles.seg}>
          {RANGES.map((r) => (
            <Pressable key={r} onPress={() => setRange(r)} style={[styles.segBtn, range === r && styles.segOn]} accessibilityRole="radio" accessibilityState={{ checked: range === r }}>
              <Text style={[styles.segText, range === r && styles.segTextOn]}>{r} days</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Text style={styles.small}>
        {total} min · {atGoal} {atGoal === 1 ? 'day' : 'days'} at {goal} · {Math.round(perDay * 10) / 10} a day on average
      </Text>

      <View onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H + LABELS }}>
        {w > 0 && n > 0 && (
          <>
            <Svg width={w} height={H + LABELS}>
              {selected && (
                <Rect x={(sel ?? n - 1) * slot} y={0} width={slot} height={H} fill={withAlpha(colors.text, 0.06)} rx={Math.min(6, slot / 3)} />
              )}
              {days.map((d, i) => {
                const x = i * slot + (slot - barW) / 2;
                if (d.minutes == null) return <Rect key={d.key} x={x} y={H - 2} width={barW} height={2} fill={withAlpha(colors.text, 0.15)} />;
                const y = Y(Math.max(d.minutes, top * 0.012));
                const hit = d.minutes >= goal;
                const isSel = i === (sel ?? n - 1);
                return (
                  <Rect
                    key={d.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={H - y}
                    rx={Math.min(4, barW / 3)}
                    fill={hit ? BREATHLESS_ORANGE : withAlpha(BREATHLESS_ORANGE, isSel ? 0.6 : 0.35)}
                  />
                );
              })}
              <Line x1={0} y1={Y(goal)} x2={w} y2={Y(goal)} stroke={BREATHLESS_ORANGE} strokeWidth={1.2} strokeDasharray="5 4" />
              {trend.includes(' ') && <Polyline points={trend} fill="none" stroke={colors.accentActive} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />}
              {labels.map((l) => (
                <SvgText
                  key={l.i}
                  x={l.i * slot + slot / 2}
                  y={H + LABELS - 2}
                  fontSize={10.5}
                  textAnchor={l.i === n - 1 && n > 7 ? 'end' : l.i === 0 && n > 7 ? 'start' : 'middle'}
                  fontWeight={l.text === 'Today' ? '700' : '400'}
                  fill={withAlpha(colors.text, l.text === 'Today' ? 0.9 : 0.6)}
                >
                  {l.text}
                </SvgText>
              ))}
            </Svg>
            {/* Tap a bar, or drag along them, to read a day. */}
            <View
              style={StyleSheet.absoluteFill}
              onStartShouldSetResponder={() => true}
              onResponderGrant={pick}
              onResponderMove={pick}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={selected ? `${dayName(selected.date, sel == null || sel === n - 1)}: ${selected.minutes == null ? 'no heart rate' : `${selected.minutes} minutes`}` : 'History'}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => {
                const at = sel ?? n - 1;
                setSel(Math.max(0, Math.min(n - 1, at + (e.nativeEvent.actionName === 'increment' ? 1 : -1))));
              }}
            />
          </>
        )}
      </View>

      <View style={styles.legend}>
        <View style={[styles.swatchLine, { backgroundColor: colors.accentActive }]} />
        <Text style={styles.legendText}>7-day average</Text>
        <View style={styles.swatchDash}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={styles.dash} />
          ))}
        </View>
        <Text style={styles.legendText}>Goal {goal}</Text>
        {(h.loading || h.filling > 0) && (
          <View style={styles.reading}>
            <ActivityIndicator size="small" color={colors.accent} />
            {h.filling > 0 && <Text style={styles.legendText}>Reading Health…</Text>}
          </View>
        )}
      </View>

      {selected && (
        <View style={styles.readout}>
          <View style={styles.spread}>
            <Text style={styles.dayName}>{dayName(selected.date, sel == null || sel === n - 1)}</Text>
            {selected.minutes == null ? (
              <Text style={styles.small}>No heart rate</Text>
            ) : (
              <Text style={styles.dayMin}>
                {selected.minutes} min
                <Text style={styles.small}>{selected.minutes >= goal ? '  · goal hit' : `  · ${goal - selected.minutes} short`}</Text>
              </Text>
            )}
          </View>
          {selected.avg != null && <Text style={styles.small}>7-day average: {Math.round(selected.avg * 10) / 10} min a day</Text>}
          {selected.stretches.length > 0 && (
            <Text style={styles.small}>{selected.stretches.map((s) => `${clockOf(s.start)} · ${s.min} min`).join('   ')}</Text>
          )}
        </View>
      )}
    </View>
  );
}

function dayName(d: Date, isToday: boolean): string {
  return isToday ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 18, padding: 14, gap: 10 },
    spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    title: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    seg: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { minHeight: 34, minWidth: 58, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
    segOn: { backgroundColor: colors.bg },
    segText: { fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.text },
    legend: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    swatchLine: { width: 16, height: 3, borderRadius: 2 },
    swatchDash: { flexDirection: 'row', gap: 2, marginLeft: 8 },
    dash: { width: 4, height: 2, backgroundColor: BREATHLESS_ORANGE },
    legendText: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    reading: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
    readout: { gap: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    dayName: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    dayMin: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
  });
}
