import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getPrizesOverview, type PrizeGlobalRow } from '../sponsors/sponsorPrizes';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilePdfIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useWideWeb } from '../web/wideFrame';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindName } from '../discover/discoverCatalog';
import type { ChallengeKind } from '../data/sampleData';
import {
  STATUS_WORD,
  dateWords,
  getSponsorFullReport,
  noteSponsorReport,
  placementName,
  rangeWords,
  rateWords,
  surfaceName,
  timeWords,
  type PlacementCount,
  type SponsorFullReport,
} from '../sponsors/sponsorReport';
import { prizeLine, shareSponsorPdf } from '../sponsors/sponsorPdf';
import { seenTime } from '../sponsors/sponsorApi';
import { DEAL_STATUS_WORD, getSponsorValue, money, valueLines, type SponsorValue, type ValueItem } from '../sponsors/sponsorMoney';
import { SponsorDealSheet, type DealTarget } from '../components/SponsorDealSheet';

// One sponsor's report (0370; Steve, Dec 2026: "build the mechanisms to get
// to the reports easy for me, as well as make a shareable PDF"): every game
// it's on and every Global it sponsors, for the dates picked, and Share PDF
// pinned at the bottom. Reached from Overview → Games → Sponsor reports,
// Publish → Sponsors, a Global's row and Needs you.

