import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { globalPhase, type GlobalChallenge } from '../challenges/globalChallenges';

// Admin → Publish → Challenges → Calendar (Dec 2026, GA5 on the design
// canvas; Steve: "Calender is worth it, I like it a lot"): every Global
// that's on or coming up as a bar over the next four weeks, so the gaps
// show before people run out of games. A gap is a run of days with
// fewer than MIN_RUNNING Globals on (Try this steps aside for someone in
// two running Globals, so two or fewer is when people go looking).

const DAYS = 28;
const DAY_MS = 86_400_000;
export const MIN_RUNNING = 3;

function midnight(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export interface CalendarGap {
  from: number;
  to: number; // the last day of the gap (its midnight)
  running: number; // the fewest on in it
}

// The runs of days with fewer than MIN_RUNNING Globals on, in the next DAYS days.
export function calendarGaps(list: GlobalChallenge[], now: number = Date.now()): CalendarGap[] {
  const start = midnight(now);
  const gaps: CalendarGap[] = [];
  let cur: CalendarGap | null = null;
  for (let i = 0; i < DAYS; i++) {
    const dayStart = start + i * DAY_MS;
    const dayMid = dayStart + DAY_MS / 2;
    const running = list.filter((c) => new Date(c.startsAt).getTime() <= dayMid && new Date(c.endsAt).getTime() > dayMid).length;
    if (running < MIN_RUNNING) {
      if (cur) {
        cur.to = dayStart;
        cur.running = Math.min(cur.running, running);
      } else {
        cur = { from: dayStart, to: dayStart, running };
      }
    } else if (cur) {
      gaps.push(cur);
      cur = null;
    }
  }
  if (cur) gaps.push(cur);
  return gaps;
}

export function GlobalsCalendar({
  list,
  wide,
  kindIcon,
  onOpen,
  onRunAgain,
}: {
  list: GlobalChallenge[];
  wide?: boolean;
  kindIcon: (c: GlobalChallenge) => React.ReactNode;
  onOpen: (c: GlobalChallenge) => void;
  onRunAgain: (c: GlobalChallenge) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const now = Date.now();
  const start = midnight(now);
  const end = start + DAYS * DAY_MS;
  const shown = list
    .filter((c) => globalPhase(c, now) !== 'ended' && new Date(c.startsAt).getTime() < end)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const gaps = calendarGaps(list, now);
  // A Global to fill the first gap with: the most played one that's over.
  const filler = [...list]
    .filter((c) => globalPhase(c, now) === 'ended')
    .sort((a, b) => b.participantCount - a.participantCount)[0];
  const pct = (t: number) => `${Math.max(0, Math.min(100, ((t - start) / (end - start)) * 100))}%` as const;
  const labelW = wide ? 200 : 104;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.box}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: labelW }} />
          <View style={styles.track}>
            {[0, 7, 14, 21].map((d) => (
              <Text key={d} style={[styles.week, { left: pct(start + d * DAY_MS) }]}>
                {d === 0 ? 'Today' : fmt(start + d * DAY_MS)}
              </Text>
            ))}
          </View>
        </View>
        {shown.length === 0 && <Text style={styles.foot}>Nothing on or coming up.</Text>}
        {shown.map((c) => {
          const s = Math.max(start, new Date(c.startsAt).getTime());
          const e = Math.min(end, new Date(c.endsAt).getTime());
          const soon = globalPhase(c, now) === 'soon';
          return (
            <Pressable
              key={c.id}
              onPress={() => onOpen(c)}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${fmt(new Date(c.startsAt).getTime())} to ${fmt(new Date(c.endsAt).getTime() - 1)}`}
            >
              <View style={{ width: labelW, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 6 }}>
                {wide && kindIcon(c)}
                <Text style={styles.name} numberOfLines={1}>
                  {c.name}
                </Text>
              </View>
              <View style={styles.track}>
                {[7, 14, 21].map((d) => (
                  <View key={d} style={[styles.rule, { left: pct(start + d * DAY_MS) }]} />
                ))}
                {gaps.map((g) => (
                  <View key={g.from} style={[styles.gapCol, { left: pct(g.from), width: `${((g.to + DAY_MS - g.from) / (end - start)) * 100}%` }]} />
                ))}
                <View
                  style={[
                    styles.bar,
                    { left: pct(s), width: `${Math.max(2, ((e - s) / (end - start)) * 100)}%` },
                    soon && styles.barSoon,
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
      {gaps.length > 0 ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            <Text style={{ fontFamily: font.heading, color: colors.amber }}>
              {gaps[0].from === gaps[0].to ? fmt(gaps[0].from) : `${fmt(gaps[0].from)} to ${fmt(gaps[0].to)}`}:{' '}
              {gaps[0].running === 0 ? 'no Globals running' : `only ${gaps[0].running} ${gaps[0].running === 1 ? 'Global' : 'Globals'} running`}.
            </Text>{' '}
            People in two or fewer see Try this again, and there&rsquo;s less to join.
            {gaps.length > 1 ? ` ${gaps.length - 1} more ${gaps.length === 2 ? 'gap' : 'gaps'} after it.` : ''}
          </Text>
          {filler && (
            <View style={{ alignSelf: 'flex-start' }}>
              <Button label={`Fill it: run ${filler.name} again`} variant="secondary" small onPress={() => onRunAgain(filler)} />
            </View>
          )}
        </View>
      ) : (
        <Text style={styles.foot}>At least {MIN_RUNNING} Globals on every day for the next four weeks.</Text>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    box: { gap: 8, paddingTop: 4 },
    track: { flex: 1, height: 18, position: 'relative' },
    week: { position: 'absolute', top: 0, fontSize: 10.5, color: withAlpha(colors.text, 0.55) },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
    name: { flex: 1, fontSize: 12, fontFamily: font.headingSemibold, color: colors.text },
    rule: { position: 'absolute', top: -4, bottom: -4, width: StyleSheet.hairlineWidth, backgroundColor: withAlpha(colors.text, 0.15) },
    gapCol: { position: 'absolute', top: -4, bottom: -4, backgroundColor: withAlpha(colors.amber, 0.12) },
    bar: { position: 'absolute', top: 3, height: 12, borderRadius: 6, backgroundColor: colors.accent },
    barSoon: { backgroundColor: withAlpha(colors.accent, 0.45) },
    warn: { gap: 10, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.amber, 0.1), borderWidth: 1, borderColor: withAlpha(colors.amber, 0.4) },
    warnText: { fontSize: 13, lineHeight: 18, color: colors.text },
    foot: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
  });
}
