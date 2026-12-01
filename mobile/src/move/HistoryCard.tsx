import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { SegmentedControl } from '../components/SegmentedControl';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// The last 30 days, one bar a day with today last (0301/0302; Steve, Dec
// 2026: "Steps History, Move Points History, Total History"). Three tabs:
// Steps, Move points (workouts and activities only, a workout's own steps
// taken off) and Total, the two added, which is what a Move points
// challenge counts. Each tab has its total, daily average (the finished
// days, not today), best day and active days; tap a bar for that day.
// Without any Move points it's the Steps chart alone. Used by You → Stats &
// records and by Admin's page for a person.

export interface HistoryDay {
  day: string;
  // null: a day with no steps known (Admin: the phone never synced it).
  steps: number | null;
  pts: number;
  workouts: number;
  minutes: number;
}
export type HistoryMetric = 'steps' | 'move' | 'total';

const H = 120;

function dayLabel(key: string, style: 'short' | 'long' = 'short'): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, style === 'long' ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });
}
function minutesLine(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
// A stat that fits its quarter of the row: 436,354 is "436K", 1,237,580
// "1.24M".
function fit(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  return n >= 100_000 ? `${Math.round(n / 1000).toLocaleString()}K` : n.toLocaleString();
}

export function valueOf(d: HistoryDay, m: HistoryMetric): number | null {
  if (m === 'steps') return d.steps;
  if (m === 'move') return d.pts;
  return (d.steps ?? 0) + d.pts;
}

export interface HistoryStats {
  total: number;
  avg: number;
  best: { day: string; value: number } | null;
  active: number;
}
export function historyStats(days: HistoryDay[], m: HistoryMetric): HistoryStats {
  const vals = days.map((d) => ({ day: d.day, v: valueOf(d, m) }));
  const total = vals.reduce((a, x) => a + (x.v ?? 0), 0);
  // The finished days with a number (not today, still going).
  const done = vals.slice(0, -1).filter((x) => x.v != null);
  const avg = done.length ? Math.round(done.reduce((a, x) => a + (x.v ?? 0), 0) / done.length) : 0;
  let best: HistoryStats['best'] = null;
  for (const x of vals) if ((x.v ?? 0) > 0 && (!best || (x.v ?? 0) >= best.value)) best = { day: x.day, value: x.v ?? 0 };
  return { total, avg, best, active: vals.filter((x) => (x.v ?? 0) > 0).length };
}

function detail(d: HistoryDay, m: HistoryMetric): string {
  const steps = d.steps == null ? 'No steps synced' : `${d.steps.toLocaleString()} steps`;
  const work = d.workouts > 0 ? ` (${d.workouts} ${d.workouts === 1 ? 'workout' : 'workouts'}, ${minutesLine(d.minutes)})` : '';
  if (m === 'steps') return steps;
  if (m === 'move') return d.pts > 0 ? `${d.pts.toLocaleString()} Move points${work}` : 'No Move points';
  return `${(d.steps ?? 0).toLocaleString()} steps + ${d.pts.toLocaleString()} Move points = ${((d.steps ?? 0) + d.pts).toLocaleString()}`;
}

const NOTE: Record<HistoryMetric, { you: string; them: string }> = {
  steps: { you: 'Your steps each day, from your phone.', them: 'The steps their phone saved each day. Each day has its count at their last open that day, or the full day once they open Hound the next day. A day with no bar never synced.' },
  move: {
    you: 'Every workout and activity, by how hard it was. A workout’s own steps count as steps, not twice.',
    them: 'What they earned each day from the workouts their phone synced, scored the way Move scores them now.',
  },
  total: { you: 'Steps plus Move points: what a Move points challenge counts.', them: 'Steps plus Move points: what a Move points challenge counts.' },
};

export function HistoryCard({ days, showMove, whose = 'you' }: { days: HistoryDay[]; showMove: boolean; whose?: 'you' | 'them' }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [metric, setMetric] = useState<HistoryMetric>('steps');
  const m: HistoryMetric = showMove ? metric : 'steps';
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const n = days.length;
  const stats = useMemo(() => historyStats(days, m), [days, m]);
  const max = Math.max(1, ...days.map((d) => valueOf(d, m) ?? 0));
  const colW = n > 0 && w > 0 ? w / n : 0;
  const barW = Math.max(2, colW * 0.62);
  const picked = sel != null ? days[sel] : null;
  const fill = m === 'steps' ? colors.green : m === 'move' ? colors.accent600 : colors.amber;
  const unit = m === 'steps' ? 'steps' : m === 'move' ? 'Move points' : 'in all';
  return (
    <Card style={{ gap: 12, padding: 18 }} elevated={false}>
      <Text style={text.h4}>{showMove ? 'Last 30 days' : 'Steps · last 30 days'}</Text>
      {showMove && (
        <SegmentedControl
          value={metric}
          onChange={(v) => {
            setMetric(v);
            setSel(null);
          }}
          options={[
            { value: 'steps', label: 'Steps' },
            { value: 'move', label: 'Move points' },
            { value: 'total', label: 'Total' },
          ]}
        />
      )}
      <View style={styles.statRow}>
        {(
          [
            [fit(stats.total), 'TOTAL'],
            [fit(stats.avg), 'A DAY'],
            [stats.best ? fit(stats.best.value) : '–', 'BEST DAY'],
            [`${stats.active}/${n}`, 'ACTIVE'],
          ] as [string, string][]
        ).map(([v, l]) => (
          <View key={l} style={styles.stat}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {v}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>
              {l}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.callout}>
        <Text style={styles.calloutText} numberOfLines={2}>
          {picked
            ? `${dayLabel(picked.day, 'long')}: ${detail(picked, m)}`
            : stats.best
              ? `Best: ${dayLabel(stats.best.day, 'long')}, ${stats.best.value.toLocaleString()} ${unit}. Tap a day to see it.`
              : 'Tap a day to see it.'}
        </Text>
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Line x1={0} y1={H - 0.5} x2={w} y2={H - 0.5} stroke={withAlpha(colors.text, 0.15)} strokeWidth={1} />
            {stats.avg > 0 && (
              <Line x1={0} x2={w} y1={H - (stats.avg / max) * (H - 6)} y2={H - (stats.avg / max) * (H - 6)} stroke={colors.text} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="4 4" />
            )}
            {days.map((d, i) => {
              const v = valueOf(d, m) ?? 0;
              const h = v > 0 ? Math.max(3, (v / max) * (H - 6)) : 2;
              return (
                <Rect
                  key={d.day}
                  x={colW * i + (colW - barW) / 2}
                  y={H - h}
                  width={barW}
                  height={h}
                  rx={Math.min(3, barW / 2)}
                  fill={i === sel ? colors.accent : v === 0 ? withAlpha(colors.text, 0.12) : fill}
                  opacity={i === n - 1 && i !== sel ? 0.6 : 1}
                />
              );
            })}
          </Svg>
        )}
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {days.map((d, i) => (
            <Pressable
              key={d.day}
              style={{ flex: 1 }}
              onPress={() => setSel((s) => (s === i ? null : i))}
              accessibilityRole="button"
              accessibilityLabel={`${dayLabel(d.day, 'long')}: ${detail(d, m)}`}
            />
          ))}
        </View>
      </View>
      {n > 0 && (
        <View style={styles.axis}>
          <Text style={styles.axisText}>{dayLabel(days[0].day)}</Text>
          <Text style={styles.axisText}>{dayLabel(days[Math.floor(n / 2)].day)}</Text>
          <Text style={styles.axisText}>Today</Text>
        </View>
      )}
      <Text style={styles.note}>
        {NOTE[m][whose]} The dashed line is the daily average.
      </Text>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    statRow: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, gap: 2 },
    statValue: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    statLabel: { fontSize: 10.5, letterSpacing: 0.4, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    callout: { minHeight: 38, justifyContent: 'center' },
    calloutText: { fontSize: 13, color: colors.text },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
    axisText: { fontSize: 11, color: withAlpha(colors.text, 0.55) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
  });
}
