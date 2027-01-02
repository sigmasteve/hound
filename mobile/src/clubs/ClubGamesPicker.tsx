import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { CheckIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { kindIcon } from '../data/challengeIcons';
import { CLUB_KINDS } from './clubsApi';
import type { ChallengeKind } from '../challenges/types';

// "The club's games" (0386): pick up to 8 of the games a club can host. They
// head the club's page, anyone in it can start one, and the first sets the
// club's badge. A search narrows the list; the picked ones come first.

export const MAX_CLUB_GAMES = 8;

export const clubGameName = (k: ChallengeKind) => CHALLENGE_TYPES.find((t) => t.id === k)?.name ?? k;

export function ClubGamesPicker({ value, onChange }: { value: ChallengeKind[]; onChange: (v: ChallengeKind[]) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const words = q.trim().toLowerCase();
    const all = CLUB_KINDS.filter((k) => !words || clubGameName(k).toLowerCase().includes(words));
    return [...value.filter((k) => all.includes(k)), ...all.filter((k) => !value.includes(k))];
  }, [q, value]);
  const toggle = (k: ChallengeKind) => {
    if (value.includes(k)) onChange(value.filter((x) => x !== k));
    else if (value.length < MAX_CLUB_GAMES) onChange([...value, k]);
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <Text style={styles.label}>Games on the club&rsquo;s page</Text>
        <Text style={styles.small}>{value.length > 0 ? `${value.length} picked · optional` : 'Optional'}</Text>
      </View>
      <Text style={styles.small}>Ticking a game only lists it there. To play it, tap Start on the club&rsquo;s page.</Text>
      <TextInput value={q} onChangeText={setQ} placeholder="Search games" placeholderTextColor={withAlpha(colors.text, 0.45)} style={styles.search} accessibilityLabel="Search games" />
      <View style={styles.grid}>
        {list.map((k) => {
          const on = value.includes(k);
          const Icon = kindIcon(k);
          return (
            <Pressable
              key={k}
              onPress={() => toggle(k)}
              style={[styles.cell, on && styles.cellOn, !on && value.length >= MAX_CLUB_GAMES && { opacity: 0.45 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={clubGameName(k)}
            >
              <View style={[styles.icon, { backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.12) }]}>
                <Icon size={16} color={on ? '#fff' : colors.text} weight="fill" />
              </View>
              {/* The whole name, on as many lines as it takes: a new player
                  needs to read it (Steve, Dec 2026). */}
              <Text style={styles.name}>{clubGameName(k)}</Text>
              <View style={[styles.box, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}>{on && <CheckIcon size={12} color="#fff" weight="bold" />}</View>
            </Pressable>
          );
        })}
      </View>
      {value.length >= MAX_CLUB_GAMES && <Text style={styles.small}>That&rsquo;s {MAX_CLUB_GAMES}: untick one to pick another.</Text>}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    label: { fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    search: { minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.divider, paddingHorizontal: 10, color: colors.text, fontSize: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    cell: { width: '48.8%', flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, borderWidth: 1.5, borderColor: colors.divider },
    cellOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    icon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    name: { flex: 1, fontSize: 13, lineHeight: 16, fontFamily: font.headingSemibold, color: colors.text },
    box: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.3), alignItems: 'center', justifyContent: 'center' },
  });
}
