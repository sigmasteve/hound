import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CaretRightIcon, PawPrintIcon } from 'phosphor-react-native';
import { daysLeftLine, leagueLine, useLeague } from '../leagues/leaguesApi';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { BackRow } from '../components/HomeButton';
import { SegmentedControl } from '../components/SegmentedControl';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { flagOf, ordinal } from '../regional/countries';
import { BOARD_COUNT_FROM } from './boardPlace';
import { getMoveRankBoard, type MoveRankBoard, type MoveRankPeriod, type MoveRankRow } from './moveRankApi';
import { getMoveCheckin, type MoveCheckin } from './moveBoardApi';

// Move rank (0355; Steve, Dec 2026: "This move rank should take us to an
// overall ranking card that gives a summary of folks on Hound, with country
// flag and place and any other things you can think of"). Today's Move rank
// tile opens it: your place on Hound and in your country, the top 10 with
// their flags, the countries, your friends and everyone together, today or
// over the last 7 days. Strangers show by their hound's name.

const MEDAL = ['#e0b84f', '#c4c8d6', '#c17f4f'];
const youColor = (mode: string) => (mode === 'light' ? '#9a5a0a' : '#f0b866');

function short(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 100_000) return `${Math.round(n / 1000)}k`;
  return n.toLocaleString();
}

function weekday(day: string, to: string): string {
  if (day === to) return 'today';
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: 'long' });
}

