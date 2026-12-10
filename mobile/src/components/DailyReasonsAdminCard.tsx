import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getDailyReasonsOverview, PUSH_KIND_LABEL, setDailyReasons, type DailyReasonsOverview } from '../rank/moveBoardApi';

// Daily reasons to open Hound (0359; Steve, Dec 2026: "give me the option
// to enable their use on the admin screen, under the publish tab"). In
// Publish (`editable`): a switch for each part and the check-in's Bones;
// in Overview → Status: the numbers (check-ins, passes, pushes sent and
// opened). Test accounts left out.

type SwitchKey = 'checkinOn' | 'passedPushOn' | 'morningPushOn' | 'trailPushOn';

const SWITCHES: { key: SwitchKey; title: string; sub: string; needsCheckin?: boolean }[] = [
  {
    key: 'checkinOn',
    title: 'Move board check-in on Today',
    sub: 'Each morning a card above Your day: yesterday’s place and Collect (the daily bonus plus Bones for the place). Then today’s board under Your day: the gap to the next place and who passed you. While it’s on, the daily bonus waits for Collect.',
  },
  {
    key: 'passedPushOn',
    title: 'Push: “Sam passed you on the Move board”',
    sub: 'Once a day at most, 9 AM to 8 PM their time, when a friend passes them or while they’re in the top 10.',
  },
  {
    key: 'morningPushOn',
    title: 'Push: 10 AM “Yesterday: 4th of 38”',
    sub: 'To anyone who moved yesterday and hasn’t opened Hound by 10: their Bones are waiting.',
    needsCheckin: true,
  },
  {
    key: 'trailPushOn',
    title: 'Push: “Maya just beat your 4,210” (Fetch Trail)',
    sub: 'Once a day at most, when a friend beats their best today or while they’re in today’s top 10. The trail’s score to beat shows either way.',
  },
];

export function DailyReasonsAdminCard({ editable = false, onChanged }: { editable?: boolean; onChanged?: (o: DailyReasonsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<DailyReasonsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bones, setBones] = useState<{ top3: string; top10: string; moved: string } | null>(null);

  const load = useCallback(() => {
    getDailyReasonsOverview()
      .then((d) => {
        setData(d);
        setError(null);
        setBones({ top3: String(d.config.bonesTop3), top10: String(d.config.bonesTop10), moved: String(d.config.bonesMoved) });
        onChanged?.(d);
      })
      .catch((e) =>
        setError(e instanceof Error && /admin_daily_reasons_overview/.test(e.message) ? 'Run 0359_daily_reasons.sql to turn these on.' : e instanceof Error ? e.message : 'Could not load it.'),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(load);

  const flip = async (key: SwitchKey, on: boolean) => {
    if (!data) return;
    setBusy(true);
    setData({ ...data, config: { ...data.config, [key]: on } });
    try {
      await setDailyReasons({ [key]: on });
      load();
    } catch (e) {
      Alert.alert('Couldn’t change that', e instanceof Error ? e.message : 'Try again.');
      load();
    } finally {
      setBusy(false);
    }
  };

  const saveBones = async () => {
    if (!bones) return;
    setBusy(true);
    try {
      await setDailyReasons({ bonesTop3: Number(bones.top3) || 0, bonesTop10: Number(bones.top10) || 0, bonesMoved: Number(bones.moved) || 0 });
      load();
    } catch (e) {
      Alert.alert('Couldn’t save the Bones', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Daily reasons to open Hound</Text>
      <Text style={styles.note}>
        {editable
          ? 'The Move board check-in and the pushes from the engagement review. Each is off until turned on here.'
          : 'The Move board check-in and its pushes, and Fetch Trail’s “someone beat your score”. The switches are in Publish. Test accounts left out.'}
      </Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={{ gap: 4 }}>
          {editable &&
            SWITCHES.map((s) => {
              const on = data.config[s.key];
              const blocked = !!s.needsCheckin && !data.config.checkinOn;
              return (
                <View key={s.key} style={styles.row}>
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.title}>{s.title}</Text>
                      <Text style={styles.small}>{blocked ? 'Turn on the check-in first. ' : ''}{s.sub}</Text>
                    </View>
                    <Switch
                      value={on}
                      disabled={busy || blocked}
                      onValueChange={(v) => void flip(s.key, v)}
                      trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                      ios_backgroundColor={withAlpha(colors.text, 0.3)}
                      accessibilityLabel={s.title}
                    />
                  </View>
                </View>
              );
            })}
          {editable && bones && (
            <View style={[styles.row, { gap: 8 }]}>
              <Text style={styles.title}>Check-in Bones for yesterday’s place</Text>
              <Text style={styles.small}>On top of the daily bonus. Anyone who moved gets the last one.</Text>
              <View style={styles.inputs}>
                {(
                  [
                    ['top3', 'Top 3'],
                    ['top10', 'Top 10'],
                    ['moved', 'Moved'],
                  ] as const
                ).map(([k, label]) => (
                  <View key={k} style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.label}>{label}</Text>
                    <TextInput
                      value={bones[k]}
                      onChangeText={(v) => setBones({ ...bones, [k]: v.replace(/[^0-9]/g, '') })}
                      keyboardType="number-pad"
                      style={[styles.input, { color: colors.text, borderColor: withAlpha(colors.text, 0.2) }]}
                      accessibilityLabel={`Bones for ${label}`}
                    />
                  </View>
                ))}
              </View>
              <Button label="Save the Bones" small disabled={busy} onPress={() => void saveBones()} />
            </View>
          )}
          <Line
            label="Checked in this week"
            value={`${data.checkins.people7d} people · ${data.checkins.week} check-ins · ${data.checkins.today} today · ${data.checkins.bones7d.toLocaleString()} Bones`}
            styles={styles}
          />
          <Line label="Passes this week" value={`Move board ${data.passes7d.move} · Fetch Trail ${data.passes7d.trail}`} styles={styles} />
          {data.pushes7d.length > 0 ? (
            data.pushes7d.map((p) => (
              <Line key={p.kind} label={`${PUSH_KIND_LABEL[p.kind] ?? p.kind}, this week`} value={`${p.sent} sent · ${p.opened} opened`} styles={styles} />
            ))
          ) : (
            <Line label="Pushes this week" value="None sent yet" styles={styles} />
          )}
          {data.pushes7d.some((p) => p.kind === 'trail') && (
            <Line label="Ran Fetch Trail within 6 hours of the push" value={String(data.trailRunsAfterPush7d)} styles={styles} />
          )}
          <Line label="Turned these pushes off in Settings" value={String(data.boardOff)} styles={styles} />
        </View>
      )}
    </Card>
  );
}

function Line({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    row: { paddingVertical: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    inputs: { flexDirection: 'row', gap: 10 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  });
}
