import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { color as C, font, withAlpha, type Palette } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import { ordinal, seenLeagueMoment, tierOf, type LeagueMoment as Moment } from './leaguesApi';

// The week's end as a moment (Back4 on the design canvas): moving up,
// staying or moving down, once, over Today on the first open after the week
// settles (one pop-up an open), or at the top of the League screen. Moving
// down is gentle.

export function momentTitle(m: Moment): string {
  const next = tierOf(m.nextTier).name;
  if (m.result === 'up') return `You're moving up to ${next}`;
  if (m.result === 'down') return `${next} next week`;
  if (m.held) return `You earned ${tierOf(m.tier + 1).name}`;
  return `You're staying in ${next}`;
}

export function momentLine(m: Moment): string {
  const was = tierOf(m.tier).name;
  if (m.total <= 0) return `No Move points in ${was} last week. A new week, a new league.`;
  const base = `${ordinal(m.place)} of ${m.people} in ${was} with ${m.total.toLocaleString()} Move points.`;
  if (m.result === 'down') return `${base} Your hound believes in you.`;
  if (m.held)
    return `${base} ${tierOf(m.tier + 1).name} opens when ${m.held.need} have earned it (${m.held.have} so far). You'll move up the week it does.`;
  return base;
}

export function LeagueMomentBody({ m, onSee, onClose }: { m: Moment; onSee?: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const from = tierOf(m.tier);
  const to = tierOf(m.nextTier);
  const [card, setCard] = useState<ShareContent | null>(null);
  // Hound's picture card (ShareSheet), opened over this moment.
  const share = () =>
    setCard({
      kind: 'moment',
      eyebrow: `LEAGUE · WEEK ${m.weekNo}`,
      emoji: to.emoji,
      title: momentTitle(m),
      sub: `${ordinal(m.place)} of ${m.people} in ${from.name}`,
      stats: [
        { v: m.total.toLocaleString(), l: 'Move points' },
        ...(m.bones > 0 ? [{ v: `+${m.bones.toLocaleString()}`, l: 'Bones', color: C.gold }] : []),
      ],
      celebrate: m.result === 'up' || m.place <= 3,
      line:
        m.result === 'up'
          ? `I'm moving up to ${to.name} on Hound ${to.emoji} ${m.total.toLocaleString()} Move points last week.`
          : `${ordinal(m.place)} in my ${from.name} league on Hound this week ${from.emoji}`,
    });
  return (
    <View style={[styles.card, { borderColor: withAlpha(to.color, 0.6) }]}>
      <Text style={styles.kicker}>WEEK {m.weekNo} · {m.result === 'up' ? 'MOVING UP' : m.result === 'down' ? 'NEW LEAGUE' : 'STAYING'}</Text>
      <Text style={styles.emoji} accessibilityElementsHidden>
        {m.result === 'stay' ? to.emoji : `${from.emoji} → ${to.emoji}`}
      </Text>
      <Text style={styles.title}>{momentTitle(m)}</Text>
      <Text style={styles.line}>{momentLine(m)}</Text>
      {m.bones > 0 && <Text style={styles.bones}>+{m.bones.toLocaleString()} Bones</Text>}
      <View style={styles.buttons}>
        {m.result !== 'down' && m.total > 0 && (
          <Pressable onPress={share} style={[styles.btn, styles.btnSoft]} accessibilityRole="button">
            <Text style={[styles.btnText, { color: colors.text }]}>Share</Text>
          </Pressable>
        )}
        <Pressable onPress={onSee ?? onClose} style={[styles.btn, { backgroundColor: ACT_ORANGE }]} accessibilityRole="button">
          <Text style={[styles.btnText, { color: '#fff' }]}>{onSee ? `See ${to.name}` : 'Got it'}</Text>
        </Pressable>
      </View>
      {card && (
        <ShareSheet
          content={card}
          onClose={() => setCard(null)}
          onShared={() => seenLeagueMoment(m.week, true).catch(() => {})}
        />
      )}
    </View>
  );
}

export function LeagueMomentModal({ m, onSee, onClose }: { m: Moment | null; onSee: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  if (!m) return null;
  const close = () => {
    seenLeagueMoment(m.week).catch(() => {});
    onClose();
  };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: withAlpha('#000000', 0.55), justifyContent: 'center', padding: 22 }} onPress={close} accessibilityLabel="Close">
        <Pressable onPress={() => {}} style={{ backgroundColor: colors.surface, borderRadius: 24 }}>
          <LeagueMomentBody
            m={m}
            onClose={close}
            onSee={() => {
              seenLeagueMoment(m.week).catch(() => {});
              onSee();
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 24, borderWidth: 2, padding: 20, gap: 8, alignItems: 'center', backgroundColor: colors.surface },
    kicker: { fontSize: 11.5, letterSpacing: 1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    emoji: { fontSize: 40, lineHeight: 50 },
    title: { fontSize: 22, lineHeight: 28, fontFamily: font.heading, color: colors.text, textAlign: 'center' },
    line: { fontSize: 14.5, lineHeight: 20, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
    bones: { fontSize: 17, fontFamily: font.heading, color: '#c98a12' },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' },
    btn: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    btnSoft: { backgroundColor: withAlpha(colors.text, 0.08) },
    btnText: { fontSize: 16, fontFamily: font.heading },
  });
}
