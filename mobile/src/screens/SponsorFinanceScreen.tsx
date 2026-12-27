import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useWideWeb } from '../web/wideFrame';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { DEAL_STATUS_WORD, getSponsorFinance, money, valueLines, type SponsorFinance } from '../sponsors/sponsorMoney';
import { dateWords } from '../sponsors/sponsorReport';

// Every sponsor's money in one place (0371; Steve, Dec 2026: "a new
// Sponsor-based financial report that has what they paid and the activity
// generated. This will help in understanding their value"): booked, paid,
// owed and overdue; what's owed, oldest invoice first; each sponsor's spend
// against what it brought; the last 12 months. Prices are set on each
// sponsor's report.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function SponsorFinanceScreen({ onBack, onOpenSponsor }: { onBack: () => void; onOpenSponsor: (id: string) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The web frame widens for this screen on a computer (wideFrame.ts).
  const { wide } = useWideWeb();
  const [f, setF] = useState<SponsorFinance | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getSponsorFinance()
        .then((d) => (d ? setF(d) : setError('Run 0371_sponsor_money.sql to see sponsor finances.')))
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load them.'));
    }, []),
  );

  const tile = (big: string, label: string, warn?: boolean) => (
    <View key={label} style={styles.tile}>
      <Text style={[styles.tileBig, warn && { color: colors.amber }]} numberOfLines={1} adjustsFontSizeToFit>
        {big}
      </Text>
      <Text style={styles.small}>{label}</Text>
    </View>
  );

  const cur = f?.currency ?? 'USD';
  const maxMonth = f ? Math.max(1, ...f.months.map((m) => m.booked)) : 1;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <BackRow label="Back" onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.scroll, wide && { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 24 }]}>
        <Text style={text.h2}>Sponsor finances</Text>
        <Text style={styles.small}>What sponsors paid, what’s still owed, and what their money brought. Prices are set on each sponsor’s report.</Text>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : !f ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} />
        ) : (
          <>
            <View style={styles.tiles}>
              {tile(money(f.totals.booked, cur), 'booked')}
              {tile(money(f.totals.paid, cur), 'paid')}
              {tile(money(f.totals.owed, cur), 'still owed')}
              {tile(money(f.totals.overdue, cur), 'invoiced 30+ days ago', f.totals.overdue > 0)}
            </View>
            {f.totals.booked > 0 && (
              <Text style={styles.extra}>
                {(() => {
                  const v = valueLines(f.totals.booked, f.totals.people, f.totals.views, f.totals.taps, cur);
                  return `Across ${f.totals.sponsors} ${f.totals.sponsors === 1 ? 'sponsor' : 'sponsors'}: ${v.perPerson} a person reached · ${v.perThousand} a 1,000 views · ${v.perTap} a link tap`;
                })()}
              </Text>
            )}

            {f.owedList.length > 0 && (
              <View style={styles.card}>
                <Text style={text.h4}>Still owed</Text>
                {f.owedList.map((o) => {
                  const late = o.status === 'invoiced' && (o.days ?? 0) > 30;
                  return (
                    <Pressable key={o.dealId} onPress={() => onOpenSponsor(o.sponsorId)} style={styles.row} accessibilityRole="button">
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.label} numberOfLines={1}>
                          {o.sponsor} · {o.item}
                        </Text>
                        <Text style={[styles.small, late && { color: colors.amber }]}>
                          {DEAL_STATUS_WORD[o.status]}
                          {o.invoicedOn ? ` ${dateWords(`${o.invoicedOn}T12:00:00`)} · ${o.days} ${o.days === 1 ? 'day' : 'days'} ago` : ', not invoiced yet'}
                        </Text>
                      </View>
                      <Text style={styles.price}>{money(o.amount, cur)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.card}>
              <Text style={text.h4}>By sponsor</Text>
              {f.sponsors.length === 0 && <Text style={styles.small}>No prices yet. Open a sponsor’s report and set one on each game or Global.</Text>}
              {f.sponsors.map((s) => {
                const v = valueLines(s.booked, s.people, s.views, s.taps, cur);
                return (
                  <Pressable key={s.id} onPress={() => onOpenSponsor(s.id)} style={styles.row} accessibilityRole="button" accessibilityLabel={`${s.name} report`}>
                    {s.logo ? <Image source={{ uri: s.logo }} style={styles.logo} /> : <View style={[styles.logo, { backgroundColor: s.color }]} />}
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={styles.label} numberOfLines={1}>
                        {s.name}
                      </Text>
                      <Text style={styles.small} numberOfLines={2}>
                        {money(s.paid, cur)} paid{s.owed > 0 ? ` · ${money(s.owed, cur)} owed` : ''} · {s.people.toLocaleString()} people · {v.perPerson} a person · {v.perTap} a tap
                      </Text>
                    </View>
                    <Text style={styles.price}>{money(s.booked, cur)}</Text>
                    <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.card}>
              <Text style={text.h4}>The last 12 months</Text>
              <View style={styles.chart}>
                {f.months.map((m) => (
                  <View key={m.month} style={styles.chartCol}>
                    <View style={[styles.chartBar, { height: `${(m.booked / maxMonth) * 100}%`, backgroundColor: withAlpha(colors.accent, 0.35) }]}>
                      <View style={[styles.chartPaid, { height: `${m.booked > 0 ? (Math.min(m.paid, m.booked) / m.booked) * 100 : 0}%`, backgroundColor: colors.accent }]} />
                    </View>
                    <Text style={styles.month}>{MONTHS[Number(m.month.slice(5, 7)) - 1]?.slice(0, 1)}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.small}>Booked by when it ran; the solid part is paid. Top month {money(maxMonth, cur)}.</Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: 16, gap: 12, paddingBottom: 30 },
    error: { color: colors.amber, fontSize: 14 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { flexGrow: 1, flexBasis: 140, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    tileBig: { fontFamily: font.headingSemibold, fontSize: 20, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.62) },
    extra: { fontSize: 13, color: colors.text },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    price: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    card: { gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.surface },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    logo: { width: 30, height: 30, borderRadius: 8 },
    chart: { flexDirection: 'row', alignItems: 'flex-end', height: 110, gap: 4 },
    chartCol: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'stretch' },
    chartBar: { minHeight: 2, borderTopLeftRadius: 3, borderTopRightRadius: 3, justifyContent: 'flex-end', overflow: 'hidden' },
    chartPaid: { width: '100%' },
    month: { fontSize: 10.5, textAlign: 'center', color: withAlpha(colors.text, 0.55), marginTop: 3 },
  });
}
