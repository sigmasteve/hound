import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { onAppSynced } from '../challenges/appSync';
import { SectionHead, sectionCard } from '../home/sections';
import { cachedRivalries, myRivalries, onRivalries, rivalryHex, type RivalryRow } from './rivalriesApi';

// Today's card while you're in a rivalry (0411; Roster5 of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY), under Your day: each side's
// average so far as a bar, yours marked, and what you've added today. Opens
// and closes like Today's other sections (closed: one line, "UGA leads by
// 420"). Only with a rivalry that's on, coming up or ended in the last week.
export function RivalryToday({
  onOpen,
  open = true,
  onToggle,
}: {
  onOpen: (rivalryId: string) => void;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [rows, setRows] = useState<RivalryRow[] | null>(cachedRivalries());

  useEffect(() => {
    const load = () => myRivalries().catch(() => {});
    load();
    const off1 = onRivalries(setRows);
    const off2 = onAppSynced(load);
    return () => {
      off1();
      off2();
    };
  }, []);

  const list = (rows ?? []).filter((r) => r.my_side || r.captain);
  if (!list.length) return null;
  const live = list.filter((r) => r.phase === 'on');
  const first = live[0] ?? list[0];
  const summary = rivalrySummary(first);

  if (onToggle && !open) {
    return (
      <View style={[styles.card, sectionCard('team', colors, mode)]}>
        <SectionHead kind="team" text={list.length > 1 ? `Rivalries · ${list.length}` : 'Rivalry'} open={false} onToggle={onToggle} summary={summary} />
      </View>
    );
  }

  return (
    <View style={[styles.card, sectionCard('team', colors, mode)]}>
      {onToggle ? <SectionHead kind="team" text={list.length > 1 ? `Rivalries · ${list.length}` : 'Rivalry'} open onToggle={onToggle} /> : null}
      {list.map((r) => {
        const lead = Math.max(...r.sides.map((s) => s.total), 1);
        const mine = r.sides.find((s) => s.id === r.my_side);
        return (
          <Pressable key={r.id} onPress={() => onOpen(r.id)} style={{ gap: 6 }} accessibilityRole="button" accessibilityLabel={`${r.name}. ${rivalrySummary(r)}`}>
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={1}>{r.name}</Text>
              <View style={{ flex: 1 }} />
              <Text style={styles.small}>
                {r.phase === 'upcoming' ? `starts ${r.starts_on.slice(5).replace('-', '/')}` : r.phase === 'over' ? 'finished' : `day ${r.day} of ${r.days}`} ›
              </Text>
            </View>
            {r.sides.map((s) => (
              <View key={s.id} style={styles.row}>
                <Text style={[styles.side, s.id === r.my_side && { fontFamily: font.headingSemibold, color: colors.text }]} numberOfLines={1}>
                  {s.name}
                </Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { backgroundColor: rivalryHex(s.color), width: `${Math.max(3, (s.total / lead) * 100)}%` }]} />
                </View>
                <Text style={styles.num}>{s.total.toLocaleString()}</Text>
              </View>
            ))}
            {mine && r.phase === 'on' ? (
              <Text style={styles.small}>
                You today {r.my_today.toLocaleString()} · your team {mine.today.toLocaleString()} each
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function rivalrySummary(r: RivalryRow): string {
  if (r.phase === 'upcoming') return `${r.name} starts soon`;
  const sorted = [...r.sides].sort((a, b) => b.total - a.total);
  const [a, b] = sorted;
  if (!a || a.total === 0) return `${r.name} · day ${r.day}`;
  const gap = a.total - (b?.total ?? 0);
  if (r.phase === 'over') return gap === 0 ? 'A tie!' : `${a.name} won`;
  return gap === 0 ? 'Level' : `${a.name} leads by ${gap.toLocaleString()}`;
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 20, padding: 14, gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1 },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    side: { width: 84, fontSize: 13, color: withAlpha(colors.text, 0.75) },
    track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4 },
    num: { width: 64, textAlign: 'right', fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
  });
}
