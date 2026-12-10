import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ballsLeft, GAME_NAME, type RangeBoard, type RangeState } from '../range/rangeApi';
import { RangeArt } from '../range/RangeArt';

// Hound Range as Today's pinned challenge (0365): the range, today's game
// and score, the top of the board, and Hit while balls are left.

export type PrimaryRange = { state: RangeState | null; board: RangeBoard | null };

export function rangePrimaryHeadline(name: string, f: PrimaryRange | null, sw = 'Move points'): string {
  const s = f?.state;
  if (!s || !s.joined) return `${name}: a bucket of balls a day at seven targets.`;
  if (s.over) return `${name} is over: ${s.total.toLocaleString()} points${s.rank ? `, ${ordinalOf(s.rank)}` : ''}.`;
  const left = ballsLeft(s);
  if (left > 0) return `${GAME_NAME[s.game]} today: ${left} ${left === 1 ? 'ball' : 'balls'} left in your bucket.`;
  if (s.bucket.nextAt != null) return `${Math.max(0, s.bucket.nextAt - s.points).toLocaleString()} more ${sw} for ${s.bucket.ballsPer} more balls.`;
  return `Today’s bucket: ${s.todayScore.toLocaleString()} points.`;
}

function ordinalOf(n: number): string {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

export function RangePreview({ name, f, onOpen, onPlay }: { name: string; f: PrimaryRange | null; onOpen: () => void; onPlay: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const st = f?.state ?? null;
  const left = st ? ballsLeft(st) : 0;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        <View style={styles.art} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && st && (
            <RangeArt
              w={w}
              h={150}
              targets={st.targets}
              aim={null}
              ball={null}
              marks={st.balls.map((b) => ({ d: b.d, x: b.x }))}
              lit={st.game === 'lit' ? st.lit : null}
              next={st.game === 'around' ? st.aroundNext : null}
              flashTarget={null}
              sponsor={null}
              goldenColor="#ffcf3a"
            />
          )}
        </View>
        {st && st.joined ? (
          <Text style={styles.line}>
            {GAME_NAME[st.game]} · today {st.todayScore.toLocaleString()} · {st.bucket.used} of {st.bucket.balls} balls
          </Text>
        ) : null}
        {f?.board?.rows.slice(0, 3).map((r) => (
          <View key={r.userId} style={styles.row}>
            <Text style={styles.pos}>{r.pos || ''}</Text>
            <Text style={[styles.name, r.isMe && { color: colors.accentActive }]} numberOfLines={1}>
              {r.isMe ? 'You' : r.name}
            </Text>
            <Text style={[styles.total, r.isMe && { color: colors.accentActive }]}>{r.total.toLocaleString()}</Text>
          </View>
        ))}
        {left > 0 && st && (
          <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
            <Text style={styles.playText}>Hit ball {st.bucket.used + 1}</Text>
          </Pressable>
        )}
      </Card>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 10 },
    title: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    art: { height: 150, borderRadius: 12, overflow: 'hidden', backgroundColor: '#8fd0ff' },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pos: { width: 24, textAlign: 'right', fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    total: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
