import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { CheckIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { PawFlame, STREAK_ORANGE } from './PawFlame';
import { freezeEarnLine } from './HoundStreakSheet';
import { noteHoundStreak, streakShare, type HoundStreak } from './houndStreakApi';
import { ShareSheet } from '../share/ShareSheet';

// Today's one pop-up for the Hound streak: a stop reached (HS4), or, once, the
// launch (HS5): where your streak starts, counted back, and what changed.

function sinceText(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const STOP_LINES: Record<number, string> = {
  3: 'Three days in a row. That’s how habits start.',
  7: 'A whole week of showing up.',
  14: 'Two weeks straight. You’re a regular now.',
  30: 'A month of showing up.',
  50: 'Fifty days. That’s rare.',
  100: 'A hundred days. Legendary.',
  365: 'A whole year, every single day.',
};

export function HoundStreakMoment({
  s,
  kind,
  houndName,
  onClose,
}: {
  s: HoundStreak;
  kind: 'stop' | 'launch';
  houndName: string;
  onClose: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const ink = mode === 'dark' ? '#161826' : '#ffffff';
  const [sharing, setSharing] = useState(false);

  if (kind === 'stop' && s.moment) {
    const m = s.moment;
    return (
      <Modal transparent animationType="fade" visible onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <View style={[styles.card, { alignItems: 'center' }]}>
            <PawFlame size={110} solid glow ink={ink} />
            <Text style={styles.huge}>{m.stop} days</Text>
            <Text style={[styles.body, { textAlign: 'center' }]}>
              {STOP_LINES[m.stop] ?? `${m.stop} days in a row.`} {houndName} is proud of you.
            </Text>
            {m.bones > 0 && (
              <View style={styles.chip}>
                <Text style={[styles.chipText, { color: colors.amber }]}>+{m.bones.toLocaleString()} Bones</Text>
              </View>
            )}
            <Text style={styles.small}>
              Next stop: {s.nextStop.days} days{s.nextStop.bones > 0 ? ` · ${s.nextStop.bones.toLocaleString()} Bones` : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
              <Pressable
                style={[styles.primary, styles.secondary]}
                onPress={() => {
                  noteHoundStreak('share');
                  setSharing(true);
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.primaryText, { color: colors.text }]}>Share</Text>
              </Pressable>
              <Pressable style={[styles.primary, { flex: 1 }]} onPress={onClose} accessibilityRole="button">
                <Text style={styles.primaryText}>Nice</Text>
              </Pressable>
            </View>
          </View>
        </View>
        {sharing && <ShareSheet content={streakShare(s)} onClose={() => setSharing(false)} />}
      </Modal>
    );
  }

  const from = s.launch?.from ?? 0;
  const lines = [
    `Any one a day keeps it: ${s.moveFloor.toLocaleString()} Move points, a fast, or a turn in a game.`,
    s.freezes > 0
      ? `You start with ${s.freezes} ${s.freezes === 1 ? 'freeze' : 'freezes'} (your Streak Shields). A missed day uses one by itself. ${freezeEarnLine(s)}`
      : `Freezes save a missed day by themselves. ${freezeEarnLine(s)}`,
    'Your fasting streak and pair streaks stay just as they are.',
  ];
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.newPill}>
            <Text style={styles.newText}>New</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <PawFlame size={56} solid glow ink={ink} />
            <Text style={[styles.title, { flex: 1 }]}>{from > 0 ? `You’re on a ${s.streak}-day streak` : 'Your Hound streak starts today'}</Text>
          </View>
          <Text style={styles.body}>
            {from > 0 && s.launch
              ? `We counted back: you’ve shown up every day since ${sinceText(s.launch.since)}. From today Hound keeps one streak for all of it, in the top bar.`
              : 'From today Hound keeps one streak for everything you do, in the top bar. Tap it any time.'}
          </Text>
          {lines.map((l) => (
            <View key={l} style={{ flexDirection: 'row', gap: 10 }}>
              <CheckIcon size={16} color={colors.green} weight="bold" style={{ marginTop: 2 }} />
              <Text style={[styles.body, { flex: 1, fontSize: 13.5 }]}>{l}</Text>
            </View>
          ))}
          <Pressable style={styles.primary} onPress={onClose} accessibilityRole="button">
            <Text style={styles.primaryText}>Got it</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 22 },
    card: { backgroundColor: colors.surface, borderRadius: 24, padding: 22, gap: 12, borderWidth: 1, borderColor: withAlpha(STREAK_ORANGE, 0.35) },
    huge: { fontFamily: font.headingSemibold, fontSize: 42, color: colors.text },
    title: { fontFamily: font.headingSemibold, fontSize: 23, lineHeight: 28, color: colors.text },
    body: { fontSize: 14.5, lineHeight: 20, color: withAlpha(colors.text, 0.85) },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: withAlpha(colors.amber, 0.16) },
    chipText: { fontFamily: font.headingSemibold, fontSize: 15 },
    newPill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: withAlpha(colors.accent, 0.18) },
    newText: { fontSize: 11, fontFamily: font.headingSemibold, color: colors.accent },
    primary: { alignSelf: 'stretch', height: 46, borderRadius: 23, backgroundColor: STREAK_ORANGE, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
    secondary: { flex: 1, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: withAlpha(STREAK_ORANGE, 0.6) },
    primaryText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#2a1200' },
  });
}
