import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import { TextField } from './TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  DEFAULT_POWER_FILTER,
  addPowerUsers,
  filterLine,
  getPowerFilter,
  previewPowerUsers,
  type PowerFilter,
  type PowerPerson,
} from '../admin/powerUsers';

// Admin → Publish → a Global challenge → Add power users (0288): set the
// filter (in at least / at most this many Global challenges, active
// lately), see who matches, and add them all. The filter is saved for
// next time.
const ACTIVE_CHOICES: { label: string; days: number | null }[] = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: 'Any time', days: null },
];

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

export function PowerUsersPanel({ challengeId, challengeName, onAdded }: { challengeId: string; challengeName: string; onAdded: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [f, setF] = useState<PowerFilter | null>(null);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [preview, setPreview] = useState<{ count: number; people: PowerPerson[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    getPowerFilter()
      .catch(() => DEFAULT_POWER_FILTER)
      .then((x) => {
        setF(x);
        setMinText(String(x.minGlobals));
        setMaxText(x.maxGlobals == null ? '' : String(x.maxGlobals));
      });
  }, []);

  const min = parseInt(minText, 10);
  const max = maxText.trim() === '' ? null : parseInt(maxText, 10);
  const valid = Number.isInteger(min) && min >= 1 && min <= 500 && (max === null || (Number.isInteger(max) && max >= min && max <= 500));
  const filter: PowerFilter | null = f && valid ? { ...f, minGlobals: min, maxGlobals: max } : null;

  // Who matches, a moment after the numbers change.
  useEffect(() => {
    if (!filter) {
      setPreview(null);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(() => {
      previewPowerUsers(challengeId, filter)
        .then((p) => {
          if (n !== seq.current) return;
          setPreview(p);
          setError(null);
        })
        .catch((e) => {
          if (n !== seq.current) return;
          setPreview(null);
          setError(
            e instanceof Error && /admin_global_power/.test(e.message)
              ? 'Run 0288_global_power_users.sql to add power users.'
              : e instanceof Error
                ? e.message
                : 'Could not find them.',
          );
        });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId, filter?.minGlobals, filter?.maxGlobals, filter?.activeDays]);

  if (!f) return <ActivityIndicator color={colors.accent} />;

  const add = () => {
    if (!filter || !preview || preview.count === 0) return;
    Alert.alert(
      `Add ${preview.count} to ${challengeName}?`,
      `${filterLine(filter)}. They’re put in the challenge${filter.push ? ' and get a push' : ''}. Anyone can leave it from its page.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Add ${preview.count}`,
          onPress: async () => {
            setBusy(true);
            try {
              const r = await addPowerUsers(challengeId, filter);
              Alert.alert(
                'Added',
                `${r.added} added to ${challengeName}.${r.skipped ? ` ${r.skipped} couldn’t be (the game wouldn’t take them: full, not set up yet, or its own rule).` : ''}`,
              );
              onAdded();
            } catch (e) {
              Alert.alert('Couldn’t add them', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const people = preview ? (showAll ? preview.people : preview.people.slice(0, 8)) : [];
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Add power users</Text>
      <Text style={styles.note}>People who’ve been in a lot of Global challenges. Not anyone already in this one, and not banned accounts.</Text>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <TextField label="In at least (Globals)" value={minText} onChangeText={setMinText} keyboardType="number-pad" placeholder="5" maxLength={3} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="At most (blank: any)" value={maxText} onChangeText={setMaxText} keyboardType="number-pad" placeholder="No limit" maxLength={3} />
        </View>
      </View>
      <Text style={styles.label}>Active on Hound in the last</Text>
      <View style={styles.chips}>
        {ACTIVE_CHOICES.map((c) => {
          const on = f.activeDays === c.days;
          return (
            <Pressable
              key={c.label}
              onPress={() => setF({ ...f, activeDays: c.days })}
              style={[styles.chip, on && styles.chipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, on && { color: colors.accentActive }]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.label}>Send them a push</Text>
        <Switch value={f.push} onValueChange={(push) => setF({ ...f, push })} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
      </View>
      {!valid && <Text style={[styles.note, { color: colors.amber }]}>At least 1, and the most no fewer than the least.</Text>}
      {error && <Text style={[styles.note, { color: colors.amber }]}>{error}</Text>}
      {filter && !preview && !error && <ActivityIndicator color={colors.accent} />}
      {preview && (
        <>
          <Text style={styles.count}>
            {preview.count === 0 ? 'Nobody matches' : `${preview.count} ${preview.count === 1 ? 'person matches' : 'people match'}`}
          </Text>
          {people.map((p) => (
            <View key={p.id} style={styles.rowBetween}>
              <Text style={styles.person} numberOfLines={1}>
                {p.name}
                {p.username ? ` @${p.username}` : ''}
              </Text>
              <Text style={styles.note}>
                {p.globals} Globals · {ago(p.lastActiveAt)}
              </Text>
            </View>
          ))}
          {preview.people.length > 8 && !showAll && (
            <Pressable onPress={() => setShowAll(true)} hitSlop={6}>
              <Text style={styles.link}>Show {Math.min(preview.people.length, 50) - 8} more{preview.count > 50 ? ' (first 50)' : ''}</Text>
            </Pressable>
          )}
        </>
      )}
      <Button
        label={busy ? 'Adding…' : preview && preview.count > 0 ? `Add ${preview.count} to this challenge` : 'Add power users'}
        variant="primary"
        small
        disabled={busy || !preview || preview.count === 0}
        onPress={add}
      />
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    box: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: withAlpha(colors.text, 0.05) },
    title: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    label: { fontSize: 13, color: withAlpha(colors.text, 0.75) },
    row: { flexDirection: 'row', gap: 10 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: withAlpha(colors.accent, 0.22), borderColor: colors.accent },
    chipText: { fontSize: 13, color: colors.text, fontFamily: font.headingSemibold },
    count: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    person: { flex: 1, fontSize: 14, color: colors.text },
    link: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
  });
}
