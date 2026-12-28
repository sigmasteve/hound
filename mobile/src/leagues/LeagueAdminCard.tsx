import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { TIERS, adminSetLeagueConfig, getLeagueOverview, type LeagueOverview } from './leaguesApi';

// Admin → Overview → Fitness → Weekly leagues (0440): this week's leagues by
// tier and how many moved, last week's result (up / stayed / down, Bones,
// the moment seen and shared, came back the next week), the League screen's
// opens, the pushes sent and opened, and the switch and numbers.

export function LeagueAdminCard({ onLoaded }: { onLoaded?: (o: LeagueOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<LeagueOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    try {
      const x = await getLeagueOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Record<string, unknown>) => {
    setBusy(true);
    try {
      await adminSetLeagueConfig(p);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_league_overview') ? 'Run 0440 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const sw = (label: string, value: boolean, key: string) => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={(v) => save({ [key]: v })}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  const step = (label: string, value: number, onChange: (v: number) => void, min: number, max: number, by = 1) => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Pressable disabled={busy || value - by < min} onPress={() => onChange(value - by)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Less ${label}`}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>{value.toLocaleString()}</Text>
      <Pressable disabled={busy || value + by > max} onPress={() => onChange(value + by)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`More ${label}`}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
  const c = o.config;
  const w = o.this_week;
  const lw = o.last_week;
  const tiers = TIERS.map((t) => {
    const x = w.by_tier[String(t.tier)];
    return x ? `${t.name} ${x.people} (${x.leagues})` : null;
  })
    .filter(Boolean)
    .join(', ');
  const push = (k: string, l: string) => `${l}: ${o.pushes_30[k]?.sent ?? 0} sent, ${o.pushes_30[k]?.opened ?? 0} opened`;
  const opens = (k: string) => o.opens_7[k]?.people ?? 0;
  const place = c.bones_place ?? {};

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.stats}>
        {stat(w.people, 'in a league this week')}
        {stat(w.leagues, 'leagues')}
        {stat(w.moved, 'moved this week')}
      </View>
      <Text style={styles.sub}>{tiers ? `By tier (leagues): ${tiers}.` : 'No leagues yet this week.'}</Text>
      {o.leagues_now?.length ? (
        <Text style={styles.sub}>
          This Monday, with today's numbers:{' '}
          {o.leagues_now
            .map((l) => `${TIERS.find((t) => t.tier === l.tier)?.name ?? l.tier} of ${l.people}: ${l.up} up, ${l.down} down`)
            .join(' · ')}
          .
        </Text>
      ) : null}
      {lw ? (
        <Text style={styles.sub}>
          Week of {lw.week}: {lw.people} people, {lw.up} moved up, {lw.stay} stayed, {lw.down} moved down. {lw.bones.toLocaleString()} Bones. The result seen by {lw.seen},
          shared by {lw.shared}; {lw.came_back} were in a league the week after.
        </Text>
      ) : (
        <Text style={styles.sub}>No week has ended yet. Weeks end Monday at 12:00 UTC (7 AM in New York).</Text>
      )}
      <Text style={styles.sub}>
        League screen, last 7 days: {opens('open_today')} from Today, {opens('open_rank')} from Move rank, {opens('open_push')} from a push, {opens('how')} read How it
        works. {o.bones_paid.toLocaleString()} Bones paid in all, over {o.weeks} {o.weeks === 1 ? 'week' : 'weeks'}.
      </Text>
      <Text style={styles.sub}>
        {push('league_line', '"One step from moving up" pushes')}. {push('league_result', '"You’re moving up" pushes')}.
      </Text>
      <Text style={styles.h}>Settings</Text>
      {sw('Weekly leagues are on', c.enabled, 'enabled')}
      {sw('Sunday push when one or two places from the line', c.push_line, 'push_line')}
      {sw('Monday push for moving up or the top 3', c.push_result, 'push_result')}
      {step('People a league', c.size, (v) => save({ size: v }), 5, 100, 5)}
      {step('Move up each week', c.up, (v) => save({ up: v }), 0, 20)}
      {c.up_share != null ? step('…but at most this % of a league', c.up_share, (v) => save({ up_share: v }), 10, 100, 5) : null}
      <Text style={styles.sub}>Moving down: at most a third of a league.</Text>
      {step('Move down each week', c.down, (v) => save({ down: v }), 0, 20)}
      {step('Sunday push from (hour)', c.line_hour, (v) => save({ line_hour: v }), 9, 19)}
      {step('Bones for moving up', c.bones_up, (v) => save({ bones_up: v }), 0, 5000, 25)}
      {Object.keys(place)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => (
          <React.Fragment key={k}>{step(`Bones for place ${k}`, Number(place[k]), (v) => save({ bones_place: { ...place, [k]: v } }), 0, 5000, 10)}</React.Fragment>
        ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    err: { color: colors.amber, fontSize: 13 },
    h: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    label: { fontSize: 14, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
    stepTxt: { fontSize: 18, color: colors.text },
    stepVal: { minWidth: 48, textAlign: 'center', fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
  });
}
