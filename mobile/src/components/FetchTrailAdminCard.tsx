import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getFetchOverview, setFetchConfig, type FetchOverview } from '../fetchTrail/fetchApi';
import { topSpeedAt } from '../fetchTrail/trailPath';
import { getHowToStats, howToLine, type HowToStats } from './HowToPlay';

// Admin → Overview → Hound → Fetch Trail (0325): who runs, how far, the
// gear used, and the Golden Bones (Steve: "a good use to see if folks use
// bones"): how many, by how many people, the Bones they cost, how much
// further those runs went, and the Bones packs opened and bought from a
// run. Then the Trail shop's sales, and the switch and gear rates. Since
// 0327 the dog doors run through, and how fast the trail goes (Steve: "make
// it an admin setting for how fast it goes"): the start, how much faster
// every 100 m, and the top speed.
export function FetchTrailAdminCard({ onLoaded }: { onLoaded?: (d: FetchOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<FetchOverview | null | undefined>(undefined);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [howTo, setHowTo] = useState<HowToStats | undefined>(undefined);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHowToStats().then((h) => setHowTo(h.fetch_trail));
    getFetchOverview().then((d) => {
      setData(d);
      if (d) {
        setRates({
          board_per: String(d.config.boardPer),
          rocket_per: String(d.config.rocketPer),
          jump_per: String(d.config.jumpPer),
          magnet_per: String(d.config.magnetPer),
          any_per: String(d.config.anyPer),
          speed_start: String(d.config.speed.start),
          speed_per100: String(d.config.speed.per100),
          speed_max: String(d.config.speed.max),
          treats_per_bone: String(d.config.treatsPerBone),
          treats_day_cap: String(d.config.treatsDayCap),
        });
        loaded.current?.(d);
      }
    });
  }, []);
  useFocusEffect(load);

  const save = async (p: Parameters<typeof setFetchConfig>[0]) => {
    setSaving(true);
    try {
      await setFetchConfig(p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (data === null)
    return (
      <Card elevated={false}>
        <Text style={styles.warn}>Run 0325_fetch_trail.sql to see these numbers.</Text>
      </Card>
    );
  const rows: [string, string][] = [
    ['Ran Fetch Trail, ever', `${data.tried}`],
    ['This week', `${data.people7d} people · ${data.runs7d} runs · ${data.avgMeters7d.toLocaleString()} m on average · best ${data.bestMeters7d.toLocaleString()} m`],
    ['Score this week', `${data.avgScore7d.toLocaleString()} on average · best ${data.bestScore7d.toLocaleString()}`],
    ['Golden Bones this week', `${data.golden7d} by ${data.goldenPeople7d} ${data.goldenPeople7d === 1 ? 'person' : 'people'} · ${data.goldenBones7d.toLocaleString()} Bones`],
    ['Runs with Golden Bones went', `${data.goldenExtraMeters7d >= 0 ? '+' : ''}${data.goldenExtraMeters7d.toLocaleString()} m on average`],
    ['Bones packs from a run', `${data.packsOpen7d} opened · ${data.packsBought7d} bought`],
    ['Gear used this week', `Hoverboards ${data.gear7d.board} · Rockets ${data.gear7d.rocket} · Spring paws ${data.gear7d.jump} · Magnets ${data.gear7d.magnet}`],
    [
      'Dog doors this week',
      `+150 m ${data.doors7d.skip} · Treat room ${data.doors7d.room} · Squirrel ${data.doors7d.squirrel} (caught ${data.doors7d.caught}) · by ${data.doors7d.people} ${data.doors7d.people === 1 ? 'person' : 'people'}`,
    ],
    ['Trail shop this week', `${data.shopBones7d.toLocaleString()} Bones`],
    // 0338: the power-ups found on the trail.
    [
      'Treat jar',
      `${data.jar.banked.toLocaleString()} treats banked · ${data.jar.spent.toLocaleString()} spent by ${data.jar.spenders} · items bought with treats ${data.jar.boughtTreats} (${data.jar.boughtTreats7d} this week), with Bones ${data.jar.boughtBones}`,
    ],
    [
      'Power-ups this week',
      `2× Treats ${data.powers7d.double} · Slow-mo ${data.powers7d.slow} · Shield ${data.powers7d.shield} (saved ${data.powers7d.saved} crashes) · by ${data.powers7d.people} ${data.powers7d.people === 1 ? 'person' : 'people'}`,
    ],
    // 0336: the How to play card.
    ['How to play card', howToLine(howTo)],
    ['Most owned', data.shopTop.length ? data.shopTop.map((x) => `${x.name} ${x.owners}`).join(' · ') : '–'],
  ];
  const field = (key: string, label: string, decimal = false) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={rates[key] ?? ''}
        onChangeText={(v) => setRates((r) => ({ ...r, [key]: v.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '') }))}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        style={styles.input}
        accessibilityLabel={label}
      />
    </View>
  );
  const speed = { start: Number(rates.speed_start), per100: Number(rates.speed_per100), max: Number(rates.speed_max) };
  const reached = topSpeedAt(speed);
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Fetch Trail</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.value}>Fetch Trail is open</Text>
          <Text style={styles.label}>Shows on every 1.3.0 phone, staging and production, while on: the Kennel's row and Today's Hound card. Off hides it and stops new runs.</Text>
        </View>
        <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={data.config.enabled} disabled={saving} onValueChange={(v) => save({ enabled: v })} accessibilityLabel="Fetch Trail is open" />
      </View>
      <Text style={styles.label}>Gear: Move points for one of each (today's bag, 5 of each at most)</Text>
      {field('board_per', 'Hoverboard: Move points')}
      {field('rocket_per', 'Rocket: Move points')}
      {field('jump_per', 'Spring paws: strength Move points')}
      {field('magnet_per', 'Treat magnet: cardio Move points (a run counts in full)')}
      {field('any_per', 'Plus one of each, every: Move points, steps included (0 is off)')}
      <Button
        label="Save gear rates"
        small
        disabled={saving}
        onPress={() => save({ board_per: Number(rates.board_per), rocket_per: Number(rates.rocket_per), jump_per: Number(rates.jump_per), magnet_per: Number(rates.magnet_per), any_per: Math.round(Number(rates.any_per)) })}
      />
      <Text style={styles.label}>How fast the trail runs, in meters a second (a rocket is half again, up to 25)</Text>
      {field('speed_start', 'Starting speed (4 to 15)', true)}
      {field('speed_per100', 'Faster by, every 100 m (0 to 3)', true)}
      {field('speed_max', 'Top speed (up to 22)', true)}
      <Text style={styles.label}>{reached != null && Number.isFinite(reached) ? `Top speed at ${reached.toLocaleString()} m.` : 'Stays at the starting speed.'}</Text>
      <Button label="Save speed" small disabled={saving} onPress={() => save({ speed_start: speed.start, speed_per100: speed.per100, speed_max: speed.max })} />
      <Text style={styles.label}>
        The Treat jar: what a Bone is worth in treats (0.1 to 100). Every treats price in the Trail shop is the Bones price times this, rounded up, and changes as soon as it's
        saved
        {Number(rates.treats_per_bone) > 0 ? ` (a 400 Bones item: ${Math.ceil(400 * Number(rates.treats_per_bone)).toLocaleString()} treats)` : ''}.
      </Text>
      {field('treats_per_bone', 'Treats per Bone', true)}
      <Button label="Save the rate" small disabled={saving} onPress={() => save({ treats_per_bone: Number(rates.treats_per_bone) })} />
      <Text style={styles.label}>The most treats one day can bank (each day's best run, up to this; 1 to 100,000). It counts for days already played too.</Text>
      {field('treats_day_cap', 'Most treats a day', true)}
      <Button label="Save the cap" small disabled={saving} onPress={() => save({ treats_day_cap: Math.round(Number(rates.treats_day_cap)) })} />
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    warn: { fontSize: 14, color: colors.amber },
    row: { gap: 2 },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
