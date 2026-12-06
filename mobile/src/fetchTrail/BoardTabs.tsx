import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ordinal } from '../challenges/shareResult';
import { GoldenBone } from './FetchBoard';
import { getFetchBoard, type BoardTab, type BoardTabRow, type FetchBoardTab } from './fetchApi';

// Fetch Trail's board sheet in three tabs (0337; Steve, Dec 2026: "For the
// leaderboard, can we add 'Today's runs, Friends, All-time'"): the top 25
// and your own row under them when you're further down.

const TABS: { key: BoardTab; label: string }[] = [
  { key: 'today', label: 'Today’s runs' },
  { key: 'friends', label: 'Friends' },
  { key: 'alltime', label: 'All-time' },
];

const shortDay = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export function BoardTabs({ refreshKey }: { refreshKey?: unknown }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [tab, setTab] = useState<BoardTab>('today');
  const [data, setData] = useState<Partial<Record<BoardTab, FetchBoardTab | null>>>({});
  useEffect(() => {
    let live = true;
    getFetchBoard(tab)
      .then((b) => live && setData((d) => ({ ...d, [tab]: b })))
      .catch(() => live && setData((d) => ({ ...d, [tab]: null })));
    return () => {
      live = false;
    };
  }, [tab, refreshKey]);
  const b = data[tab];
  const line =
    b == null
      ? ''
      : b.me
        ? `You’re ${ordinal(b.me.place)} of ${b.count}${tab === 'alltime' ? ' all-time' : tab === 'friends' ? ' with friends' : ' today'}`
        : tab === 'friends'
          ? b.count
            ? 'Your friends’ runs today'
            : 'None of your friends has run today'
          : b.count
            ? `${b.count} ${b.count === 1 ? 'hound' : 'hounds'}`
            : 'No runs yet today: be the first';
  const row = (r: BoardTabRow) => (
    <View key={`${r.userId}${r.me ? 'm' : ''}`} style={styles.row} accessibilityLabel={`${ordinal(r.place)}, ${r.me ? 'You' : r.name}, ${r.score} points`}>
      <Text style={styles.rank}>{r.place}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.name, r.me && styles.me]} numberOfLines={1}>
          {r.me ? 'You' : r.name}
        </Text>
        <Text style={styles.sub}>
          {r.meters.toLocaleString()} m · {r.treats} treats{tab === 'alltime' && r.day ? ` · ${shortDay(r.day)}` : ''}
        </Text>
      </View>
      {r.golden > 0 && (
        <View style={styles.gold}>
          <GoldenBone size={20} />
          <Text style={styles.goldCount}>×{r.golden}</Text>
        </View>
      )}
      <Text style={[styles.score, r.me && styles.me]}>{r.score.toLocaleString()}</Text>
    </View>
  );
  const meBelow = b?.me && !b.rows.some((r) => r.me) ? b.me : null;
  return (
    <View style={{ gap: 10, flexShrink: 1 }}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTab(t.key)}
            style={[styles.tab, tab === t.key && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
          >
            <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.line}>{line}</Text>
      {b === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : b === null ? (
        <Text style={styles.line}>Couldn’t load the board. Try again in a moment.</Text>
      ) : (
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.list}>
          {b.rows.map(row)}
          {meBelow && (
            <>
              <Text style={styles.gap}>···</Text>
              {row(meBelow)}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    tabs: { flexDirection: 'row', gap: 6, padding: 3, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.07) },
    tab: { flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    tabOn: { backgroundColor: colors.surface },
    tabText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.65) },
    tabTextOn: { color: colors.text },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    list: { gap: 8, paddingBottom: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
    rank: { width: 22, fontSize: 14, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    name: { fontSize: 14.5, color: colors.text },
    me: { color: colors.amber, fontFamily: font.heading },
    sub: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    gold: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    goldCount: { fontSize: 12, color: colors.amber, fontFamily: font.headingSemibold },
    score: { minWidth: 56, textAlign: 'right', fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    gap: { textAlign: 'center', fontSize: 13, color: withAlpha(colors.text, 0.45), lineHeight: 14 },
  });
}