type Range = 'all' | '30' | '7' | 'month';
const RANGES: { id: Range; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'month', label: 'This month' },
  { id: '30', label: '30 days' },
  { id: '7', label: '7 days' },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function datesFor(r: Range): { from: string | null; to: string | null } {
  const now = new Date();
  if (r === 'all') return { from: null, to: null };
  if (r === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
  const days = r === '7' ? 6 : 29;
  return { from: iso(new Date(now.getTime() - days * 86_400_000)), to: iso(now) };
}

export function SponsorReportScreen({ sponsorId, onBack }: { sponsorId: string; onBack: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { wide } = useWideWeb();
  const [range, setRange] = useState<Range>('all');
  const [r, setR] = useState<SponsorFullReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // What they paid against what it brought (0371), and whether the PDF
  // carries it.
  const [value, setValue] = useState<SponsorValue | null>(null);
  const [withValue, setWithValue] = useState(true);
  const [deal, setDeal] = useState<DealTarget | null>(null);
  const loadValue = useCallback(() => {
    getSponsorValue(sponsorId)
      .then(setValue)
      .catch(() => setValue(null));
  }, [sponsorId]);
  useEffect(loadValue, [loadValue]);
  // Their prizes on each Global (0391): counts only.
  const [prizes, setPrizes] = useState<PrizeGlobalRow[]>([]);
  useEffect(() => {
    getPrizesOverview(sponsorId)
      .then((o) => setPrizes(o?.globals ?? []))
      .catch(() => {});
  }, [sponsorId]);

  const load = useCallback(() => {
    setError(null);
    const { from, to } = datesFor(range);
    getSponsorFullReport(sponsorId, from, to)
      .then(setR)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the report.'));
  }, [sponsorId, range]);
  useEffect(load, [load]);
  useEffect(() => noteSponsorReport(sponsorId, 'open'), [sponsorId]);

  const share = async () => {
    if (!r || sharing) return;
    setSharing(true);
    try {
      await shareSponsorPdf(r, withValue && value && value.booked > 0 ? value : null, prizes);
      noteSponsorReport(sponsorId, 'pdf', r.from, r.to);
    } catch (e) {
      Alert.alert('Couldn’t make the PDF', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSharing(false);
    }
  };

  const tile = (big: string, label: string) => (
    <View key={label} style={styles.tile}>
      <Text style={styles.tileBig} numberOfLines={1} adjustsFontSizeToFit>
        {big}
      </Text>
      <Text style={styles.small}>{label}</Text>
    </View>
  );

  const placementRows = (by: Record<string, PlacementCount>, withTime: boolean) => {
    const rows = Object.entries(by).sort((a, b) => b[1].views - a[1].views);
    if (rows.length === 0) return <Text style={styles.small}>Not seen yet in these dates.</Text>;
    const max = Math.max(1, ...rows.map(([, p]) => p.views));
    return rows.map(([key, p]) => (
      <View key={key} style={{ gap: 3 }}>
        <Text style={styles.label} numberOfLines={2}>
          {placementName(key)}
        </Text>
        <Text style={styles.small}>
          {p.views.toLocaleString()} seen · {p.people.toLocaleString()} people{withTime && p.seconds ? ` · ${seenTime(p.seconds)} on screen` : ''} · {p.taps} taps
        </Text>
        <View style={styles.barBack}>
          <View style={[styles.bar, { width: `${(p.views / max) * 100}%`, backgroundColor: r?.sponsor.color ?? colors.accent }]} />
        </View>
      </View>
    ));
  };

  const maxDay = r ? Math.max(1, ...r.days.map((d) => d.views)) : 1;

  // One thing they bought, its price (or Set price) and what it brought.
  const itemName = (i: ValueItem) => (i.kind === 'game' ? surfaceName(i.name as never) : i.kind === 'other' ? i.label ?? 'Other' : i.name);
  const itemRow = (i: ValueItem) => {
    const v = i.amount != null ? valueLines(i.amount, i.people, i.views, i.taps, value?.currency) : null;
    const open = () =>
      setDeal({
        sponsorId,
        title: itemName(i),
        campaignId: i.kind === 'game' ? i.refId : null,
        challengeId: i.kind === 'global' ? i.refId : null,
        dealId: i.dealId,
        label: i.label,
        amount: i.amount,
        status: i.status,
        invoicedOn: i.invoicedOn,
        paidOn: i.paidOn,
        note: i.note,
      });
    return (
      <Pressable key={`${i.kind}:${i.refId ?? i.dealId}`} onPress={open} style={styles.payRow} accessibilityRole="button" accessibilityLabel={`Price for ${itemName(i)}`}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={styles.label} numberOfLines={1}>
            {i.kind === 'global' ? 'Global · ' : ''}
            {itemName(i)}
          </Text>
          <Text style={styles.small} numberOfLines={2}>
            {i.startsAt && i.kind !== 'other' ? `${rangeWords(i.startsAt, i.endsAt ?? i.startsAt)} · ` : ''}
            {i.kind === 'other' ? (i.note ?? 'A payment on its own') : `${i.people.toLocaleString()} people · ${i.views.toLocaleString()} seen · ${i.taps} taps`}
            {v && i.kind !== 'other' ? ` · ${v.perPerson} a person` : ''}
          </Text>
        </View>
        {i.amount != null ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.price}>{money(i.amount, value?.currency)}</Text>
            <Text style={[styles.small, i.status === 'paid' ? { color: colors.green } : null]}>
              {i.status ? DEAL_STATUS_WORD[i.status] : ''}
            </Text>
          </View>
        ) : (
          <Text style={styles.link}>Set price</Text>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <BackRow label="Back" onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.scroll, wide && styles.scrollWide]}>
        {r && (
          <View style={[styles.hero, { backgroundColor: r.sponsor.color }]}>
            {r.sponsor.logo ? <Image source={{ uri: r.sponsor.logo }} style={styles.logo} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.heroName} numberOfLines={1}>
                {r.sponsor.name}
              </Text>
              <Text style={styles.heroSub}>Sponsor report · {rangeWords(r.from, r.to)}</Text>
            </View>
          </View>
        )}
        <View style={styles.chips}>
          {RANGES.map((x) => (
            <Pressable
              key={x.id}
              onPress={() => setRange(x.id)}
              style={[styles.chip, range === x.id && styles.chipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: range === x.id }}
            >
              <Text style={[styles.chipText, range === x.id && { color: colors.bg }]}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : !r ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 30 }} />
        ) : (
          <>
            <View style={styles.tiles}>
              {tile(r.totals.people.toLocaleString(), 'people reached')}
              {tile(r.totals.views.toLocaleString(), 'times seen')}
              {tile(r.totals.taps.toLocaleString(), 'link taps')}
              {tile(rateWords(r.totals.taps, r.totals.views), 'tap rate')}
            </View>
            <Text style={styles.small}>
              {r.totals.games} {r.totals.games === 1 ? 'game' : 'games'} and {r.totals.globals} Global{' '}
              {r.totals.globals === 1 ? 'challenge' : 'challenges'}
              {r.totals.seconds > 0 ? ` · on screen ${timeWords(r.totals.seconds)} on the games` : ''}
              {r.lastSent ? ` · last PDF sent ${dateWords(r.lastSent)}` : ' · no PDF sent yet'}
            </Text>

            {value && (
              <View style={styles.card}>
                <Text style={text.h4}>What they paid</Text>
                <View style={styles.tiles}>
                  {tile(money(value.booked, value.currency), 'booked')}
                  {tile(money(value.paid, value.currency), 'paid')}
                  {tile(money(value.owed, value.currency), 'still owed')}
                </View>
                {value.booked > 0 ? (
                  (() => {
                    const v = valueLines(value.booked, value.people, value.views, value.taps, value.currency);
                    return (
                      <Text style={styles.extra}>
                        {v.perPerson} a person reached · {v.perThousand} a 1,000 views · {v.perTap} a link tap
                      </Text>
                    );
                  })()
                ) : (
                  <Text style={styles.small}>No prices yet. Set one on each game or Global they’re on.</Text>
                )}
                <Text style={styles.small}>Each price against everything that game or Global brought over its whole run.</Text>
                {value.items.map((i) => itemRow(i))}
                <Pressable
                  onPress={() => setDeal({ sponsorId, title: 'A payment' })}
                  style={styles.addPay}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>+ Add a payment not tied to one game (a package)</Text>
                </Pressable>
                {value.booked > 0 && (
                  <View style={styles.rowBetween}>
                    <Text style={[styles.label, { flex: 1 }]}>Put the price and its value in the PDF</Text>
                    <Switch
                      value={withValue}
                      onValueChange={setWithValue}
                      trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                      ios_backgroundColor={withAlpha(colors.text, 0.3)}
                      accessibilityLabel="Put the price and its value in the PDF"
                    />
                  </View>
                )}
              </View>
            )}

            {r.days.length > 0 && (
              <View style={styles.card}>
                <Text style={text.h4}>Day by day</Text>
                <View style={styles.chart}>
                  {r.days.map((d) => (
                    <View key={d.day} style={styles.chartCol}>
                      <View style={[styles.chartBar, { height: `${(d.views / maxDay) * 100}%`, backgroundColor: r.sponsor.color }]} />
                    </View>
                  ))}
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.small}>{dateWords(`${r.days[0].day}T12:00:00`)}</Text>
                  <Text style={styles.small}>Top day {maxDay.toLocaleString()} seen</Text>
                  <Text style={styles.small}>{dateWords(`${r.days[r.days.length - 1].day}T12:00:00`)}</Text>
                </View>
              </View>
            )}

            {/* On a computer (the web frame widens for this report), the games and Globals two across. */}
            <View style={wide ? styles.cols : styles.stack}>
            {r.games.map((g) => (
              <View key={g.id} style={wide ? styles.col : undefined}>
              <View style={[styles.card, wide && { flex: 1 }]}>
                <View style={styles.rowBetween}>
                  <Text style={text.h4}>{surfaceName(g.surface)}</Text>
                  <Text style={styles.small}>{STATUS_WORD[g.status] ?? g.status}</Text>
                </View>
                <Text style={styles.small}>{rangeWords(g.startsAt, g.endsAt)}</Text>
                <View style={styles.tiles}>
                  {tile(g.people.toLocaleString(), 'people')}
                  {tile(g.views.toLocaleString(), 'seen')}
                  {tile(seenTime(g.seconds), 'on screen')}
                  {tile(g.taps.toLocaleString(), `taps · ${rateWords(g.taps, g.views)}`)}
                </View>
                {placementRows(g.byPlacement, true)}
                {g.surface === 'range' ? (
                  <Text style={styles.extra}>
                    {g.target ? `The ${g.target}: hit ${g.targetHits.toLocaleString()} times · ` : ''}golden balls {g.goldenBalls.toLocaleString()} · bonus balls
                    for a visit {g.bonusBalls.toLocaleString()} to {g.visitors} people
                    {g.prizeNote ? ` · prize: ${g.prizeNote}` : ''}
                  </Text>
                ) : (
                  <Text style={styles.extra}>
                    Visit & keep going: {g.continues} · treats for a look: {g.treats.toLocaleString()} to {g.lookers} people
                  </Text>
                )}
              </View>
              </View>
            ))}

            {r.globals.map((g) => (
              <View key={g.id} style={wide ? styles.col : undefined}>
              <View style={[styles.card, wide && { flex: 1 }]}>
                <View style={styles.rowBetween}>
                  <Text style={[text.h4, { flex: 1 }]} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text style={styles.small}>{STATUS_WORD[g.status] ?? g.status}</Text>
                </View>
                <Text style={styles.small}>
                  Global · {kindName(g.kind as ChallengeKind)} · {rangeWords(g.startsAt, g.endsAt)}
                </Text>
                <View style={styles.tiles}>
                  {tile(g.players.toLocaleString(), 'players')}
                  {tile(g.people.toLocaleString(), 'reached')}
                  {tile(g.views.toLocaleString(), 'seen')}
                  {tile(g.taps.toLocaleString(), `taps · ${rateWords(g.taps, g.views)}`)}
                </View>
                {placementRows(g.byPlacement, false)}
                {g.hole && (
                  <Text style={styles.extra}>
                    Their hole, the {g.hole.hole}: played {g.hole.played} times, {g.hole.birdies} birdies, {g.hole.bones} Bones
                  </Text>
                )}
                {g.prizeNote ? <Text style={styles.extra}>Prize: {g.prizeNote}</Text> : null}
                {prizes.some((p) => p.id === g.id) && <Text style={styles.extra}>{prizeLine(prizes.find((p) => p.id === g.id)!)}</Text>}
              </View>
              </View>
            ))}
            </View>

            {r.games.length === 0 && r.globals.length === 0 && <Text style={styles.small}>Nothing of theirs ran in these dates.</Text>}
            <Text style={styles.small}>Counts only: nothing about who played goes to a sponsor. Test accounts are left out.</Text>
          </>
        )}
      </ScrollView>
      <SponsorDealSheet target={deal} onClose={() => setDeal(null)} onSaved={loadValue} />
      <View style={[styles.bottom, wide && styles.bottomWide]}>
        <Pressable
          onPress={() => void share()}
          disabled={!r || sharing}
          style={[styles.button, (!r || sharing) && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel="Share the report as a PDF"
        >
          {sharing ? <ActivityIndicator color="#fff" /> : <FilePdfIcon size={20} color="#fff" weight="bold" />}
          <Text style={styles.buttonText}>{sharing ? 'Making the PDF…' : 'Share PDF'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: 16, gap: 12, paddingBottom: 30 },
    scrollWide: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 24 },
    stack: { gap: 12 },
    cols: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    col: { flexGrow: 1, flexBasis: 440, flexDirection: 'row' },
    bottomWide: { width: '100%', maxWidth: 480, alignSelf: 'center' },
    hero: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16 },
    logo: { width: 48, height: 48, borderRadius: 10, backgroundColor: '#fff' },
    heroName: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 22 },
    heroSub: { color: 'rgba(255,255,255,0.9)', fontSize: 13 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { minHeight: 34, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    chipOn: { backgroundColor: colors.text, borderColor: colors.text },
    chipText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    error: { color: colors.amber, fontSize: 14 },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { flexGrow: 1, flexBasis: 72, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    tileBig: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.62) },
    label: { fontSize: 13, color: colors.text },
    extra: { fontSize: 13, color: colors.text },
    card: { gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.surface },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    barBack: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    bar: { height: 6, borderRadius: 3 },
    chart: { flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 1 },
    chartCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    chartBar: { borderTopLeftRadius: 2, borderTopRightRadius: 2, minHeight: 1 },
    payRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    price: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    link: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.accentActive },
    addPay: { minHeight: 40, justifyContent: 'center' },
    bottom: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
    button: { minHeight: 52, borderRadius: 16, backgroundColor: colors.accent, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15.5 },
  });
}
