import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { MoveHistory, MoveHistoryDay } from './moveApi';

// Move points over the last 30 days (0301), one bar a day with today last:
// the total, the daily average (finished days), the best day and how many
// days had any. Tap a bar for that day. Used by You → Stats & records and
// by Admin's page for a person.

const H = 120;

function dayLabel(key: string, style: 'short' | 'long' = 'short'): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, style === 'long' ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });
}

function minutesLine(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

// A stat that fits its quarter of the row: 436,354 is "436K".
function fit(n: number): string {
  return n >= 100_000 ? `${Math.round(n / 1000).toLocaleString()}K` : n.toLocaleString();
}

export function dayDetail(d: MoveHistoryDay): string {
  if (d.pts === 0) return 'No Move points';
  const w = d.workouts > 0 ? ` · ${d.workouts} ${d.workouts === 1 ? 'workout' : 'workouts'}, ${minutesLine(d.minutes)}` : '';
  return `${d.pts.toLocaleString()} Move points${w}`;
}

export function MoveHistoryCard({ history, title = 'Move points · last 30 days', note }: { history: MoveHistory; title?: string; note?: string }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const days = history.days;
  const n = days.length;
  const max = Math.max(1, ...days.map((d) => d.pts));
  const colW = n > 0 && w > 0 ? w / n : 0;
  const barW = Math.max(2, colW * 0.62);
  const picked = sel != null ? days[sel] : null;
  return (
    <Card style={{ gap: 12, padding: 18 }} elevated={false}>
      <Text style={text.h4}>{title}</Text>
      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
            {fit(history.total)}
          </Text>
          <Text style={styles.statLabel} numberOfLines={1}>TOTAL</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
            {fit(history.avg)}
          </Text>
          <Text style={styles.statLabel} numberOfLines={1}>A DAY</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
            {history.best ? fit(history.best.pts) : '–'}
          </Text>
          <Text style={styles.statLabel} numberOfLines={1}>BEST DAY</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
            {history.activeDays}/{n}
          </Text>
          <Text style={styles.statLabel} numberOfLines={1}>ACTIVE</Text>
        </View>
      </View>
      <View style={styles.callout}>
        <Text style={styles.calloutText} numberOfLines={2}>
          {picked
            ? `${dayLabel(picked.day, 'long')}: ${dayDetail(picked)}`
            : history.best
              ? `Best: ${dayLabel(history.best.day, 'long')}. Tap a day to see it.`
              : 'Tap a day to see it.'}
        </Text>
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Line x1={0} y1={H - 0.5} x2={w} y2={H - 0.5} stroke={withAlpha(colors.text, 0.15)} strokeWidth={1} />
            {history.avg > 0 && (
              <Line
                x1={0}
                x2={w}
                y1={H - (history.avg / max) * (H - 6)}
                y2={H - (history.avg / max) * (H - 6)}
                stroke={colors.amber}
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
            )}
            {days.map((d, i) => {
              const h = d.pts > 0 ? Math.max(3, (d.pts / max) * (H - 6)) : 2;
              const today = i === n - 1;
              return (
                <Rect
                  key={d.day}
                  x={colW * i + (colW - barW) / 2}
                  y={H - h}
                  width={barW}
                  height={h}
                  rx={Math.min(3, barW / 2)}
                  fill={i === sel ? colors.accent : d.pts === 0 ? withAlpha(colors.text, 0.12) : today ? colors.accent400 : colors.accent600}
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
              accessibilityLabel={`${dayLabel(d.day, 'long')}: ${dayDetail(d)}`}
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
      <Text style={styles.note}>{note ?? 'Every workout and activity, by how hard it was. The dashed line is your daily average.'}</Text>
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
