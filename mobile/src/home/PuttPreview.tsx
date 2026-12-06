import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Avatar } from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { holesReady, toParText, type PuttBoard, type PuttState } from '../challenges/puttApi';
import { ordinal } from '../challenges/lanesApi';
import { puttHoleLine, puttTodayLine } from '../components/PuttCard';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';

// Putt-Putt (0331) on Today: the pinned challenge's line, kept simple (no
// 3D on Today): the hole you're on, today's holes, to par and your place,
// the top of the board, and Play hole N, or, on a build without 3D, the
// line saying to update.

export type PrimaryPutt = { state: PuttState | null; board: PuttBoard | null };

export function puttHeadline(name: string, f: PrimaryPutt | null, sw = 'Move points'): string {
  const st = f?.state;
  const me = f?.board?.me ?? null;
  const ready = st && HAS_3D ? holesReady(st) : 0;
  const todo = ready > 0 && st?.current != null ? ` Hole ${st.current} is up: ${ready} ${ready === 1 ? 'hole' : 'holes'} to play.` : '';
  if (st?.over) {
    const top = f?.board?.rows.find((r) => r.pos === 1);
    return top ? `${top.isMe ? 'You' : top.name} won ${name} at ${toParText(top.toPar)}.` : `${name} is over.`;
  }
  if (me && me.holes > 0) return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} at ${toParText(me.toPar)} through ${me.holes}.${todo}`;
  if (!HAS_3D) return `${name} is mini golf in 3D: update Hound to 1.3.0 to play.`;
  return `Play the first hole of ${name}: every 2,000 ${sw} opens another.${todo}`;
}

export function PuttPreview({ name, f, sw, onOpen, onPlay }: { name: string; f: PrimaryPutt | null; sw: string; onOpen: () => void; onPlay: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const st = f?.state ?? null;
  const b = f?.board ?? null;
  const ready = st && HAS_3D ? holesReady(st) : 0;
  const top = (b?.rows ?? []).slice(0, 3);
  const meBelow = b?.me && !top.some((r) => r.isMe) ? b.me : null;
  const hole = st && st.joined && !st.over && st.holesDone < 18 ? puttHoleLine(st) : null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        {st && st.joined ? (
          <View style={styles.green}>
            {HAS_3D && hole ? <Text style={styles.hole}>{hole}</Text> : null}
            {HAS_3D ? <Text style={styles.line}>{puttTodayLine(st, sw)}</Text> : null}
            <Text style={styles.line}>
              {st.holesDone > 0 ? `${toParText(st.toPar)} through ${st.holesDone}` : 'No holes yet'}
              {st.rank ? ` · ${ordinal(st.rank)} of ${st.players}` : ''}
            </Text>
          </View>
        ) : null}
        {b && top.some((r) => r.holes > 0) ? (
          <View style={{ gap: 4 }}>
            {[...top, ...(meBelow ? [meBelow] : [])].map((r) => (
              <View key={r.userId} style={styles.row}>
                <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
                <Avatar initials={r.initials} tint={r.isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
                <Text style={styles.name} numberOfLines={1}>
                  {r.isMe ? 'You' : r.name}
                </Text>
                <Text style={[styles.total, r.isMe && { color: colors.accentActive }]}>
                  {toParText(r.toPar)} · {r.holes >= 18 ? 'F' : `thru ${r.holes}`}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {!HAS_3D && !st?.over ? (
          <Pressable onPress={() => void openStoreForUpdate()} style={styles.update} accessibilityRole="button">
            <Text style={styles.updateText}>Putt-Putt is in 3D: update Hound to 1.3.0 to play ›</Text>
          </Pressable>
        ) : ready > 0 && st?.current != null ? (
          <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
            <Text style={styles.playText}>Play hole {st.current}</Text>
          </Pressable>
        ) : null}
      </Card>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 10 },
    title: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    green: { gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.14) },
    hole: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pos: { width: 24, textAlign: 'right', fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    total: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    update: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.12) },
    updateText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
  });
}
