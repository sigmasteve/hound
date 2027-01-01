import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getExtendedChangesOverview,
  getExtendedMarksOverview,
  getExtendedOverview,
  setExtendedConfig,
  setExtendedFiveM,
  setExtendedMarks,
  type ExtendedChangesOverview,
  type ExtendedMarksOverview,
  type ExtendedOverview,
} from '../challenges/extendedApi';

// Admin → Overview → Fitness → Extended distance (0423): the long miles
// challenges with goals each: who's in, who's on pace, late joiners and who
// took the whole goal on, finishers and their Bones, miles by hand, the
// monthly push sent and opened, each challenge; the switch, the finish Bones
// and the push. Test accounts left out.

const BONES = [0, 250, 500, 1000, 2027];

export function ExtendedAdminCard({ onLoaded }: { onLoaded?: (o: ExtendedOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<ExtendedOverview | null | undefined>(undefined);
  // 0538: the badges on the way.
  const [m, setM] = useState<ExtendedMarksOverview | null>(null);
  // 0544: raised / adjusted goals and the 5 million choice.
  const [ch, setCh] = useState<ExtendedChangesOverview | null>(null);
  useFocusEffect(
    useCallback(() => {
      getExtendedMarksOverview().then(setM);
      getExtendedChangesOverview().then(setCh);
      getExtendedOverview().then((d) => {
        setO(d);
        if (d) onLoaded?.(d);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const save = async (p: { enabled?: boolean; finishBones?: number; monthPush?: boolean }) => {
    try {
      const d = await setExtendedConfig(p);
      if (d) {
        setO(d);
        onLoaded?.(d);
      }
    } catch (e) {
      Alert.alert('That didn’t save', (e as Error).message);
    }
  };
  if (o === undefined) return <ActivityIndicator color={colors.accent} />;
  if (o === null) return <Text style={styles.note}>Run 0423_extended_distance.sql to see these.</Text>;
  const stat = (label: string, value: number | string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{typeof value === 'number' ? value.toLocaleString() : value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
  const sw = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.row}>
      <Text style={[styles.rowText, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.grid}>
        {stat('going now', o.livePeople)}
        {stat('on pace', o.livePeople ? `${Math.round((100 * o.onPace) / o.livePeople)}%` : '–')}
        {stat('finished', o.finished)}
      </View>
      <View style={styles.grid}>
        {stat('challenges live', o.live)}
        {stat('ever', o.ever)}
        {stat('people ever', o.people)}
      </View>
      <View style={styles.grid}>
        {stat('joined late', o.late)}
        {stat('took the whole goal', o.lateFull)}
        {stat('miles by hand', `${o.handShare}%`)}
      </View>
      {o.points > 0 && (
        <Text style={styles.note}>
          {o.points.toLocaleString()} points in Move points years · started on {o.goals.map((g) => `${g.goal.toLocaleString()}: ${g.people}`).join(' · ') || 'none yet'}
        </Text>
      )}
      <Text style={styles.note}>
        {o.miles.toLocaleString()} miles in all · {o.bonesPaid.toLocaleString()} Bones paid to finishers · monthly push sent {o.monthPushes}, opened {o.monthOpened}
      </Text>
      {m && (
        <View style={{ gap: 6 }}>
          <Text style={styles.sub}>Badges on the way (10K, 25K, 50K, 100K, then every 250K; miles 10 … 250)</Text>
          <View style={styles.grid}>
            {stat('badges earned', m.badges)}
            {stat('people', m.people)}
            {stat('this week', m.week)}
          </View>
          <Text style={styles.note}>
            {m.bones.toLocaleString()} Bones paid · {m.markBones} a mark from 250K, {m.millionBones} more a million · {m.seen} of {m.badges} seen
          </Text>
          {sw('Badges and Bones for marks', m.on, (v) => {
            setExtendedMarks({ on: v }).then((d) => d && setM(d)).catch((e) => Alert.alert('That didn’t save', (e as Error).message));
          })}
        </View>
      )}
      {ch && (
        <View style={{ gap: 6 }}>
          <Text style={styles.sub}>Goal changes in Move points years</Text>
          <View style={styles.grid}>
            {stat('raised their goal', ch.raised)}
            {stat('adjusted down', ch.adjusted)}
            {stat('on 5M', ch.fiveMPicked)}
          </View>
          <Text style={styles.note}>A raise shows an arrow and a cheer to everyone; a lower goal only a small pencil, with no numbers.</Text>
          {sw('Offer 5 million as a goal', ch.fiveM, (v) => {
            setExtendedFiveM(v).then((d) => d && setCh(d)).catch((e) => Alert.alert('That didn’t save', (e as Error).message));
          })}
        </View>
      )}
      {o.challenges.length > 0 && (
        <View style={{ gap: 4 }}>
          <Text style={styles.sub}>Challenges (people · on pace · finished · late)</Text>
          {o.challenges.map((c) => (
            <Text key={c.id} style={styles.note} numberOfLines={1}>
              {c.name}: {c.people} · {c.onPace} · {c.finished} · {c.late}
            </Text>
          ))}
        </View>
      )}
      <Text style={styles.sub}>Numbers to change</Text>
      {sw('Extended distance is on (Create offers it)', o.config.enabled, (v) => void save({ enabled: v }))}
      {sw('Push on the 1st of each month', o.config.monthPush, (v) => void save({ monthPush: v }))}
      <Text style={styles.rowText}>Bones for reaching your goal</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BONES.map((b) => (
          <Pressable
            key={b}
            onPress={() => void save({ finishBones: b })}
            style={[styles.pill, o.config.finishBones === b && styles.pillOn]}
            accessibilityRole="button"
          >
            <Text style={[styles.pillText, o.config.finishBones === b && styles.pillTextOn]}>{b.toLocaleString()}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    rowText: { fontSize: 14, color: colors.text },
    pill: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: withAlpha(colors.text, 0.06) },
    pillOn: { backgroundColor: colors.accent },
    pillText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    pillTextOn: { color: '#fff' },
  });
}
