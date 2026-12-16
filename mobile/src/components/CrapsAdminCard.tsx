import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HowToPlayAdminLine } from './HowToPlay';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CRAPS_CONFIG_KEYS, getCrapsOverview, setCrapsConfig, type CrapsOverview } from '../challenges/crapsApi';
import { BET_BY_ID, LEVELS } from '../craps/rules';

// Admin → Overview → Games → Hound Craps (0417): each game (Global or solo),
// who's tried it and who rolls now, every bet placed, won and lost, the
// levels people are on, where the chips came from (the stack, Move points,
// the morning top-up, rebuys), the perks, and the numbers (craps_config).

export function CrapsAdminCard({ onChanged }: { onChanged?: (o: CrapsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<CrapsOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getCrapsOverview()
      .then((d) => {
        setData(d);
        if (d) {
          setForm(Object.fromEntries(CRAPS_CONFIG_KEYS.map(([k, , def]) => [k, String(d.config[k] ?? def)])));
          changed.current?.(d);
        }
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    const c: Record<string, number> = {};
    for (const [k] of CRAPS_CONFIG_KEYS) {
      const v = form[k];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[k] = Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setCrapsConfig(c);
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
      <Text style={text.h4}>Hound Craps</Text>
      <HowToPlayAdminLine game="craps" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0416_craps_kind.sql and then 0417_hound_craps.sql to see these.</Text>
      ) : (
        <>
          {data.games.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={styles.sub}>The games</Text>
              {data.games.map((g) => (
                <View key={g.id} style={styles.game}>
                  <Text style={styles.gameName} numberOfLines={1}>
                    {g.name}
                    {g.live ? ' · live' : ''}
                  </Text>
                  <Text style={styles.label}>
                    {g.global ? 'Global' : 'Friends or solo'} · {g.played} of {g.players} rolled · {g.rolls.toLocaleString()} rolls · {g.chipsMode === 'week' ? 'carry all week' : 'fresh each day'} · {g.bets === 'any' ? 'any bet' : 'unlock'}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.grid}>
            {stat('ever rolled', String(data.playedEver))}
            {stat('rolls ever', data.rollsEver.toLocaleString())}
            {stat('biggest win', data.biggestWin.toLocaleString())}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('rolled', String(data.people7d))}
            {stat('rolls', data.rolls7d.toLocaleString())}
            {stat('today', data.rollsToday.toLocaleString())}
            {stat('seven-outs', data.sevenOuts7d.toLocaleString())}
          </View>
          {data.tables && data.tables.tables > 0 && (
            <>
              <Text style={styles.sub}>Friends’ tables</Text>
              <View style={styles.grid}>
                {stat('tables', String(data.tables.tables))}
                {stat('with friends', String(data.tables.withFriends))}
                {stat('seats, average', data.tables.avgSeats != null ? String(data.tables.avgSeats) : '–')}
              </View>
              <View style={styles.grid}>
                {stat('rolls this week', data.tables.tableRolls7d.toLocaleString())}
                {stat('bets on a friend’s roll', data.tables.rideBets7d.toLocaleString())}
                {stat('riding along', String(data.tables.riders7d))}
              </View>
              <Text style={styles.note}>
                Dice passed: {data.tables.passes.sevenOut} on a seven-out · {data.tables.passes.pass} handed on · {data.tables.passes.time} after the wait · {data.tables.passes.left} when the shooter left · {data.tables.heaters} heaters
              </Text>
            </>
          )}
          <Text style={styles.sub}>Levels people are on</Text>
          <Text style={styles.note}>{LEVELS.map((l, i) => `${l.name} ${data.levels[String(i + 1)] ?? 0}`).join(' · ')}</Text>
          {data.byBet.length > 0 && (
            <>
              <Text style={styles.sub}>The bets (placed · won · lost · chips won − lost)</Text>
              {data.byBet.map((b) => (
                <Text key={b.bet} style={styles.note}>
                  {BET_BY_ID[b.bet as keyof typeof BET_BY_ID]?.name ?? b.bet}: {b.placed.toLocaleString()} · {b.win} · {b.lose} · {(b.won - b.lost).toLocaleString()}
                </Text>
              ))}
            </>
          )}
          <Text style={styles.sub}>Where the chips came from</Text>
          <View style={styles.grid}>
            {stat('the stack', data.given.stack.toLocaleString())}
            {stat('Move points', data.given.move.toLocaleString())}
            {stat('top-ups', data.given.topup.toLocaleString())}
            {stat('rebuys', data.given.rebuy.toLocaleString())}
          </View>
          <Text style={styles.note}>
            {data.rebuys} rebuys by {data.rebuyers} · {data.topups} morning top-ups · Second wind used {data.perks.secondWindUsed} times ({data.perks.windPeople} people) · High roller {data.perks.rollerPeople} people
          </Text>
          <Text style={styles.note}>
            Paid: {data.bonesPaid.toLocaleString()} Bones · {data.coinsPaid.toLocaleString()} Paw Coins · best net {data.bestNet.toLocaleString()}
          </Text>

          <Text style={styles.sub}>The numbers</Text>
          <Text style={styles.note}>A change applies from the next roll; 1st to 3rd's prizes are set on each Global.</Text>
          {CRAPS_CONFIG_KEYS.map(([k, label]) => (
            <View key={k} style={styles.field}>
              <Text style={styles.label}>{label}</Text>
              <TextInput
                value={form[k] ?? ''}
                onChangeText={(v) => setForm((x) => ({ ...x, [k]: v.replace(/[^0-9]/g, '') }))}
                keyboardType="number-pad"
                style={styles.input}
                accessibilityLabel={label}
              />
            </View>
          ))}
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
    game: { gap: 2, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    gameName: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
