import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon, FireIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { onAppSynced } from '../challenges/appSync';
import { SectionHead, sectionCard, sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import { PairRing } from './PairStreaksScreen';
import { cachedPairs, firstName, getPairs, onPairs, pairLine, pct, type Pair, type PairState } from './pairsApi';

// Pair streaks on Today (0439; Back1 on the design canvas), under Your day,
// only once you're in one. It opens and closes like Today's other sections:
// closed, one line ("You & Sam 🔥 12 · Sam's done. Your turn") and a red
// count when a friend is done and you aren't. Invites to pair up are in
// Needs you.

const urgency = (p: Pair) => (p.them.done && !p.me.done ? 0 : !p.me.done ? 1 : 2);

export function PairToday({ onOpen, open = true, onToggle }: { onOpen: () => void; open?: boolean; onToggle?: () => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const green = sectionColor('day', mode);
  const [state, setState] = useState<PairState | null>(cachedPairs());

  useEffect(() => {
    const load = () => getPairs().catch(() => {});
    load();
    const off1 = onPairs(setState);
    const off2 = onAppSynced(load);
    return () => {
      off1();
      off2();
    };
  }, []);

  const pairs = (state?.pairs ?? []).filter((p) => p.status === 'active').sort((a, b) => urgency(a) - urgency(b) || b.streak - a.streak);
  if (!pairs.length) return null;
  const top = pairs[0];
  const turns = pairs.filter((p) => p.them.done && !p.me.done).length;
  const label = pairs.length > 1 ? `Pair streaks · ${pairs.length}` : 'Pair streak';
  // Short, so it fits beside the label on one line (the full line is inside).
  const state = top.me.done && top.them.done ? 'both done' : top.them.done ? 'your turn' : top.me.done ? 'waiting' : `you ${pct(top.me)}%`;
  const summary = `${firstName(top.friend.name)} 🔥 ${top.streak} · ${state}`;

  if (onToggle && !open) {
    return (
      <View style={[styles.card, sectionCard('day', colors, mode)]}>
        <SectionHead kind="day" text={label} open={false} onToggle={onToggle} summary={summary} summaryColor={turns ? ACT_ORANGE : undefined} badge={turns || undefined} />
      </View>
    );
  }

  return (
    <View style={[styles.card, sectionCard('day', colors, mode)]}>
      {onToggle ? <SectionHead kind="day" text={label} open onToggle={onToggle} /> : null}
      {pairs.slice(0, 3).map((p, i) => {
        const turn = p.them.done && !p.me.done;
        return (
          <Pressable key={p.id} onPress={onOpen} style={[styles.row, i > 0 && styles.rowLine]} accessibilityRole="button" accessibilityLabel={`You and ${p.friend.name}, ${p.streak} days. ${pairLine(p)}`}>
            <PairRing initials={p.friend.initials} frac={pct(p.them) / 100} done={p.them.done} color={green} size={42} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={styles.name}>You & {firstName(p.friend.name)}</Text>
                <FireIcon size={14} color={ACT_ORANGE} weight="fill" />
                <Text style={styles.name}>{p.streak}</Text>
              </View>
              <Text style={[styles.line, turn && { color: ACT_ORANGE, fontFamily: font.headingSemibold }]} numberOfLines={1}>
                {pairLine(p)}
              </Text>
            </View>
            <PairRing initials="You" frac={pct(p.me) / 100} done={p.me.done} color={ACT_ORANGE} size={42} />
            <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
          </Pressable>
        );
      })}
      {pairs.length > 3 && (
        <Pressable onPress={onOpen} hitSlop={6} accessibilityRole="button">
          <Text style={styles.more}>+{pairs.length - 3} more ›</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    name: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    line: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    more: { fontSize: 13, color: withAlpha(colors.text, 0.7), fontFamily: font.headingSemibold, paddingVertical: 4 },
  });
}
