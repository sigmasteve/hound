import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Avatar } from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { roundsReady, type ThreePtBoard, type ThreePtState } from '../challenges/threeptApi';
import { ordinal } from '../challenges/lanesApi';
import { HAS_3D } from '../health/nativeBuild';

// The 3-Point Contest (0382) on Today: the pinned challenge's view, kept
// simple: today's rounds and your best, your total and place, the top of the
// board, and Shoot (only on a build with 3D; older ones see Update on the
// game's screen).

export type PrimaryThreePt = { state: ThreePtState | null; board: ThreePtBoard | null };

export function threePtHeadline(name: string, f: PrimaryThreePt | null): string {
  const st = f?.state;
  const me = f?.board?.me ?? null;
  const ready = st && HAS_3D ? roundsReady(st) : 0;
  const todo = ready > 0 ? ` ${ready} ${ready === 1 ? 'round' : 'rounds'} to shoot today.` : '';
  if (st?.over) {
    const top = f?.board?.rows.find((r) => r.pos === 1);
    return top ? `${top.isMe ? 'You' : top.name} won ${name} with ${top.total.toLocaleString()}.` : `${name} is over.`;
  }
  if (me && me.rounds > 0) return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} with ${me.total.toLocaleString()}.${todo}`;
  return `Five racks, 60 seconds: ${name}.${todo}`;
}

export function ThreePtPreview({ name, f, sw, onOpen, onPlay }: { name: string; f: PrimaryThreePt | null; sw: string; onOpen: () => void; onPlay: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const st = f?.state ?? null;
  const b = f?.board ?? null;
  const ready = st && HAS_3D ? roundsReady(st) : 0;
  const top = (b?.rows ?? []).slice(0, 3);
  const meBelow = b?.me && !top.some((r) => r.isMe) ? b.me : null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        {st && st.joined ? (
          <View style={styles.field}>
            <Text style={styles.best}>{st.todayBest != null ? `Today’s best round: ${st.todayBest}` : 'No round yet today'}</Text>
            {!st.over ? (
              <Text style={styles.line}>
                {st.roundsDone} of {st.roundsTotal} {st.roundsTotal === 1 ? 'round' : 'rounds'} today
                {st.nextRoundAt != null ? ` · another at ${st.nextRoundAt.toLocaleString()} ${sw}` : ''}
              </Text>
            ) : null}
            <Text style={styles.line}>
              {st.total > 0 ? `${st.total.toLocaleString()} points` : 'No rounds yet'}
              {st.rank ? ` · ${ordinal(st.rank)} of ${st.players}` : ''}
            </Text>
          </View>
        ) : null}
        {b && top.some((r) => r.total > 0) ? (
          <View style={{ gap: 4 }}>
            {[...top, ...(meBelow ? [meBelow] : [])].map((r) => (
              <View key={r.userId} style={styles.row}>
                <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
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
            <Text style={styles.playText}>
              Shoot{ready > 1 ? ` · ${ready} rounds today` : ''}
            </Text>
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
    field: { gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.12) },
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
