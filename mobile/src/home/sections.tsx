import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { HeartbeatIcon, LightningIcon, PawPrintIcon, TrophyIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// A colour for each kind of section on Today (Steve, Dec 2026: "signify each
// section by a different color / indicator to visually indicate what it is";
// option B of the "Today: a colour for each kind of section" row on
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): your day (activity) green,
// Move points blue, your hound gold, your games purple. Each card gets a faint
// wash and edge in its colour, and its label a chip with the section's icon.
// Full colour only on the label and progress; orange stays the Play buttons'.

export type SectionKind = 'day' | 'move' | 'hound' | 'games';

// Lighter on dark, deeper on light so labels keep their contrast.
const DARK: Record<SectionKind, string> = { day: '#62d39b', move: '#5aa9ff', hound: '#f0b25a', games: '#a991ff' };
const LIGHT: Record<SectionKind, string> = { day: '#1f8a57', move: '#2a73c9', hound: '#a8741c', games: '#6b5bd6' };

export function sectionColor(kind: SectionKind, mode: string): string {
  return (mode === 'light' ? LIGHT : DARK)[kind];
}

// `color` mixed into `base` at `t` (0..1), both #rrggbb.
function mix(color: string, base: string, t: number): string {
  const c = color.replace('#', '');
  const b = base.replace('#', '');
  const ch = (i: number) => Math.round(parseInt(c.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t));
  return `#${[0, 2, 4].map((i) => ch(i).toString(16).padStart(2, '0')).join('')}`;
}

// The card's wash and edge.
export function sectionCard(kind: SectionKind, colors: Palette, mode: string, strength = 1): ViewStyle {
  const c = sectionColor(kind, mode);
  const base = /^#[0-9a-f]{6}$/i.test(colors.surface) ? colors.surface : mode === 'light' ? '#ffffff' : '#232532';
  return {
    backgroundColor: mix(c, base, (mode === 'light' ? 0.07 : 0.11) * strength),
    borderWidth: 1,
    borderColor: withAlpha(c, mode === 'light' ? 0.3 : 0.36),
  };
}

export function useSectionColor(kind: SectionKind): string {
  const { mode } = useTheme();
  return sectionColor(kind, mode);
}

const ICON = { day: HeartbeatIcon, move: LightningIcon, hound: PawPrintIcon, games: TrophyIcon } as const;

// The section's label: its icon in a chip and the words in its colour.
export function SectionLabel({ kind, text, style }: { kind: SectionKind; text: string; style?: ViewStyle }) {
  const { mode } = useTheme();
  const c = sectionColor(kind, mode);
  const Icon = ICON[kind];
  return (
    <View style={[s.row, style]}>
      <View style={[s.chip, { backgroundColor: withAlpha(c, 0.18) }]}>
        <Icon size={13} color={c} weight="fill" />
      </View>
      <Text style={[s.text, { color: c }]} numberOfLines={1}>
        {text.toUpperCase()}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  chip: { width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 12, letterSpacing: 0.8, fontFamily: font.heading, flexShrink: 1 },
});