export function MoveRankScreen({ onBack, onLeague }: { onBack: () => void; onLeague?: () => void }) {
  const { colors, text, mode } = useTheme();
  // Weekly leagues (0440): your league this week, a row over the board.
  const league = useLeague();
  const YOU = youColor(mode);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [period, setPeriod] = useState<MoveRankPeriod>('today');
  const [boards, setBoards] = useState<Partial<Record<MoveRankPeriod, MoveRankBoard>>>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (p: MoveRankPeriod) => {
    try {
      const b = await getMoveRankBoard(p);
      setBoards((old) => ({ ...old, [p]: b }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load it.');
    }
  }, []);

  useEffect(() => {
    if (!boards[period]) load(period);
  }, [period, boards, load]);

  // The Move board check-in (0359, while Admin has it on): the gap to the
  // next place and what tomorrow's check-in pays at this place.
  const [checkin, setCheckin] = useState<MoveCheckin | null>(null);
  useEffect(() => {
    getMoveCheckin()
      .then((c) => setCheckin(c.on ? c : null))
      .catch(() => {});
  }, []);
  const gap = period === 'today' ? checkin?.today?.gap ?? null : null;

  const b = boards[period];
  const word = period === 'today' ? 'today' : 'this week';
  const before = period === 'today' ? 'yesterday' : 'the week before';

  const change = b?.me && b.me.before != null ? b.me.before - b.me.place : null;
  const meInTop = !!b?.top.some((r) => r.me);
  // Under 50 on the board, no head counts (Steve, Dec 2026: "hide the count
  // there as well"), as on Today's Move board (rank/boardPlace.ts).
  const few = (b?.hound.people ?? 0) < BOARD_COUNT_FROM;
  const maxAvg = Math.max(1, ...(b?.countries.map((c) => c.avg) ?? [1]));

  const row = (r: MoveRankRow) => (
    <View key={`${r.place}-${r.name}-${r.me}`} style={[styles.row, r.me && { backgroundColor: withAlpha(YOU, 0.12) }]}>
      <View style={[styles.placeDot, r.place <= 3 && { backgroundColor: MEDAL[r.place - 1] }]}>
        <Text style={[styles.placeText, r.place <= 3 && { color: '#1b1d29' }]}>{r.place}</Text>
      </View>
      <Text style={styles.flag}>{r.country ? flagOf(r.country) : '🌍'}</Text>
      <View style={styles.nameWrap}>
        <Text style={[styles.name, r.me && { color: YOU, fontFamily: font.headingSemibold }]} numberOfLines={1}>
          {r.name}
        </Text>
        {r.hound && <PawPrintIcon size={12} color={withAlpha(colors.text, 0.45)} weight="fill" />}
        {r.friend && <Text style={styles.tag}>friend</Text>}
      </View>
      <Text style={[styles.total, r.me && { color: YOU, fontFamily: font.headingSemibold }]}>{r.total.toLocaleString()}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Today" onBack={onBack} />
        <Text style={text.h4}>Move rank</Text>
        <Text style={styles.sub}>Steps + Move points, everyone on Hound</Text>
        <SegmentedControl
          options={[
            { value: 'today', label: 'Today' },
            { value: 'week', label: 'Last 7 days' },
          ]}
          value={period}
          onChange={setPeriod}
        />
      </View>
      {!b ? (
        error ? (
          <Text style={[styles.sub, { padding: 16 }]}>{error}</Text>
        ) : (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        )
      ) : (
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load(period);
                setRefreshing(false);
              }}
            />
          }
        >
          {league?.on && onLeague ? (
            <Pressable onPress={onLeague} accessibilityRole="button" accessibilityLabel={`Your league: ${leagueLine(league)}`}>
              <Card style={styles.leagueRow} elevated={false}>
                <Text style={styles.heroLine}>{leagueLine(league)} this week</Text>
                <Text style={[styles.small, { flex: 1 }]}>{daysLeftLine(league.daysLeft)}</Text>
                <CaretRightIcon size={14} color={withAlpha(colors.text, 0.5)} />
              </Card>
            </Pressable>
          ) : null}
          {/* You */}
          <Card style={{ gap: 10 }} elevated={false}>
            {b.me ? (
              <>
                <View style={styles.heroRow}>
                  <Text style={[styles.big, { color: YOU }]}>#{b.me.place.toLocaleString()}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.heroLine}>
                      {b.me.people >= BOARD_COUNT_FROM ? `of ${b.me.people.toLocaleString()} ` : ''}on Hound {word}
                    </Text>
                    {change != null ? (
                      <Text style={[styles.small, { color: change > 0 ? colors.green : change < 0 ? colors.amber : withAlpha(colors.text, 0.6) }]}>
                        {change > 0 ? `▲ ${change}` : change < 0 ? `▼ ${-change}` : 'Same place'} from {before}
                      </Text>
                    ) : (
                      <Text style={styles.small}>No place {before}</Text>
                    )}
                  </View>
                </View>
                {b.me.country && (
                  <Text style={styles.heroLine}>
                    {flagOf(b.me.country.code)} {ordinal(b.me.country.place)} in {b.me.country.name}{' '}
                    {few ? null : <Text style={styles.small}>of {b.me.country.people.toLocaleString()}</Text>}
                  </Text>
                )}
                <View style={styles.split}>
                  <Stat label="Steps" value={b.me.steps} styles={styles} />
                  <Text style={styles.op}>+</Text>
                  <Stat label="Move points" value={b.me.move} styles={styles} />
                  <Text style={styles.op}>=</Text>
                  <Stat label="Total" value={b.me.total} styles={styles} strong />
                </View>
                {b.best && b.best.place > 0 && (
                  <Text style={styles.small}>
                    Your best this week: {ordinal(b.best.place)}, {weekday(b.best.day, b.to)}
                  </Text>
                )}
                {gap && (
                  <View style={styles.gapBox}>
                    <View style={styles.gapHead}>
                      <Text style={styles.gapText}>
                        {gap.points.toLocaleString()} to pass {gap.name} for {ordinal(gap.place)}
                      </Text>
                    </View>
                    <View style={styles.gapBar}>
                      <View style={[styles.gapFill, { width: `${Math.max(4, Math.min(100, gap.share * 100))}%` }]} />
                    </View>
                    <Text style={styles.small}>{gap.walk}</Text>
                  </View>
                )}
                {period === 'today' && checkin?.today && checkin.today.bonesTomorrow > 0 && (
                  <Text style={styles.small}>
                    Tomorrow&rsquo;s check-in: +{checkin.today.bonesTomorrow} Bones if you finish {ordinal(checkin.today.place)}
                  </Text>
                )}
              </>
            ) : (
              <Text style={styles.small}>You’ll be on it once your steps sync {word}.</Text>
            )}
          </Card>

          {/* Everyone together */}
          <View style={styles.pills}>
            <Pill value={short(b.hound.total)} label="moved" styles={styles} />
            {few ? null : <Pill value={b.hound.people.toLocaleString()} label="people" styles={styles} />}
            <Pill value={b.hound.countries.toLocaleString()} label={b.hound.countries === 1 ? 'country' : 'countries'} styles={styles} />
            <Pill value={short(b.hound.avg)} label="average" styles={styles} />
          </View>

          {/* The top 10 */}
          <Card style={{ gap: 4 }} elevated={false}>
            <Text style={styles.head}>Top 10 {word}</Text>
            {b.top.map(row)}
            {b.me && !meInTop && (
              <>
                <Text style={styles.dots}>⋯</Text>
                {row({ place: b.me.place, name: 'You', hound: false, friend: false, me: true, country: b.me.country?.code ?? null, total: b.me.total })}
              </>
            )}
            {b.top.length === 0 && <Text style={styles.small}>Nobody yet {word}.</Text>}
          </Card>

          {/* Countries */}
          {b.countries.length > 0 && (
            <Card style={{ gap: 6 }} elevated={false}>
              <Text style={styles.head}>Countries</Text>
              <Text style={styles.small}>Ranked by the average per person, so a small country can lead.</Text>
              {b.countries.slice(0, 15).map((c) => (
                <View key={c.code} style={{ gap: 3 }}>
                  <View style={styles.cRow}>
                    <Text style={[styles.cPlace, c.mine && { color: YOU }]}>{c.place}</Text>
                    <Text style={[styles.name, { flex: 1 }, c.mine && { color: YOU, fontFamily: font.headingSemibold }]} numberOfLines={1}>
                      {flagOf(c.code)} {c.name}
                    </Text>
                    <Text style={styles.small}>
                      {few ? '' : `${c.people.toLocaleString()} ${c.people === 1 ? 'person' : 'people'}`}
                    </Text>
                    <Text style={[styles.total, { minWidth: 62 }]}>{short(c.avg)}</Text>
                  </View>
                  <View style={styles.barBack}>
                    <View style={[styles.bar, { width: `${Math.max(3, Math.round((c.avg / maxAvg) * 100))}%`, backgroundColor: c.mine ? YOU : colors.accent }]} />
                  </View>
                </View>
              ))}
            </Card>
          )}

          {/* Friends */}
          <Card style={{ gap: 4 }} elevated={false}>
            <Text style={styles.head}>You and your friends</Text>
            {b.friends.length > 1 ? (
              b.friends.map((f) => (
                <View key={`${f.place}-${f.name}`} style={[styles.row, f.me && { backgroundColor: withAlpha(YOU, 0.12) }]}>
                  <Text style={[styles.cPlace, f.me && { color: YOU }]}>{f.place}</Text>
                  <View style={[styles.face, f.me && { backgroundColor: YOU }]}>
                    <Text style={[styles.faceText, f.me && { color: mode === 'light' ? '#ffffff' : '#1b1d29' }]}>{(f.initials || f.name).slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={styles.nameWrap}>
                    <Text style={[styles.name, f.me && { color: YOU, fontFamily: font.headingSemibold }]} numberOfLines={1}>
                      {f.name} {f.country ? flagOf(f.country) : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.total, f.me && { color: YOU, fontFamily: font.headingSemibold }]}>{f.total.toLocaleString()}</Text>
                    <Text style={styles.tiny}>{ordinal(f.hound)} on Hound</Text>
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.small}>None of your friends has moved {word} yet. Add friends on the Friends tab to see them here.</Text>
            )}
          </Card>

          <Text style={styles.foot}>
            Everyone counts steps plus Move points, the same number as your Move ring. Anyone who isn’t your friend shows by their hound’s name. Countries come from each phone’s time zone.
          </Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Stat({ label, value, styles, strong }: { label: string; value: number; styles: Styles; strong?: boolean }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={[styles.statValue, strong && { fontFamily: font.headingSemibold }]}>{value.toLocaleString()}</Text>
      <Text style={styles.tiny}>{label}</Text>
    </View>
  );
}

function Pill({ value, label, styles }: { value: string; label: string; styles: Styles }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillValue}>{value}</Text>
      <Text style={styles.tiny} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    leagueRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    gapBox: { backgroundColor: withAlpha(colors.text, 0.05), borderRadius: 12, padding: 10, gap: 6 },
    gapHead: { flexDirection: 'row', justifyContent: 'space-between' },
    gapText: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    gapBar: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    gapFill: { height: 8, borderRadius: 4, backgroundColor: '#f08a24' },
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingBottom: 10, gap: 6 },
    body: { padding: 16, paddingTop: 4, gap: 12 },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    tiny: { fontSize: 11, color: withAlpha(colors.text, 0.55) },
    head: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6), marginBottom: 2 },
    heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    big: { fontSize: 44, lineHeight: 50, fontFamily: font.headingSemibold },
    heroLine: { fontSize: 15, color: colors.text },
    split: { flexDirection: 'row', alignItems: 'center', backgroundColor: withAlpha(colors.text, 0.05), borderRadius: 10, paddingVertical: 8, paddingHorizontal: 4 },
    op: { fontSize: 14, color: withAlpha(colors.text, 0.4) },
    statValue: { fontSize: 15, color: colors.text },
    pills: { flexDirection: 'row', gap: 8 },
    pill: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', gap: 2 },
    pillValue: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 8 },
    placeDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.08), alignItems: 'center', justifyContent: 'center' },
    placeText: { fontSize: 11.5, fontFamily: font.headingSemibold, color: colors.text },
    flag: { fontSize: 17 },
    nameWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
    name: { fontSize: 14.5, color: colors.text, flexShrink: 1 },
    tag: { fontSize: 10.5, color: colors.accent, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.5), borderRadius: 6, paddingHorizontal: 4, overflow: 'hidden' },
    total: { fontSize: 14, color: withAlpha(colors.text, 0.75), textAlign: 'right' },
    dots: { textAlign: 'center', color: withAlpha(colors.text, 0.4) },
    cRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cPlace: { width: 20, fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    barBack: { height: 5, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.07), marginLeft: 28 },
    bar: { height: 5, borderRadius: 3 },
    face: { width: 24, height: 24, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.12), alignItems: 'center', justifyContent: 'center' },
    faceText: { fontSize: 11, fontFamily: font.headingSemibold, color: colors.text },
    foot: { fontSize: 11.5, color: withAlpha(colors.text, 0.5), textAlign: 'center', paddingHorizontal: 8 },
  });
}
