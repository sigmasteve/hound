import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import type { ChallengeKind } from '../data/sampleData';
import { dayOf, type YardGlobal } from './yardGlobals';

// A tap on the On Today Global's prop when you aren't in it (0448, FG4): what
// it is in a few words, who's playing, and Join. One you're in opens straight
// away instead, with no sheet. With two slots to try, the other one is a row
// at the bottom ("Also try"), so slot 2 is one tap away (TS1-TS5, Y2).
export function GlobalYardSheet({
  g,
  slot,
  next,
  onNext,
  onJoin,
  onSee,
  onClose,
}: {
  g: YardGlobal;
  // Its place among the slots to try ("Try this · 1 of 2"); of 0 when not one.
  slot?: { n: number; of: number };
  // The other slot to try, if any, and what tapping it does.
  next?: YardGlobal | null;
  onNext?: (n: YardGlobal) => void;
  // Resolves true once joined (then the challenge opens).
  onJoin: () => Promise<boolean>;
  onSee: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const Icon = kindIcon(g.kind as ChallengeKind);
  const { day, days } = dayOf(g);
  const friends =
    g.friendsN === 0
      ? null
      : g.friendsN <= g.friends.length
        ? `${g.friends.join(', ')} ${g.friendsN === 1 ? 'is' : 'are'} in`
        : `${g.friends.slice(0, 2).join(', ')} and ${g.friendsN - 2} more friends are in`;

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.icon}>
              <Icon size={24} color="#7a5cc7" weight="fill" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.kicker}>
                {slot && slot.n > 0 ? (slot.of > 1 ? `TRY THIS · ${slot.n} OF ${slot.of}` : 'TRY THIS') : 'GLOBAL CHALLENGE'}
              </Text>
              <Text style={styles.title} numberOfLines={2}>
                {g.name}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
            </Pressable>
          </View>
          <View style={styles.facts}>
            <Fact big={`Day ${day}`} small={`of ${days}`} styles={styles} />
            <Fact big={g.players.toLocaleString()} small={g.players === 1 ? 'player' : 'players'} styles={styles} />
          </View>
          {friends ? <Text style={styles.friends}>{friends}</Text> : null}
          {g.canJoin ? (
            <Button
              label={busy ? 'Joining…' : 'Join'}
              variant="primary"
              block
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await onJoin();
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : (
            <Text style={styles.friends}>Joining has closed for this one.</Text>
          )}
          <Button label="See the challenge" variant="secondary" block onPress={onSee} />
          {next && onNext ? (
            <Pressable
              onPress={() => onNext(next)}
              style={styles.next}
              accessibilityRole="button"
              accessibilityLabel={`Also try ${next.name}`}
            >
              <NextIcon kind={next.kind} />
              <View style={{ flex: 1 }}>
                <Text style={styles.nextKicker}>ALSO TRY</Text>
                <Text style={styles.nextName} numberOfLines={1}>
                  {next.name}
                </Text>
              </View>
              <CaretRightIcon size={16} color={withAlpha(colors.text, 0.5)} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function NextIcon({ kind }: { kind: string }) {
  const Icon = kindIcon(kind as ChallengeKind);
  return <Icon size={20} color="#7a5cc7" weight="fill" />;
}

function Fact({ big, small, styles }: { big: string; small: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factBig}>{big}</Text>
      <Text style={styles.factSmall}>{small}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 36, gap: 12 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    icon: { width: 46, height: 46, borderRadius: 14, backgroundColor: withAlpha('#7a5cc7', 0.12), alignItems: 'center', justifyContent: 'center' },
    kicker: { fontSize: 10, letterSpacing: 0.8, fontFamily: font.headingSemibold, color: '#7a5cc7' },
    title: { fontFamily: font.headingSemibold, fontSize: 19, color: colors.text },
    facts: { flexDirection: 'row', gap: 10 },
    fact: { flex: 1, padding: 12, borderRadius: 14, backgroundColor: withAlpha(colors.text, 0.05) },
    factBig: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    factSmall: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    friends: { fontSize: 14, color: withAlpha(colors.text, 0.75) },
    next: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: withAlpha('#7a5cc7', 0.1) },
    nextKicker: { fontSize: 10, letterSpacing: 0.8, fontFamily: font.headingSemibold, color: '#7a5cc7' },
    nextName: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
  });
}
