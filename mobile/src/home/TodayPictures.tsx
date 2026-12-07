import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon, kindShort } from '../data/challengeIcons';
import type { ChallengeKind } from '../data/sampleData';

// Pictures for Today's Your challenges and Step rank tiles instead of
// sentences (Steve, Dec 2026: "the Today page has too many words"; option
// 3 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "it's cleaner since most
// people will be in at least 2-3 Global challenges").
//
// ChallengeIcons: each running challenge as its game's icon with your
// place under it ("3rd"), or its short name where there's no place to
// show (a game ranks on its own board, which Today doesn't read), and the
// short names in a line under them.
// StepNeighbors: the friends just above and below you on today's steps
// (my_step_neighbors, 0343), you highlighted.

export interface ChallengeIconItem {
  key: string;
  kind: ChallengeKind | null;
  name: string;
  // "3rd", or null.
  place: string | null;
}

// Your highlight: a deeper amber on Light, so it reads on white.
const youColor = (mode: string) => (mode === 'light' ? '#9a5a0a' : '#f0b866');

export function ChallengeIcons({ items, max }: { items: ChallengeIconItem[]; max: number }) {
  const { colors, mode } = useTheme();
  const YOU = youColor(mode);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.icons}>
        {shown.map((it) => {
          const Icon = kindIcon(it.kind);
          return (
            <View key={it.key} style={styles.iconCol} accessible accessibilityLabel={`${it.name}${it.place ? `, ${it.place}` : ''}`}>
              <View style={styles.circle}>
                <Icon size={18} color={colors.text} weight="bold" />
              </View>
              <Text style={[styles.place, it.place ? { color: YOU } : null]} numberOfLines={1}>
                {it.place ?? kindShort(it.kind, it.name)}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.foot} numberOfLines={1}>
        {shown.map((it) => kindShort(it.kind, it.name)).join(' · ')}
        {more > 0 ? ` · +${more}` : ''}
      </Text>
    </View>
  );
}

export interface StepNeighbor {
  place: number;
  name: string;
  initials: string;
  steps: number;
  me: boolean;
}

export function StepNeighbors({ rows }: { rows: StepNeighbor[] }) {
  const { colors, mode } = useTheme();
  const YOU = youColor(mode);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: 5 }}>
      {rows.map((r) => (
        <View key={`${r.place}-${r.name}`} style={styles.who} accessible accessibilityLabel={`${r.name}, ${r.steps.toLocaleString()} steps and Move points`}>
          <View style={[styles.face, r.me && { backgroundColor: YOU }]}>
            <Text style={[styles.faceText, r.me && { color: mode === 'light' ? '#ffffff' : '#1b1d29' }]}>{(r.me ? 'Me' : r.initials || r.name.slice(0, 1)).slice(0, 2)}</Text>
          </View>
          <Text style={[styles.whoName, r.me && { color: YOU, fontFamily: font.headingSemibold }]} numberOfLines={1}>
            {r.name}
          </Text>
          <Text style={[styles.whoSteps, r.me && { color: YOU, fontFamily: font.headingSemibold }]}>{r.steps.toLocaleString()}</Text>
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    icons: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
    iconCol: { alignItems: 'center', gap: 3, minWidth: 40 },
    circle: { width: 36, height: 36, borderRadius: 18, backgroundColor: withAlpha(colors.text, 0.08), alignItems: 'center', justifyContent: 'center' },
    place: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    foot: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    face: { width: 18, height: 18, borderRadius: 9, backgroundColor: withAlpha(colors.text, 0.12), alignItems: 'center', justifyContent: 'center' },
    faceText: { fontSize: 8.5, fontFamily: font.headingSemibold, color: colors.text },
    whoName: { flex: 1, fontSize: 12.5, color: colors.text },
    whoSteps: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
  });
}
