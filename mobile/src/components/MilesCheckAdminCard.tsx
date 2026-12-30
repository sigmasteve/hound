import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { AdminUserSummary } from '../admin/adminApi';
import type { PersonPill } from '../admin/personPage';
import { getUserSummary } from '../admin/personPage';
import { decideMilesDay, getMilesCheck, setMilesCheck, type MilesCheckOverview, type MilesDay, type MilesRule } from '../admin/milesCheck';

// Admin → Overview → Games → Miles checks (0526): a day's phone miles count
// up to what its steps and workouts explain. The days that were cut, or that
// count more than the flag, with Count it all / Steps only.

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const mi = (n: number) => `${n.toLocaleString(undefined, { maximumFractionDigits: 1 })} mi`;

export function MilesCheckAdminCard({
  onChanged,
  onOpenUser,
}: {
  onChanged?: (o: MilesCheckOverview) => void;
  // A name opens their page on its Flags pill (0529).
  onOpenUser?: (u: AdminUserSummary, pill?: PersonPill) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<MilesCheckOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getMilesCheck()
      .then((o) => {
        setData(o);
        setError(null);
        changed.current?.(o);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load the miles checks.'));
  }, []);
  useFocusEffect(load);

  const save = (key: string, run: () => Promise<void>) => {
    setBusy(key);
    run()
      .then(load)
      .catch((e) => Alert.alert('Miles checks', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setBusy(null));
  };

  const decide = (d: MilesDay, rule: MilesRule) => save(`${d.challengeId}${d.userId}${d.day}`, () => decideMilesDay(d, rule));

  const step = (label: string, value: number, by: number, min: number, max: number, field: 'stepsPerMile' | 'flagMi' | 'maxMph') => (
    <View style={styles.numRow}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      {[-by, by].map((d) => (
        <Pressable
          key={d}
          onPress={() => save(field, () => setMilesCheck({ [field]: Math.min(max, Math.max(min, value + d)) }))}
          disabled={busy !== null}
          style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`${d < 0 ? 'Less' : 'More'}: ${label}`}
        >
          <Text style={styles.btnText}>{d < 0 ? '−' : '+'}</Text>
        </Pressable>
      ))}
      <Text style={[styles.value, { minWidth: 58, textAlign: 'right' }]}>{value.toLocaleString()}</Text>
    </View>
  );

  const row = (d: MilesDay) => {
    const key = `${d.challengeId}${d.userId}${d.day}`;
    const btn = (label: string, rule: MilesRule, solid: boolean) => (
      <Pressable
        key={label}
        onPress={() => decide(d, rule)}
        disabled={busy === key}
        style={({ pressed }) => [styles.btn, solid ? { backgroundColor: colors.accent } : styles.btnQuiet, (pressed || busy === key) && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${d.name}, ${dayLabel(d.day)}`}
      >
        <Text style={[styles.btnText, { color: solid ? '#fff' : colors.text }]}>{label}</Text>
      </Pressable>
    );
    return (
      <View key={key} style={styles.row}>
        <Pressable
          onPress={() => getUserSummary(d.userId).then((u) => u && onOpenUser?.(u, 'flags'))}
          disabled={!onOpenUser}
          accessibilityRole="button"
          accessibilityLabel={`Open ${d.name}'s page`}
        >
          <Text style={[styles.value, onOpenUser && { color: colors.accent }]} numberOfLines={1}>
            {d.name}
            {d.isTest ? ' · test' : ''}
            {onOpenUser ? ' ›' : ''}
          </Text>
        </Pressable>
        <Text style={styles.label} numberOfLines={1}>
          {d.challenge} · {dayLabel(d.day)}
        </Text>
        <View style={styles.bars}>
          <Text style={styles.big}>{mi(d.sentMi)}</Text>
          <Text style={styles.label}>sent</Text>
          <Text style={styles.arrow}>→</Text>
          <Text style={[styles.big, { color: d.countedMi < d.sentMi - 0.05 ? colors.amber : colors.text }]}>{mi(d.countedMi)}</Text>
          <Text style={styles.label}>counts</Text>
        </View>
        <Text style={styles.label}>
          {d.steps.toLocaleString()} steps ({mi(d.stepsMi)}){d.workoutMi > 0 ? ` + workouts ${mi(d.workoutMi)}` : ' · no workout with miles'}
          {d.kind === 'big' && d.countedMi >= d.sentMi - 0.05 ? ' · explained, but a big day' : ''}
          {d.kind === 'nosteps' ? ' · no steps on file, so it counts until you decide' : ''}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {d.decided ? (
            <>
              <Text style={[styles.label, { alignSelf: 'center' }]}>{d.decided === 'all' ? 'Counting it all' : 'Steps only'}</Text>
              {btn('Back to automatic', null, false)}
            </>
          ) : (
            <>
              {btn('Count it all', 'all', false)}
              {btn('Steps only', 'steps', d.kind === 'big')}
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[text.h4, { flex: 1 }]}>Miles checks</Text>
        {data ? (
          <Switch
            value={data.enabled}
            onValueChange={(v) => save('enabled', () => setMilesCheck({ enabled: v }))}
            disabled={busy !== null}
            trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
          />
        ) : null}
      </View>
      <Text style={styles.footNote}>
        A day&rsquo;s miles from the phone count up to what its steps (at a long stride) and its workouts from Health or Hound explain. Miles typed
        into Hound (Add miles) are left alone. Days that were cut, or that count more than the flag, are listed here.
      </Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.stats}>
            <Stat n={data.open} label="to look at" styles={styles} />
            <Stat n={data.people7d} label="people, 7 days" styles={styles} />
            <Stat n={Math.round(data.milesCut7d)} label="mi held back" styles={styles} />
          </View>
          {step('Steps a mile (longest stride)', data.stepsPerMile, 100, 800, 3000, 'stepsPerMile')}
          {step('Flag days over (mi)', data.flagMi, 5, 10, 150, 'flagMi')}
          {step('A workout’s top speed (mph)', data.maxMph, 2, 10, 60, 'maxMph')}
          {data.days.length === 0 ? <Text style={styles.footNote}>Nothing to look at.</Text> : data.days.map(row)}
        </>
      )}
    </Card>
  );
}

function Stat({ n, label, styles }: { n: number; label: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.big}>{n.toLocaleString()}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    stats: { flexDirection: 'row', gap: 10 },
    numRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    row: { gap: 6, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    bars: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    arrow: { fontSize: 15, color: withAlpha(colors.text, 0.5) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    big: { fontFamily: font.heading, fontSize: 18, color: colors.text },
    btn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    btnQuiet: { borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    stepBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    btnText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
  });
}
