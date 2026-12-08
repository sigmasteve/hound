import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { HAS_3D } from '../health/nativeBuild';
import { pinballHeadline, pinballReady, type PinballBoard, type PinballState } from '../challenges/pinballApi';
import { PinballArt } from '../pinball/PinballArt';

// Hound Pinball as Today's pinned challenge (0353): the table, today's
// score and balls, the top of the board, and Launch when a ball is ready.

export type PrimaryPinball = { state: PinballState | null; board: PinballBoard | null };

export function pinballPrimaryHeadline(name: string, f: PrimaryPinball | null, sw = 'Move points'): string {
  return pinballHeadline(name, f?.state ?? null, sw);
}

export function PinballPreview({ name, f, onOpen, onPlay }: { name: string; f: PrimaryPinball | null; onOpen: () => void; onPlay: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const st = f?.state ?? null;
  const ready = HAS_3D && st ? pinballReady(st) : 0;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        <View style={styles.art} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && <PinballArt w={w} h={150} look={st?.look ?? 'kennel'} score={st?.joined ? st.todayScore : null} />}
        </View>
        {st && st.joined ? (
          <Text style={styles.line}>
            Today {st.todayScore.toLocaleString()} · {st.ballsLeft} of {st.ballsOpen} {st.ballsOpen === 1 ? 'ball' : 'balls'} left
          </Text>
        ) : null}
        {f?.board?.rows.slice(0, 3).map((r) => (
          <View key={r.userId} style={styles.row}>
            <Text style={styles.pos}>{r.pos ?? ''}</Text>
            <Text style={[styles.name, r.isMe && { color: colors.accentActive }]} numberOfLines={1}>
              {r.isMe ? 'You' : r.name}
            </Text>
            <Text style={[styles.total, r.isMe && { color: colors.accentActive }]}>{r.total.toLocaleString()}</Text>
          </View>
        ))}
        {ready > 0 && st && (
          <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
            <Text style={styles.playText}>Launch ball {st.ballsUsed + 1}</Text>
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
    art: { height: 150, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1b1d3a' },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pos: { width: 24, textAlign: 'right', fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    total: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
