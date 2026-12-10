import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPushAskOverview, PLACE_LABEL, type PushAskOverview } from '../notifications/pushAsk';

// Admin → Overview → Status → Asking for notifications (0358): who pushes
// can reach, and each place Hound asks (the welcome wizard, Today's card,
// and the moments: after a Fetch Trail run, joining a challenge, Play your
// turns): people shown it, who tapped Turn on, what their phone said, Not
// now. People, not taps; test accounts left out.
export function PushAskAdminCard({ onChanged }: { onChanged?: (o: PushAskOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PushAskOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getPushAskOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) => setError(e instanceof Error && /admin_push_ask_overview/.test(e.message) ? 'Run 0358_push_ask.sql to see these numbers.' : e instanceof Error ? e.message : 'Could not load it.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Asking for notifications</Text>
      <Text style={styles.note}>
        Besides the welcome wizard and Today&rsquo;s card, Hound asks right after a Fetch Trail run, joining a challenge or
        Play your turns: once a place, a day apart at least, only while the phone has never been asked. People, not taps;
        test accounts left out.
      </Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View>
          <Line label="Can get pushes (a phone registered)" value={`${data.reach.reachable} of ${data.reach.people}`} styles={styles} />
          <Line
            label="Can’t yet"
            value={`${data.reach.notAsked} never asked · ${data.reach.denied} said no · ${data.reach.allowedNoPhone} allowed, phone not registered · ${data.reach.unknown} not reported`}
            styles={styles}
          />
          <Line label="This week" value={`${data.week.asked} asked · ${data.week.granted} said yes`} styles={styles} />
          {data.places.map((p) => (
            <Line
              key={p.place}
              label={PLACE_LABEL[p.place] ?? p.place}
              value={`${p.shown} shown · ${p.yes} Turn on · ${p.granted} yes on the phone · ${p.denied} no · ${p.later} Not now${p.shown7d ? ` · ${p.shown7d} this week` : ''}`}
              styles={styles}
            />
          ))}
        </View>
      )}
    </Card>
  );
}

function Line({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    row: { paddingVertical: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
  });
}
