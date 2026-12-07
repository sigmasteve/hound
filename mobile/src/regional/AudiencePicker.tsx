import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { audienceCount } from '../challenges/globalChallenges';
import { COUNTRIES, countryName, flagOf, REGIONS } from './countries';

// Who a Global (or a holiday theme) is for (0351; mock-up
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "Publish a Global"):
// Everyone, some countries, or a region (which adds its countries). An
// empty list is everyone. With `count`, how many people that reaches.
export function AudiencePicker({ value, onChange, count = true }: { value: string[]; onChange: (codes: string[]) => void; count?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [mode, setMode] = useState<'everyone' | 'countries' | 'regions'>(value.length ? 'countries' : 'everyone');
  const [all, setAll] = useState(false);
  const [reach, setReach] = useState<number | null>(null);

  useEffect(() => {
    if (!count || value.length === 0) {
      setReach(null);
      return;
    }
    const t = setTimeout(() => {
      audienceCount(value)
        .then(setReach)
        .catch(() => setReach(null));
    }, 400);
    return () => clearTimeout(t);
  }, [value.join(','), count]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  const addRegion = (codes: string[]) => {
    onChange([...new Set([...value, ...codes])]);
    setMode('countries');
  };
  const picks = (all ? COUNTRIES : COUNTRIES.slice(0, 16)).filter((c) => !value.includes(c.code));

  const chip = (label: string, on: boolean, onPress: () => void, key?: string) => (
    <Pressable key={key ?? label} onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.row}>
        {chip('Everyone', mode === 'everyone', () => {
          setMode('everyone');
          onChange([]);
        })}
        {chip('Countries', mode === 'countries', () => setMode('countries'))}
        {chip('Regions', mode === 'regions', () => setMode('regions'))}
      </View>
      {value.length > 0 && <View style={styles.row}>{value.map((c) => chip(`${flagOf(c)} ${countryName(c)} ✕`, true, () => toggle(c), `on-${c}`))}</View>}
      {mode === 'countries' && (
        <View style={styles.row}>
          {picks.map((c) => chip(`${flagOf(c.code)} ${c.name}`, false, () => toggle(c.code), c.code))}
          {!all && chip('More…', false, () => setAll(true), 'more')}
        </View>
      )}
      {mode === 'regions' && <View style={styles.row}>{REGIONS.map((r) => chip(r.name, false, () => addRegion(r.codes), r.id))}</View>}
      <Text style={styles.note}>
        {value.length === 0
          ? 'Everyone on Hound sees it.'
          : `Only people in ${value.length === 1 ? countryName(value[0]) : `these ${value.length} countries`} see it in Join, Try this and new users’ first games, and only they can join${reach != null ? `: ${reach.toLocaleString()} ${reach === 1 ? 'person' : 'people'} today` : ''}.`}
      </Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), backgroundColor: colors.surface },
    chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    chipTextOn: { color: '#fff' },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
  });
}
