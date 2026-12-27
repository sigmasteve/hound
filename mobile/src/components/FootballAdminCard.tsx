import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { HowToPlayAdminLine } from './HowToPlay';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getFootballOverview, setFootballConfig, type FootballOverview } from '../challenges/footballApi';

// Admin → Overview → Games → Punt, Pass & Kick (0298): games running, who
// played this week, tries by event, Breakaway runs and touchdowns, the
// average day's score and the week's longest run. Since 0482: how the tries
// were played (Swipe in 3D or the Meter) and the swipes' timing, the
// sponsor's golden balls, coffin-corner box and visits, and its numbers.
export function FootballAdminCard({ onChanged }: { onChanged?: (o: FootballOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<FootballOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getFootballOverview()
        .then((d) => {
          setData(d);
          if (d) onChanged?.(d);
        })
        .catch(() => setData(null));
    }, [onChanged]),
  );

  const reload = () =>
    getFootballOverview()
      .then((d) => {
        setData(d);
        if (d) onChanged?.(d);
      })
      .catch(() => {});
  const bump = async (key: 'visitTries' | 'goldMult' | 'boxMult', v: number) => {
    try {
      await setFootballConfig({ [key]: v });
      reload();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    }
  };
  const stepper = (label: string, value: number, step: number, min: number, max: number, key: 'visitTries' | 'goldMult' | 'boxMult', unit = '') => (
    <View style={styles.stepRow}>
      <Text style={[styles.note, { flex: 1 }]}>{label}</Text>
      <Pressable onPress={() => value - step >= min && bump(key, Math.round((value - step) * 10) / 10)} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Less: ${label}`}>
        <Text style={styles.value}>−</Text>
      </Pressable>
      <Text style={[styles.value, { minWidth: 40, textAlign: 'center' }]}>
        {unit}
        {value}
      </Text>
      <Pressable onPress={() => value + step <= max && bump(key, Math.round((value + step) * 10) / 10)} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`More: ${label}`}>
        <Text style={styles.value}>+</Text>
      </Pressable>
    </View>
  );

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Punt, Pass &amp; Kick</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0297_football_kind.sql and then 0298_football.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games running', String(data.gamesLive))}
            {stat('ever played', String(data.players))}
            {stat('played this week', String(data.players7d))}
          </View>
          <View style={styles.grid}>
            {stat('punts this week', String(data.tries7d.punt))}
            {stat('passes', String(data.tries7d.pass))}
            {stat('kicks', String(data.tries7d.kick))}
          </View>
          <View style={styles.grid}>
            {stat('punts with backspin', String(data.puntSpin7d.back))}
            {stat('no spin', String(data.puntSpin7d.none))}
            {stat('topspin', String(data.puntSpin7d.top))}
          </View>
          <View style={styles.grid}>
            {stat('Breakaway runs', String(data.runs7d))}
            {stat('touchdowns', String(data.tds7d))}
            {stat('longest run', data.bestRun7d != null ? `${data.bestRun7d} yds` : '–')}
          </View>
          {data.via7d && (
            <>
              <View style={styles.grid}>
                {stat('tries swiped (3D)', String(data.via7d.swipe))}
                {stat('on the meter', String(data.via7d.meter))}
                {stat('people swiping', String(data.via7d.swipers))}
              </View>
              <View style={styles.grid}>
                {stat('perfect timing', String(data.via7d.perfect))}
                {stat('good', String(data.via7d.good))}
                {stat('early / late', `${data.via7d.early} / ${data.via7d.late}`)}
              </View>
              <Text style={styles.note}>
                Average try: swiped {data.via7d.avgSwipe ?? '–'}, meter {data.via7d.avgMeter ?? '–'}
                {data.via7d.older > 0 ? ` · ${data.via7d.older} from an older app` : ''}.
              </Text>
            </>
          )}
          {data.sponsor7d && (
            <View style={styles.grid}>
              {stat('golden balls', String(data.sponsor7d.gold))}
              {stat('punts in the box', String(data.sponsor7d.box))}
              {stat('sponsor visits (+try)', String(data.sponsor7d.visits))}
            </View>
          )}
          {data.config && (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>The sponsor&rsquo;s numbers (Publish → Sponsors puts one on Punt, Pass &amp; Kick)</Text>
              {stepper('Extra tries for a visit (0 is off)', data.config.visitTries, 1, 0, 5, 'visitTries')}
              {stepper('Golden ball (the day’s first try)', data.config.goldMult, 0.5, 1, 5, 'goldMult', '×')}
              {stepper('A punt in their box', data.config.boxMult, 0.5, 1, 5, 'boxMult', '×')}
            </View>
          )}
          <HowToPlayAdminLine game="ppk3d" />
          <Text style={styles.note}>
            Average day&rsquo;s score this week: {data.avgDayScore7d != null ? Math.round(data.avgDayScore7d) : '–'} points. Pick a Global&rsquo;s events (punt, pass,
            kick, Breakaway) when you publish it.
          </Text>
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
    stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stepBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
  });
}
