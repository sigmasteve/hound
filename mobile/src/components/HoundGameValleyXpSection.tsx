import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getBigPreview,
  getValleyXp,
  setBigXp,
  setValleyThing,
  setValleyXpNumbers,
  type BigPreview,
  type ValleyThing,
  type ValleyXp,
  type ValleyXpNumbers,
} from '../admin/valleyXpApi';
import { thingIcon } from './valleyThingIcons';

// Admin → Hound Game → Bigger Valley XP (0512, mocks VX2-VX3): the switch,
// which triples everyone's Valley points once (a copy is kept, so it can be
// put back), the day's cap, "again the same day", the first-time amounts and
// each thing's XP. The old Valley level card above keeps the XP to Hound and
// the ids the game can mark.

const GROUPS: { title: string; via: string[] }[] = [
  { title: 'Puzzles (a win)', via: ['score'] },
  { title: 'Raid, digs and friends', via: ['deeper', 'earn'] },
  { title: 'Valley', via: ['boss', 'errand', 'mark'] },
];

const FADING: { key: keyof ValleyXpNumbers; label: string; pct: boolean }[] = [
  { key: 'second_pct', label: '2nd', pct: true },
  { key: 'later_pct', label: 'later', pct: true },
  { key: 'loss_pct', label: 'a loss', pct: true },
  { key: 'paid_losses', label: 'losses paid', pct: false },
  { key: 'easy_pct', label: 'easier', pct: true },
];

export function HoundGameValleyXpSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [v, setV] = useState<ValleyXp | null | undefined>(undefined);
  const [preview, setPreview] = useState<BigPreview | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    getValleyXp()
      .then((d) => {
        setV(d);
        setDraft({});
      })
      .catch(() => setV(null));
  }, []);
  useFocusEffect(load);

  if (v === undefined) return null;
  if (!v) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Bigger Valley XP</Text>
        <Text style={styles.note}>Not on this server yet (run 0512).</Text>
      </Card>
    );
  }

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const ask = async () => {
    setAsking(true);
    try {
      setPreview(await getBigPreview());
    } catch (e) {
      setAsking(false);
      Alert.alert('Couldn’t check', e instanceof Error ? e.message : 'Try again.');
    }
  };

  const undo = () =>
    Alert.alert(
      'Put the old Valley points back?',
      'Everyone’s points go back to the copy taken when this went on, and points since are divided by 3. Levels reached and XP already sent stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Put them back', style: 'destructive', onPress: () => void run(() => setBigXp(false)) },
      ]
    );

  const num = (key: string, now: number) => draft[key] ?? String(now);
  const set = (key: string, t: string) => setDraft((d) => ({ ...d, [key]: t.replace(/[^0-9]/g, '') }));
  const numbersChanged =
    num('day_xp_cap', v.dayXpCap) !== String(v.dayXpCap) ||
    num('puzzle_pts', v.puzzlePts) !== String(v.puzzlePts) ||
    FADING.some((f) => num(f.key, fadeNow(v, f.key)) !== String(fadeNow(v, f.key)));

  const saveNumbers = () => {
    const n: ValleyXpNumbers = {
      day_xp_cap: Number(num('day_xp_cap', v.dayXpCap)),
      puzzle_pts: Number(num('puzzle_pts', v.puzzlePts)),
    };
    for (const f of FADING) n[f.key] = Number(num(f.key, fadeNow(v, f.key)));
    void run(() => setValleyXpNumbers(n));
  };

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={text.h4}>Bigger Valley XP</Text>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>The day’s {v.dayXpCap.toLocaleString()} and the amounts below</Text>
          <Text style={styles.note}>
            {v.big
              ? `On since ${v.bigAt ? new Date(v.bigAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'now'}`
              : 'Off: the game pays as before.'}
          </Text>
        </View>
        <Switch
          value={v.big}
          disabled={busy || asking}
          onValueChange={(on) => (on ? void ask() : undo())}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          accessibilityLabel="Bigger Valley XP"
        />
      </View>
      {!v.big && !asking && <Text style={styles.warn}>🔒 One way: turning it on triples everyone’s points once</Text>}

      {asking && (
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Turn on bigger Valley XP?</Text>
          <Text style={styles.note}>Everyone keeps their level. Points ×3, the next level ×3.</Text>
          {!preview ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              {preview.example && (
                <View style={[styles.row, { marginVertical: 6 }]}>
                  <Level title="A player now" level={preview.example.level} pts={preview.example.points} next={preview.example.nextAt} />
                  <Text style={{ fontSize: 20, color: colors.text }}>→</Text>
                  <Level
                    title="After"
                    level={preview.example.level}
                    pts={preview.example.points * 3}
                    next={preview.example.nextAt * 3}
                  />
                </View>
              )}
              <Text style={styles.check}>✅ {preview.players} players, no levels change, no XP sent to Hound</Text>
              <Text style={styles.check}>
                ✅ {preview.activeNew} of {preview.active14d} playing lately have the game’s update and see the {v.dayXpCap}
              </Text>
              {preview.active14d - preview.activeNew > 0 && (
                <Text style={styles.check}>
                  ⚠️ {preview.active14d - preview.activeNew} on older versions keep the old look (points ÷ 3) until they update
                </Text>
              )}
              <Text style={styles.check}>💾 A copy of today’s points is kept, so it can be put back</Text>
              <Button
                label={busy ? 'Turning it on…' : 'Turn it on'}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await setBigXp(true);
                    setAsking(false);
                    setPreview(null);
                  })
                }
              />
              <Button
                label="Not yet"
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  setAsking(false);
                  setPreview(null);
                }}
              />
            </>
          )}
        </View>
      )}

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>XP a day</Text>
          <Text style={styles.note}>everything below together</Text>
        </View>
        <TextInput
          value={num('day_xp_cap', v.dayXpCap)}
          onChangeText={(t) => set('day_xp_cap', t)}
          keyboardType="numeric"
          style={styles.input}
          accessibilityLabel="XP a day"
        />
      </View>

      <Text style={styles.group}>AGAIN THE SAME DAY</Text>
      <View style={[styles.row, { gap: 6 }]}>
        <View style={styles.fade}>
          <Text style={styles.fadeP}>100%</Text>
          <Text style={styles.fadeL}>1st win</Text>
        </View>
        {FADING.map((f) => (
          <View key={f.key} style={styles.fade}>
            <TextInput
              value={num(f.key, fadeNow(v, f.key))}
              onChangeText={(t) => set(f.key, t)}
              keyboardType="numeric"
              style={styles.fadeInput}
              accessibilityLabel={f.label}
            />
            <Text style={styles.fadeL}>
              {f.pct ? '% ' : ''}
              {f.label}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, { flex: 1 }]}>⭐ A puzzle’s first-ever win (only, on top of the day’s cap)</Text>
        <TextInput
          value={num('puzzle_pts', v.puzzlePts)}
          onChangeText={(t) => set('puzzle_pts', t)}
          keyboardType="numeric"
          style={styles.input}
          accessibilityLabel="First-ever win"
        />
      </View>
      <Text style={styles.note}>
        Places {v.placePts} · doghouse steps {v.doghousePts} · builds {v.buildPts}, {v.marksCap} a day. Old Thunder pays
        once {v.bossRings} rings count in a day.
      </Text>
      {numbersChanged && (
        <Button label={busy ? 'Saving…' : 'Save these numbers'} small disabled={busy} onPress={saveNumbers} />
      )}

      {GROUPS.map((g) => {
        const rows = v.things.filter((t) => g.via.includes(t.via));
        if (!rows.length) return null;
        return (
          <View key={g.title} style={{ gap: 2 }}>
            <Text style={styles.group}>{g.title.toUpperCase()}</Text>
            {rows.map((t) => (
              <ThingRow key={t.id} t={t} busy={busy} onSave={(c) => void run(() => setValleyThing(t.id, c))} />
            ))}
          </View>
        );
      })}
    </Card>
  );
}

