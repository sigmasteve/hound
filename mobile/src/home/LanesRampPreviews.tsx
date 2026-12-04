import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Avatar } from '../components/Avatar';
import { LaneArt } from '../components/lanes/LaneArt';
import { RampArt } from '../components/ramp/RampArt';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { framesReady, ordinal, type LanesBoard, type LanesState } from '../challenges/lanesApi';
import { ballsReady, type RampBoard, type RampState } from '../challenges/rampApi';

// Kennel Lanes (0313) and Ramp Roll (0314) on Today: the pinned
// challenge's own view (the lane, the arcade lane) and its line.

export type PrimaryLanes = { state: LanesState | null; board: LanesBoard | null };
export type PrimaryRamp = { state: RampState | null; board: RampBoard | null };

export function lanesHeadline(name: string, f: PrimaryLanes | null, sw = 'Move points'): string {
  const st = f?.state;
  const me = f?.board?.me ?? null;
  const ready = st ? framesReady(st) : 0;
  const todo = ready > 0 && st?.next.frame ? ` Frame ${st.next.frame} is up: ${ready} ${ready === 1 ? 'frame' : 'frames'} ready.` : '';
  if (st?.over) {
    const top = f?.board?.rows.find((r) => r.pos === 1);
    return top ? `${top.isMe ? 'You' : top.name} won ${name} with ${top.total.toLocaleString()} pins.` : `${name} is over.`;
  }
  if (me && me.total > 0) return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} with ${me.total.toLocaleString()} pins.${todo}`;
  return `Bowl today's game in ${name}: every 1,000 ${sw} opens another frame.${todo}`;
}

export function rampHeadline(name: string, f: PrimaryRamp | null, sw = 'Move points'): string {
  const st = f?.state;
  const me = f?.board?.me ?? null;
  const ready = st ? ballsReady(st) : 0;
  const todo = ready > 0 ? ` ${ready} ${ready === 1 ? 'ball' : 'balls'} to roll today.` : '';
  if (st?.over) {
    const top = f?.board?.rows.find((r) => r.pos === 1);
    return top ? `${top.isMe ? 'You' : top.name} won ${name} with ${top.total.toLocaleString()} points.` : `${name} is over.`;
  }
  if (me && me.total > 0) return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} with ${me.total.toLocaleString()} points.${todo}`;
  return `Roll your game in ${name}: every 1,500 ${sw} opens another.${todo}`;
}

type Row = { userId: string; pos: number; tied: boolean; isMe: boolean; name: string; initials: string; iconId: string | null; frameId: string | null; backgroundId: string | null; total: number };

function Rows({ rows, me, unit, styles, colors }: { rows: Row[]; me: Row | null; unit: string; styles: Styles; colors: Palette }) {
  const top = rows.slice(0, 5);
  const below = me && !top.some((r) => r.isMe) ? me : null;
  if (!top.some((r) => r.total > 0)) return null;
  return (
    <View style={{ gap: 4 }}>
      {[...top, ...(below ? [below] : [])].map((r) => (
        <View key={r.userId} style={styles.row}>
          <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
          <Avatar initials={r.initials} tint={r.isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
          <Text style={styles.name} numberOfLines={1}>
            {r.isMe ? 'You' : r.name}
          </Text>
          <Text style={[styles.total, r.isMe && { color: colors.accentActive }]}>
            {r.total.toLocaleString()} {unit}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function LanesPreview({ name, f, onOpen }: { name: string; f: PrimaryLanes | null; onOpen: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const st = f?.state ?? null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        <View style={styles.art} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && (
            <LaneArt
              w={w}
              h={150}
              board={20}
              standing={st?.next.standing ?? 1023}
              sponsor={st?.sponsor ? { name: st.sponsor.name, color: st.sponsor.color ?? '#f08a24' } : null}
              leader={st?.leader ?? null}
            />
          )}
        </View>
        {st && st.joined ? (
          <Text style={styles.line}>
            Today {st.game.score} · {st.framesOpen} of 10 frames open{st.rank ? ` · ${ordinal(st.rank)} of ${st.players}` : ''}
          </Text>
        ) : null}
        {f?.board && <Rows rows={f.board.rows} me={f.board.me} unit="pins" styles={styles} colors={colors} />}
      </Card>
    </Pressable>
  );
}

export function RampPreview({ name, f, onOpen }: { name: string; f: PrimaryRamp | null; onOpen: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const st = f?.state ?? null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${name}`}>
      <Card style={styles.card} elevated={false}>
        <Text style={styles.title}>{name}</Text>
        <View style={styles.art} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && <RampArt w={w} h={150} score={st?.todayScore ?? 0} ballNo={st?.next.ball ?? null} ball={{ lane: [0.5, 0.92] }} />}
        </View>
        {st && st.joined ? (
          <Text style={styles.line}>
            Best today {st.todayScore} · {st.gamesOpen} of 3 games open · {st.wallet.toLocaleString()} Paw Coins
          </Text>
        ) : null}
        {f?.board && <Rows rows={f.board.rows} me={f.board.me} unit="pts" styles={styles} colors={colors} />}
      </Card>
    </Pressable>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 10 },
    title: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    art: { height: 150, borderRadius: 12, overflow: 'hidden', backgroundColor: '#262638' },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pos: { width: 24, textAlign: 'right', fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    total: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
  });
}
