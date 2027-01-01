import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import { TextField } from './TextField';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha, type Palette } from '../theme/tokens';
import { GLOBAL_PRIZE_MAX, setGlobalPrizes } from '../challenges/potApi';

// Admin → a Global's actions → Prizes (Steve, Jan 2027: change a live
// Global's place prizes without SQL). set_global_prizes (0535) allows 0 to
// 10,000 each until the places are paid; a goal-each challenge has none
// (0537), so its row doesn't offer this.
export function GlobalPrizesPanel({
  challengeId,
  prizes,
  onSaved,
  onCancel,
}: {
  challengeId: string;
  prizes: [number, number, number] | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [text, setText] = useState<[string, string, string]>((prizes ?? [0, 0, 0]).map(String) as [string, string, string]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const values = text.map((t) => Math.round(Number(t.replace(/[^0-9]/g, '')) || 0)) as [number, number, number];
  const over = values.some((v) => v > GLOBAL_PRIZE_MAX);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await setGlobalPrizes(challengeId, values);
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {(['1st', '2nd', '3rd'] as const).map((label, i) => (
          <View key={label} style={{ flex: 1 }}>
            <TextField
              label={label}
              value={text[i]}
              keyboardType="number-pad"
              maxLength={5}
              onChangeText={(t) => setText((cur) => cur.map((v, j) => (j === i ? t : v)) as [string, string, string])}
            />
          </View>
        ))}
      </View>
      <Text style={[styles.note, over && { color: colors.amber }]}>
        {over ? `A place's prize is ${GLOBAL_PRIZE_MAX.toLocaleString()} at most.` : 'Bones for each place. 0 for all three means no prizes.'}
      </Text>
      {err && <Text style={[styles.note, { color: colors.amber }]}>{err}</Text>}
      <View style={styles.buttons}>
        <Button label="Cancel" variant="ghost" small onPress={onCancel} />
        <Button label={busy ? 'Saving…' : 'Save prizes'} variant="primary" small disabled={busy || over} onPress={() => void save()} />
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    wrap: { gap: 8 },
    row: { flexDirection: 'row', gap: 8 },
    note: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  });
}
