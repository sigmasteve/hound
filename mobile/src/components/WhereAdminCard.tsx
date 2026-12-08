import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { flagOf, getRegionalOverview, getWhereOverview, type RegionalOverview, type WhereOverview } from '../admin/whereOverview';

// Admin → Overview → Status → Where people are (0350; Steve, Dec 2026:
// "I'm going to get ready to market this worldwide"): countries from each
// phone's time zone (sent on every open), or its region setting when the
// zone says nothing. No GPS. Test accounts are left out.
export function WhereAdminCard({ onChanged }: { onChanged?: (o: WhereOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<WhereOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [regional, setRegional] = useState<RegionalOverview | null>(null);

  useFocusEffect(
    useCallback(() => {
      getRegionalOverview().then(setRegional);
      getWhereOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) => setError(e instanceof Error && /admin_where_overview/.test(e.message) ? 'Run 0350_where_people_are.sql to see these numbers.' : e instanceof Error ? e.message : 'Could not load it.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const shown = data ? (all ? data.byCountry : data.byCountry.slice(0, 10)) : [];
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Where people are</Text>
      <Text style={styles.note}>From each phone’s time zone (America/Toronto is Canada), or its region setting when the zone doesn’t say. No GPS. Test accounts left out.</Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={{ gap: 4 }}>
          <View style={styles.row}>
            <Text style={styles.label}>Known</Text>
            <Text style={styles.value}>
              {data.known.toLocaleString()} of {data.people.toLocaleString()} people · {data.countries} {data.countries === 1 ? 'country' : 'countries'}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>New this week</Text>
            <Text style={styles.value}>{data.newByCountry7d.length ? data.newByCountry7d.slice(0, 6).map((c) => `${flagOf(c.code)} ${c.new}`).join('  ') : 'None'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Phone set up in one country, now in another</Text>
            <Text style={styles.value}>
              {data.elsewhere} · region known for {data.withRegion.toLocaleString()}
            </Text>
          </View>
          <View style={[styles.row, { gap: 6 }]}>
            <View style={styles.head}>
              <Text style={[styles.label, { flex: 1 }]}>Country</Text>
              <Text style={[styles.label, styles.num]}>People</Text>
              <Text style={[styles.label, styles.num]}>Active</Text>
              <Text style={[styles.label, styles.num]}>New</Text>
            </View>
            {shown.map((c) => (
              <View key={c.code} style={styles.head}>
                <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                  {flagOf(c.code)} {c.name}
                </Text>
                <Text style={[styles.small, styles.num]}>{c.people.toLocaleString()}</Text>
                <Text style={[styles.small, styles.num]}>{c.active7d.toLocaleString()}</Text>
                <Text style={[styles.small, styles.num]}>{c.new7d.toLocaleString()}</Text>
              </View>
            ))}
            {data.byCountry.length > 10 && (
              <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button">
                <Text style={styles.more}>{all ? 'Fewer' : `All ${data.byCountry.length} countries`}</Text>
              </Pressable>
            )}
            <Text style={styles.note}>Active and new: the last 7 days.</Text>
          </View>
          {regional && (
            <>
              <View style={styles.row}>
                <Text style={styles.label}>Distances in (0351)</Text>
                <Text style={styles.value}>
                  {regional.km.toLocaleString()} km · {regional.mi.toLocaleString()} miles · the rest haven’t opened the new version yet
                </Text>
              </View>
              <View style={[styles.row, { gap: 6 }]}>
                <Text style={styles.label}>Globals for some countries</Text>
                {regional.regional.length === 0 ? (
                  <Text style={styles.small}>None yet. Create → Global → Who sees it.</Text>
                ) : (
                  regional.regional.map((c) => (
                    <View key={c.name + c.endsAt} style={styles.head}>
                      <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                        {c.countries.map(flagOf).join('')} {c.name}
                      </Text>
                      <Text style={[styles.small, styles.num]}>{c.players}</Text>
                    </View>
                  ))
                )}
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Turned on another country’s holiday</Text>
                <Text style={styles.value}>{regional.holidayOptIns.toLocaleString()}</Text>
              </View>
            </>
          )}
          <View style={[styles.row, { gap: 6 }]}>
            <Text style={styles.label}>Top time zones, and the time there now (for timing a push)</Text>
            {data.byZone.map((z) => (
              <View key={z.zone} style={styles.head}>
                <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                  {z.country ? `${flagOf(z.country)} ` : ''}
                  {z.zone.replace(/_/g, ' ')}
                </Text>
                <Text style={[styles.small, styles.num]}>{z.people}</Text>
                <Text style={[styles.small, { width: 78, textAlign: 'right' }]}>{z.now}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    row: { paddingVertical: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    small: { fontSize: 13.5, color: colors.text },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    num: { width: 52, textAlign: 'right' },
    more: { fontSize: 13.5, color: colors.accentActive, fontFamily: font.headingSemibold, paddingTop: 4 },
  });
}
