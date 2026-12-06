import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ordinal } from '../challenges/shareResult';
import type { FetchState } from './fetchApi';

// Fetch Trail's board for today (0328; Steve, Dec 2026: "Where do I see the
// leaderboard" ... "yes add it"): everyone's best run today by score, with
// its meters, treats and the Golden Bones it used, and your own place under
// the list when you're further down. On the Fetch Trail screen (the top 10)
// and, as one row, on Today's Hound card: yours, or before your first run
// the leader's (Steve, Dec 2026: the card "should NOT expand much larger
// than this").

export function GoldenBone({ size = 30 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.6} viewBox="0 0 34 20">
      <Path d="M7 4a4 4 0 1 1 3 5h14a4 4 0 1 1 3-5 4 4 0 1 1-3 11H10a4 4 0 1 1-3-11z" fill="#ffd24a" stroke="#a87a12" strokeWidth={1.5} />
    </Svg>
  );
}

// The line about where you stand: "You're 3rd of 12 today", or before your
// first run, how many ran.
export function placeLine(st: FetchState): string {
  if (st.myPlace != null) return `You’re ${ordinal(st.myPlace)} of ${st.runners} today`;
  if (st.runners > 0) return `${st.runners} ${st.runners === 1 ? 'hound' : 'hounds'} ran today`;
  return 'No runs yet today: be the first';
}

type Row = { key: string; place: number; name: string; score: number; meters: number; treats: number; golden: number; me: boolean };

// The Hound card's line: your place today against everyone, and the
// leader's score when it isn't you.
export function todayLine(st: FetchState): string {
  const lead = st.board[0];
  if (st.myPlace != null && st.myPlace > 1 && lead) return `${placeLine(st)} · 1st has ${lead.score.toLocaleString()}`;
  return placeLine(st);
}

// one: a single row (Today's Hound card), yours or else the leader's.
export function FetchBoard({ st, limit = 10, compact = false, one = false }: { st: FetchState; limit?: number; compact?: boolean; one?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, compact), [colors, compact]);
  const rows: Row[] = st.board.slice(0, limit).map((r, i) => ({ key: r.userId, place: i + 1, name: r.me ? 'You' : r.name, score: r.score, meters: r.meters, treats: r.treats, golden: r.golden, me: r.me }));
  // You, under the list, when your best is further down.
  const mine =
    !rows.some((r) => r.me) && st.myPlace != null && st.best
      ? { key: 'me', place: st.myPlace, name: 'You', score: st.best.score, meters: st.best.meters, treats: st.best.treats, golden: st.best.golden, me: true }
      : null;
  if (!rows.length) return null;
  const single = one ? (rows.find((r) => r.me) ?? mine ?? rows[0]) : null;
  const row = (r: Row) => (
    <View key={r.key} style={styles.row} accessibilityLabel={`${ordinal(r.place)}, ${r.name}, ${r.score} points, ${r.meters} meters, ${r.treats} treats${r.golden ? `, ${r.golden} Golden Bones` : ''}`}>
      <Text style={styles.rank}>{r.place}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.name, r.me && styles.me]} numberOfLines={1}>
          {r.name}
        </Text>
        {!compact && (
          <Text style={styles.sub}>
            {r.meters.toLocaleString()} m · {r.treats} treats
          </Text>
        )}
      </View>
      {r.golden > 0 && (
        <View style={styles.gold}>
          <GoldenBone size={compact ? 16 : 20} />
          <Text style={styles.goldCount}>×{r.golden}</Text>
        </View>
      )}
      <Text style={[styles.score, r.me && styles.me]}>{r.score.toLocaleString()}</Text>
    </View>
  );
  if (single) return <View style={styles.list}>{row(single)}</View>;
  return (
    <View style={styles.list}>
      {rows.map(row)}
      {mine && (
        <>
          <Text style={styles.gap}>···</Text>
          {row(mine)}
        </>
      )}
    </View>
  );
}

function makeStyles(colors: Palette, compact: boolean) {
  return StyleSheet.create({
    list: { gap: compact ? 4 : 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: compact ? 22 : 36 },
    rank: { width: 18, fontSize: compact ? 12.5 : 14, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    name: { fontSize: compact ? 13 : 14.5, color: colors.text },
    me: { color: colors.amber, fontFamily: font.heading },
    sub: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    gold: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    goldCount: { fontSize: 12, color: colors.amber, fontFamily: font.headingSemibold },
    score: { minWidth: 56, textAlign: 'right', fontSize: compact ? 13 : 15, fontFamily: font.headingSemibold, color: colors.text },
    gap: { textAlign: 'center', fontSize: 13, color: withAlpha(colors.text, 0.45), lineHeight: 14 },
  });
}
