import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getGamesGlance, weekChange, type GameGlance, type GamesGlance } from '../admin/gamesGlance';

function errorText(e: unknown): string {
  return e instanceof Error && /admin_games_glance/.test(e.message)
    ? 'Run 0528_admin_games_glance.sql to see these numbers.'
    : e instanceof Error
      ? e.message
      : 'Could not load the games.';
}

// Where this week's players played, as one bar: Global, club, community,
// friends, the hound's own games.
const WHERE: { key: keyof GameGlance['where']; label: string; color: (c: Palette) => string }[] = [
  { key: 'global', label: 'Global', color: (c) => c.accent },
  { key: 'club', label: 'Club', color: (c) => c.green },
  { key: 'community', label: 'Community', color: (c) => c.amber },
  { key: 'friends', label: 'Friends', color: (c) => '#5aa9e6' },
  { key: 'own', label: 'Hound’s own', color: () => '#d98cc4' },
];

function Change({ g }: { g: GameGlance }) {
  const { colors } = useTheme();
  const d = weekChange(g);
  if (d === 0) return <Text style={{ fontSize: 12, color: withAlpha(colors.text, 0.45) }}>±0</Text>;
  return (
    <Text style={{ fontSize: 12, color: d > 0 ? colors.green : '#e0605a' }}>
      {d > 0 ? `▲${d}` : `▼${-d}`}
    </Text>
  );
}

// Admin → Games → At a glance: every game by who played it this week, against
// the week before, who's new, who came back on two days or more, and where.
// Tapping a game searches Admin for it, which finds its own card.
export function GamesGlanceCard({
  onLoaded,
  onPick,
}: {
  onLoaded?: (o: GamesGlance) => void;
  onPick?: (label: string) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<GamesGlance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showQuiet, setShowQuiet] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getGamesGlance()
        .then((d) => {
          setData(d);
          setError(null);
          onLoaded?.(d);
        })
        .catch((e) => setError(errorText(e)));
    }, [onLoaded]),
  );

  const playing = data?.games.filter((g) => g.week > 0) ?? [];
  const quiet = data?.games.filter((g) => g.week === 0) ?? [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Games at a glance</Text>
      <Text style={styles.foot}>
        The last 7 days against the 7 before. New is a first play this week; back is two days or more this week. Test
        accounts left out.
      </Text>
      {error ? (
        <Text style={styles.err}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.legend}>
            {WHERE.map((w) => (
              <View key={w.key} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: w.color(colors) }]} />
                <Text style={styles.small}>{w.label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.headRow}>
            <Text style={[styles.small, { flex: 1 }]}>Game</Text>
            <Text style={[styles.small, styles.num]}>Week</Text>
            <Text style={[styles.small, styles.num]}>New</Text>
            <Text style={[styles.small, styles.num]}>Back</Text>
            <Text style={[styles.small, styles.num]}>Ever</Text>
          </View>
          {playing.length === 0 && <Text style={styles.small}>Nobody played a game this week.</Text>}
          {playing.map((g) => (
            <Row key={g.game} g={g} onPick={onPick} />
          ))}
          {quiet.length > 0 && (
            <Pressable onPress={() => setShowQuiet(!showQuiet)} accessibilityRole="button">
              <Text style={styles.more}>
                {showQuiet ? 'Hide' : 'Show'} {quiet.length} not played this week ›
              </Text>
            </Pressable>
          )}
          {showQuiet && quiet.map((g) => <Row key={g.game} g={g} onPick={onPick} />)}
        </>
      )}
    </Card>
  );
}

function Row({ g, onPick }: { g: GameGlance; onPick?: (label: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const total = WHERE.reduce((s, w) => s + g.where[w.key], 0);
  return (
    <Pressable
      onPress={onPick ? () => onPick(g.label) : undefined}
      style={styles.row}
      accessibilityRole={onPick ? 'button' : undefined}
      accessibilityLabel={`${g.label}: ${g.week} this week, ${g.prevWeek} the week before, ${g.newWeek} new, ${g.backWeek} came back, ${g.ever} ever`}
    >
      <View style={styles.line}>
        <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>
          {g.label}
        </Text>
        <View style={[styles.num, styles.weekCell]}>
          <Text style={styles.value}>{g.week}</Text>
          <Change g={g} />
        </View>
        <Text style={[styles.value, styles.num]}>{g.newWeek}</Text>
        <Text style={[styles.value, styles.num]}>{g.backWeek}</Text>
        <Text style={[styles.dim, styles.num]}>{g.ever}</Text>
      </View>
      {total > 0 && (
        <View style={styles.bar}>
          {WHERE.map((w) =>
            g.where[w.key] > 0 ? (
              <View key={w.key} style={{ flex: g.where[w.key], backgroundColor: w.color(colors) }} />
            ) : null,
          )}
        </View>
      )}
    </Pressable>
  );
}

// The same four numbers at the top of a game's own card (pass every play table
// the card covers: Punt, Pass & Kick's tries and runs, Hoops and H-O-R-S-E).
export function GameGlanceStrip({ games }: { games: string[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [rows, setRows] = useState<GameGlance[] | null>(null);
  const key = games.join(',');
  useEffect(() => {
    let live = true;
    getGamesGlance()
      .then((d) => live && setRows(d.games.filter((g) => games.includes(g.game))))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!rows || rows.length === 0) return null;
  const sum = (f: (g: GameGlance) => number) => rows.reduce((s, g) => s + f(g), 0);
  // People can be in two of a card's tables: the larger is the floor, so
  // show the larger rather than adding them up.
  const most = (f: (g: GameGlance) => number) => Math.max(...rows.map(f));
  const one = rows.length === 1;
  const week = one ? rows[0].week : most((g) => g.week);
  const prev = one ? rows[0].prevWeek : most((g) => g.prevWeek);
  const d = week - prev;
  const cells: [string, string, string?][] = [
    ['Played ever', String(one ? rows[0].ever : most((g) => g.ever))],
    ['This week', String(week), d === 0 ? '±0' : d > 0 ? `▲${d}` : `▼${-d}`],
    ['New', String(one ? rows[0].newWeek : most((g) => g.newWeek))],
    ['Came back', String(one ? rows[0].backWeek : most((g) => g.backWeek))],
  ];
  return (
    <View style={styles.strip} accessibilityLabel={`${cells.map(([l, v]) => `${l} ${v}`).join(', ')}. ${sum((g) => g.playsWeek)} plays this week.`}>
      {cells.map(([label, value, change]) => (
        <View key={label} style={styles.cell}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
            <Text style={styles.big}>{value}</Text>
            {change && (
              <Text style={{ fontSize: 11.5, color: d > 0 ? colors.green : d < 0 ? '#e0605a' : withAlpha(colors.text, 0.45) }}>
                {change}
              </Text>
            )}
          </View>
          <Text style={styles.small} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    foot: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    err: { fontSize: 12.5, color: colors.amber },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    small: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    num: { width: 48, textAlign: 'right' },
    row: {
      gap: 5,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.07),
    },
    line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    weekCell: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'baseline', gap: 3 },
    name: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    value: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    dim: { fontSize: 13, color: withAlpha(colors.text, 0.55) },
    bar: { flexDirection: 'row', height: 4, borderRadius: 2, overflow: 'hidden', gap: 1 },
    more: { fontSize: 13, color: colors.accent, paddingTop: 4 },
    strip: {
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accent, 0.1),
    },
    cell: { flex: 1, gap: 2 },
    big: { fontFamily: font.heading, fontSize: 18, color: colors.text },
  });
}
