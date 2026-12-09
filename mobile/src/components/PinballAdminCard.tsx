import React, { useCallback, useMemo, useRef, useState } from 'react';
import { HowToPlayAdminLine } from './HowToPlay';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPinballOverview, setPinballConfig, type PinballConfig, type PinballOverview } from '../challenges/pinballApi';

// Admin → Overview → Games → Hound Pinball (0353): games running (best ball
// or every ball), who played this week, the balls (free and from Move
// points, and lost to a closed app), the average ball and its length, the
// week's best, Jackpots and multiballs, Ball saves and nudges used, the
// server's replays (agreed, lowered, waiting, off), the Paw Coins, the
// table looks bought and played on, the prize Bones, and the numbers
// (pinball_config) to change.

type NumKey = Exclude<keyof PinballConfig, 'checkOn' | 'speed'>;
const FIELDS: { key: NumKey; label: string }[] = [
  { key: 'freeBalls', label: 'Free balls a day (1 to 20)' },
  { key: 'perBall', label: 'Move points for another ball (100 to 50,000)' },
  { key: 'maxBalls', label: 'Most balls a day (1 to 20, the free ones included)' },
  { key: 'saveNeed', label: 'Cardio Move points for a Ball save (0 = never)' },
  { key: 'nudgeNeed', label: 'Strength Move points for 2 nudges (3 at twice it; 0 = never)' },
  { key: 'pawRate', label: 'Points for 1 Paw Coin, in a Global (100 to 1,000,000)' },
  { key: 'jackpotBones', label: 'Bones a Jackpot, in a Global (0 to 1,000)' },
  { key: 'houndEvery', label: 'Hound stopper: every this many points it comes up (1,000 to 1,000,000)' },
  { key: 'houndScoreSecs', label: '... for this many seconds (0 to 30; 0 = never for points)' },
  { key: 'houndTopSecs', label: 'Hound stopper: every this many seconds the ball spends up top (1 to 120)' },
  { key: 'houndTopUpSecs', label: '... it comes up for this many seconds (0 to 30; 0 = never for that)' },
];

export function PinballAdminCard({ onChanged }: { onChanged?: (o: PinballOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PinballOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<NumKey, string>>>({});
  const [checkOn, setCheckOn] = useState(true);
  const [speedPct, setSpeedPct] = useState('75');
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getPinballOverview()
      .then((d) => {
        setData(d);
        if (d) {
          setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(d.config[f.key])])));
          setCheckOn(d.config.checkOn);
          setSpeedPct(String(Math.round(d.config.speed * 100)));
          changed.current?.(d);
        }
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    const c: Partial<PinballConfig> = { checkOn };
    if (speedPct !== '' && Number.isFinite(Number(speedPct))) c.speed = Math.min(100, Math.max(30, Number(speedPct))) / 100;
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setPinballConfig(c);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Hound Pinball</Text>
      <HowToPlayAdminLine game="pinball" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0352_pinball_kind.sql and then 0353_pinball.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games live / all', `${data.gamesLive} / ${data.gamesAll}`)}
            {stat('best ball / every ball', `${data.bestGames} / ${data.totalGames}`)}
            {stat('ever played', String(data.playedEver))}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('played', String(data.players7d))}
            {stat('balls', data.balls7d.toLocaleString())}
            {stat('from Move points', data.earnedBalls7d.toLocaleString())}
          </View>
          <View style={styles.grid}>
            {stat('average ball', data.avgBall7d != null ? data.avgBall7d.toLocaleString() : '–')}
            {stat('average length', data.avgSecs7d != null ? `${data.avgSecs7d} s` : '–')}
            {stat('lost (app closed)', String(data.lost7d))}
          </View>
          <View style={styles.grid}>
            {stat('Jackpots', String(data.jackpots7d))}
            {stat('multiballs', String(data.multiballs7d))}
            {stat('saves / nudges', `${data.saves7d} / ${data.nudges7d}`)}
          </View>
          <Text style={styles.note}>
            Best ball {data.highBall7d != null ? `${data.highBall7d.toLocaleString()}${data.highBall7dName ? ` (${data.highBall7dName})` : ''}` : '–'} ·{' '}
            {data.coins7d.toLocaleString()} Paw Coins paid
          </Text>
          <Text style={styles.sub}>The server’s replay, this week</Text>
          <View style={styles.grid}>
            {stat('agreed', String(data.checks7d.ok))}
            {stat('lowered', String(data.checks7d.fixed))}
            {stat('waiting / off', `${data.checks7d.pending} / ${data.checks7d.off}`)}
          </View>
          <Text style={styles.note}>“Waiting” that doesn’t go down means the pinball-check Edge Function isn’t deployed.</Text>
          <Text style={styles.sub}>Table looks</Text>
          {data.looks.map((l) => (
            <Text key={l.id} style={styles.note}>
              {l.name}
              {l.price > 0 ? ` (${l.price} Bones)` : ''}: {l.owned} bought · {l.playing} playing on it
            </Text>
          ))}
          <Text style={styles.note}>
            {data.lookBones.toLocaleString()} Bones spent on looks · {data.prizeBonesAll.toLocaleString()} prize Bones paid, ever
          </Text>

          <Text style={styles.sub}>The numbers</Text>
          {FIELDS.map((f) => (
            <View key={f.key} style={styles.field}>
              <Text style={styles.label}>{f.label}</Text>
              <TextInput
                value={form[f.key] ?? ''}
                onChangeText={(v) => setForm((x) => ({ ...x, [f.key]: v.replace(/[^0-9]/g, '') }))}
                keyboardType="number-pad"
                style={styles.input}
                accessibilityLabel={f.label}
              />
            </View>
          ))}
          <View style={styles.field}>
            <Text style={styles.label}>Table speed, % of a real table (30 to 100; slower is easier to follow on a phone)</Text>
            <TextInput
              value={speedPct}
              onChangeText={(v) => setSpeedPct(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              style={styles.input}
              accessibilityLabel="Table speed"
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.label, { flex: 1 }]}>Replay every ball on the server (pinball-check)</Text>
            <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={checkOn} onValueChange={setCheckOn} />
          </View>
          <Button label="Save the numbers" small disabled={saving} onPress={() => void save()} />
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  });
}