function fadeNow(v: ValleyXp, key: keyof ValleyXpNumbers): number {
  switch (key) {
    case 'second_pct':
      return v.secondPct;
    case 'later_pct':
      return v.laterPct;
    case 'loss_pct':
      return v.lossPct;
    case 'easy_pct':
      return v.easyPct;
    case 'paid_losses':
      return v.paidLosses;
    default:
      return 0;
  }
}

function Level({ title, level, pts, next }: { title: string; level: number; pts: number; next: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.level}>
      <Text style={styles.note}>{title}</Text>
      <Text style={styles.levelN}>Lv {level}</Text>
      <Text style={styles.note}>
        {pts.toLocaleString()} of {next.toLocaleString()}
      </Text>
    </View>
  );
}

function ThingRow({
  t,
  busy,
  onSave,
}: {
  t: ValleyThing;
  busy: boolean;
  onSave: (c: { xp?: number; enabled?: boolean }) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [xp, setXp] = useState(String(t.xp));
  const extra = [
    t.afterN != null ? `then ${t.afterXp} after ${t.afterN}` : null,
    t.dayMax != null ? `${t.dayMax} a day` : null,
    t.once ? 'once each' : null,
    t.minSeconds ? `${t.minSeconds}s+` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, !t.enabled && { opacity: 0.5 }]}>
      <Text style={styles.icon}>{thingIcon(t.id)}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{t.label}</Text>
        {!!extra && <Text style={styles.small}>{extra}</Text>}
      </View>
      <TextInput
        value={xp}
        onChangeText={(s) => setXp(s.replace(/[^0-9]/g, ''))}
        onEndEditing={() => xp !== '' && Number(xp) !== t.xp && onSave({ xp: Number(xp) })}
        onBlur={() => xp !== '' && Number(xp) !== t.xp && onSave({ xp: Number(xp) })}
        keyboardType="numeric"
        style={[styles.input, { width: 56 }]}
        accessibilityLabel={`${t.label} XP`}
      />
      <Switch
        value={t.enabled}
        disabled={busy}
        onValueChange={(on) => onSave({ enabled: on })}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
        accessibilityLabel={`${t.label} on`}
      />
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    small: { fontSize: 11, color: withAlpha(colors.text, 0.55) },
    warn: { fontSize: 12, color: colors.amber, fontFamily: font.headingSemibold },
    strong: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    label: { fontSize: 13, color: colors.text },
    icon: { fontSize: 16, width: 22, textAlign: 'center' },
    group: { fontSize: 11, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), marginTop: 6 },
    sheet: { gap: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.5) },
    sheetTitle: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    check: { fontSize: 12.5, color: colors.text, lineHeight: 18 },
    level: { flex: 1, alignItems: 'center', padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    levelN: { fontSize: 20, fontFamily: font.headingSemibold, color: colors.text },
    fade: { flex: 1, alignItems: 'center', padding: 6, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    fadeP: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, paddingVertical: 4 },
    fadeL: { fontSize: 10, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    fadeInput: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center', minWidth: 34, paddingVertical: 2 },
    input: {
      width: 80,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
      textAlign: 'right',
    },
  });
}
