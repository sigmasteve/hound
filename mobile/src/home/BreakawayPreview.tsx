import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Avatar } from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { runsReady, type BkBoard, type BkState } from '../challenges/breakawayApi';
import { ordinal } from '../challenges/lanesApi';
import { bkBestLine, bkTodayLine } from '../components/BreakawayCard';

// Breakaway (0334) on Today: the pinned challenge's line, kept simple:
// today's runs and best, your total and place, the top of the board, and
// Run. It plays on every build (3D on 1.3.0, 2D before), so no update line.

export type PrimaryBreakaway = { state: BkState | null; board: BkBoard | null };

export function breakawayHeadline(name: string, f: PrimaryBreakaway | null, sw = 'Move points'): string {
  const st = f?.state;
  const me = f?.board?.me ?? null;
  const ready = st ? runsReady(st) : 0;
  const todo = ready > 0 ? ` ${ready} ${ready === 1 ? 'run' : 'runs'} left today.` : '';
  if (st?.over) {
    const top = f?.board?.rows.find((r) => r.pos === 1);
    return top ? `${top.isMe ? 'You' : top.name} won ${name} with ${top.total.toLocaleString()}.` : `${name} is over.`;
  }
  if (me && me.runs > 0) return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} with ${me.total.toLocaleString()}.${todo}`;
  return `Run back the kickoff in ${name}: more ${sw}, more runs and more juice.${todo}`;
}

export function BreakawayPreview({ name, f, sw, onOpen, onPlay }: { name: string; f: PrimaryBreakaway | null; sw: string; onOpen: () => void; onPlay: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const st = f?.state ?? null;
  const b = f?.board ?? null;
  const ready = st ? runsReady(st) : 0;
  const top = (b?.rows ?? []).slice(0, 3);
  const meBelow = b?.me && !top.some((r) => r.isMe) ? b.me : null;
  const best = st ? bkBestLine(st) : null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        {st && st.joined ? (
          <View style={styles.field}>
            {!st.over ? <Text style={styles.line}>{bkTodayLine(st, sw)}</Text> : null}
            {best && !st.over ? <Text style={styles.best}>{best}</Text> : null}
            <Text style={styles.line}>
              {st.total > 0 ? `${st.total.toLocaleString()} points` : 'No runs yet'}
              {st.rank ? ` · ${ordinal(st.rank)} of ${st.players}` : ''}
              {st.tds > 0 ? ` · ${st.tds} TD` : ''}
            </Text>
          </View>
        ) : null}
        {b && top.some((r) => r.total > 0) ? (
          <View style={{ gap: 4 }}>
            {[...top, ...(meBelow ? [meBelow] : [])].map((r) => (
              <View key={r.userId} style={styles.row}>
                <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
                <Avatar initials={r.initials} tint={r.isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
                <Text style={styles.name} numberOfLines={1}>
                  {r.isMe ? 'You' : r.name}
                </Text>
                <Text style={[styles.total, r.isMe && { color: colors.accentActive }]}>{r.total.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {ready > 0 ? (
          <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
            <Text style={styles.playText}>Run{ready > 1 ? ` · ${ready} left today` : ''}</Text>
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
    field: { gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.14) },
    best: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pos: { width: 24, textAlign: 'right', fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    total: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
