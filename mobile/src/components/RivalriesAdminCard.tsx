import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  adminRivalriesOverview,
  adminRivalryEngagement,
  adminSetRivalries,
  adminSetRivalryPushes,
  rivalryHex,
  type RivalriesOverview,
  type RivalryEngagement,
} from '../rivalries/rivalriesApi';

// Admin → Overview → Fitness → Rivalries (0411): the switch, how the invites
// do (sent, opened, joined, new accounts, hours to join), how people came in
// (an invite, the code, a club, the link), the fast lane, and each rivalry's
// sides with their averages. Start a rivalry from here. Test accounts left out
// of the people counts.

export function rivalriesSummary(o: RivalriesOverview): string {
  if (!o.config.enabled) return 'Off';
  if (!o.rivalries) return 'On · none yet';
  return `${o.live} live · ${o.members} on teams · ${o.joined} of ${o.invited} invites joined`;
}

export function RivalriesAdminCard({
  onLoaded,
  onCreate,
  onOpen,
}: {
  onLoaded?: (o: RivalriesOverview) => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<RivalriesOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [e, setE] = useState<RivalryEngagement | null>(null);

  useFocusEffect(
    useCallback(() => {
      adminRivalriesOverview()
        .then((d) => {
          setO(d);
          onLoaded?.(d);
        })
        .catch((e) => setErr(e instanceof Error ? e.message : 'Couldn’t load it.'));
      adminRivalryEngagement().then(setE).catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!o) return err ? <Text style={styles.small}>{err}</Text> : <ActivityIndicator color={colors.accent} />;
  const via = o.by_via ?? {};
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Text style={[styles.body, { flex: 1 }]}>Rivalries are on</Text>
        <Switch
          trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          value={o.config.enabled}
          disabled={saving}
          onValueChange={(v) => {
            setSaving(true);
            adminSetRivalries(v)
              .then((d) => {
                setO(d);
                onLoaded?.(d);
              })
              .catch(() => {})
              .finally(() => setSaving(false));
          }}
        />
      </View>
      <Button label="Start a rivalry" small onPress={onCreate} />

      <View style={styles.grid}>
        <Stat label="Invited" value={o.invited} styles={styles} />
        <Stat label="Emailed" value={o.sent} styles={styles} />
        <Stat label="Opened" value={o.opened} note={pct(o.opened, o.sent)} styles={styles} />
        <Stat label="Joined" value={o.joined} note={pct(o.joined, o.invited)} styles={styles} />
      </View>
      <Text style={styles.small}>
        {o.new_accounts} new accounts from invites · {o.link_signins} signed in by the link
        {o.median_hours_to_join != null ? ` · ${o.median_hours_to_join} h from email to joined (median)` : ''} · {o.nudges} nudges
      </Text>
      <Text style={styles.small}>
        On teams: {o.members} · by invite {via.invite ?? 0}, code {via.code ?? 0}, club {via.club ?? 0}, link {via.link ?? 0} · left {o.left}
      </Text>
      <Text style={styles.small}>
        Fast lane (Health + username, straight to the team): {o.fast_lane} started, {o.fast_done} finished
      </Text>

      {e ? (
        <View style={{ gap: 8 }}>
          <Text style={[styles.body, { fontFamily: font.headingSemibold }]}>Pushes, last 30 days</Text>
          {(
            [
              ['lead', 'rivalry_lead', 'The lead changed'],
              ['evening', 'rivalry_day', `The evening's standing, ${e.config.evening_hour > 12 ? e.config.evening_hour - 12 + ' PM' : e.config.evening_hour + ' AM'}`],
              ['final', 'rivalry_final', 'The result'],
            ] as const
          ).map(([key, kind, label]) => {
            const n = e.pushes[kind];
            const on = key === 'lead' ? e.config.push_lead : key === 'evening' ? e.config.push_evening : e.config.push_final;
            return (
              <View key={key} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.body}>{label}</Text>
                  <Text style={styles.small}>
                    {n ? `${n.sent} sent · ${n.opened} opened (${pct(n.opened, n.sent)})` : 'None sent yet'}
                  </Text>
                </View>
                <Switch
                  trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                  ios_backgroundColor={withAlpha(colors.text, 0.3)}
                  value={on}
                  onValueChange={(v) => adminSetRivalryPushes({ [key]: v }).then(setE).catch(() => {})}
                />
              </View>
            );
          })}
          <Text style={styles.small}>
            {e.lead_changes} lead changes · {e.shares} score cards shared by {e.sharers} · {e.push_off} turned rivalry pushes off
          </Text>
        </View>
      ) : null}

      {o.list.map((r) => (
        <Pressable key={r.id} onPress={() => onOpen(r.id)} style={styles.item} accessibilityRole="button">
          <View style={styles.row}>
            <Text style={[styles.body, { flex: 1, fontFamily: font.headingSemibold }]} numberOfLines={1}>
              {r.name}
            </Text>
            <Text style={styles.small}>{r.phase === 'on' ? 'live' : r.phase} · {r.days} d ›</Text>
          </View>
          {r.sides.map((x) => (
            <View key={x.name} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: rivalryHex(x.color) }]} />
              <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                {x.name} · {x.members} on · {x.joined}/{x.invited} invites
              </Text>
              <Text style={styles.body}>{x.total.toLocaleString()}</Text>
            </View>
          ))}
        </Pressable>
      ))}
    </View>
  );
}

function Stat({ label, value, note, styles }: { label: string; value: number; note?: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statNum}>{value.toLocaleString()}</Text>
      <Text style={styles.small}>
        {label}
        {note ? ` · ${note}` : ''}
      </Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    body: { fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, minWidth: 70, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statNum: { fontSize: 18, fontFamily: font.heading, color: colors.text },
    item: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1) },
    dot: { width: 10, height: 10, borderRadius: 5 },
  });
}
