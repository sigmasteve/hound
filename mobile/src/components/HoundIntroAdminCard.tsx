import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Hound → Meeting your hound (0483, On7-On8): for accounts
// made since it went on, who named their hound on the first Today (or kept
// Scout), who fed its free first meal in the Kennel, and who then made it
// theirs. Off puts Meet your hound back in the welcome wizard.

export interface HoundIntroOverview {
  enabled: boolean;
  days: number;
  people: number;
  sawName: number;
  named: number;
  kept: number;
  nameMinutes: number | null;
  sawHungry: number;
  tappedFeed: number;
  fed: number;
  fedHours: number | null;
  metDone: number;
  metSkipped: number;
  photo: number;
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function getHoundIntroOverview(): Promise<HoundIntroOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_hound_intro_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    enabled: d.enabled === true,
    days: num(d.days),
    people: num(d.people),
    sawName: num(d.saw_name),
    named: num(d.named),
    kept: num(d.kept),
    nameMinutes: d.name_minutes == null ? null : Number(d.name_minutes),
    sawHungry: num(d.saw_hungry),
    tappedFeed: num(d.tapped_feed),
    fed: num(d.fed),
    fedHours: d.fed_hours == null ? null : Number(d.fed_hours),
    metDone: num(d.met_done),
    metSkipped: num(d.met_skipped),
    photo: num(d.photo),
  };
}

// The fold's one line: "8 of 12 named, 6 fed".
export function houndIntroSummary(d: HoundIntroOverview): string {
  if (!d.enabled) return 'Off: the wizard names the hound';
  if (d.people === 0) return 'No new accounts since it went on';
  return `${d.named} of ${d.people} named, ${d.fed} fed`;
}

export function HoundIntroAdminCard({ onLoaded }: { onLoaded?: (d: HoundIntroOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<HoundIntroOverview | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getHoundIntroOverview()
      .then((d) => {
        setData(d);
        if (d) onLoaded?.(d);
      })
      .catch(() => setData(null));
  }, [onLoaded]);
  useFocusEffect(load);

  const setOn = async (on: boolean) => {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_hound_intro', { p_enabled: on });
    setBusy(false);
    if (error) Alert.alert('Couldn’t save', error.message);
    load();
  };

  const pct = (n: number, of: number) => (of > 0 ? ` (${Math.round((n / of) * 100)}%)` : '');
  const rows: [string, string][] = data
    ? [
        ['New accounts since it went on', `${data.people}`],
        ['Saw the name card on Today', `${data.sawName}${pct(data.sawName, data.people)}`],
        ['Named their hound', `${data.named}${pct(data.named, data.people)}`],
        ['Kept Scout', `${data.kept}`],
        ['Minutes from sign-up to a name (median)', data.nameMinutes == null ? '–' : `${data.nameMinutes}`],
        ['Saw the hound hungry', `${data.sawHungry}`],
        ['Tapped Feed on Today', `${data.tappedFeed}`],
        ['Fed the first meal', `${data.fed}${pct(data.fed, data.people)}`],
        ['Hours from sign-up to feeding (median)', data.fedHours == null ? '–' : `${data.fedHours}`],
        ['Made it theirs (Done · Later)', `${data.metDone} · ${data.metSkipped}`],
        ['Used a photo of their dog', `${data.photo}`],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Meeting your hound</Text>
      <Text style={styles.small}>
        New accounts name their hound on the first Today instead of in sign-up. For its first {data?.days ?? 7} days it&rsquo;s hungry
        until its first meal, free in the Kennel, and that visit opens &ldquo;make it yours&rdquo;. Test accounts left out.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0483_hound_intro.sql to see these numbers.</Text>
      ) : (
        <>
          <View style={[styles.row, styles.switchRow]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>Name and feed after sign-up</Text>
              <Text style={styles.small}>Off puts Meet your hound back in the welcome wizard.</Text>
            </View>
            <Switch
              value={data.enabled}
              disabled={busy}
              onValueChange={(v) => void setOn(v)}
              trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
              accessibilityLabel="Name and feed after sign-up"
            />
          </View>
          {rows.map(([k, v]) => (
            <View key={k} style={styles.row}>
              <Text style={styles.label}>{k}</Text>
              <Text style={styles.value}>{v}</Text>
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontFamily: font.heading, fontSize: 14.5, color: colors.text },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}
