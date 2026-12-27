import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useFocusEffect } from '@react-navigation/native';
import { CaretRightIcon, ChartLineUpIcon } from 'phosphor-react-native';
import { Avatar } from './Avatar';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import {
  getEngagement,
  getEngagementPeople,
  type Engagement,
  type OpenedPeriod,
  type OpenedPerson,
} from '../admin/engagement';
import type { AdminUserSummary } from '../admin/adminApi';
import { getBountiesOverview, type BountiesOverview } from '../bounties/bountiesApi';

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Admin → Engagement (0113_admin_engagement.sql): whether people keep
// opening Hound, how far new members get through setup, who comes back,
// and what got used in the last 7 days. Reloads each time Admin comes
// into view. Tap an "Opened the app" tile for who it counted (0445).
export function EngagementAdminCard({ onOpenUser }: { onOpenUser?: (u: AdminUserSummary) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<Engagement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bounties on steps or Move points (0309).
  const [bountyKinds, setBountyKinds] = useState<BountiesOverview | null>(null);
  // The tile whose people are listed under the tiles, if any.
  const [period, setPeriod] = useState<OpenedPeriod | null>(null);
  const periodRef = useRef<OpenedPeriod | null>(null);
  periodRef.current = period;
  const [people, setPeople] = useState<OpenedPerson[] | null>(null);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const loadPeople = useCallback((p: OpenedPeriod) => {
    setPeople(null);
    setPeopleError(null);
    getEngagementPeople(p)
      .then(setPeople)
      .catch((e) => setPeopleError(e instanceof Error ? e.message : 'Could not load who opened Hound.'));
  }, []);

  const pickPeriod = (p: OpenedPeriod) => {
    setShowAll(false);
    if (period === p) {
      setPeriod(null);
      return;
    }
    setPeriod(p);
    loadPeople(p);
  };

  useFocusEffect(
    useCallback(() => {
      getBountiesOverview().then(setBountyKinds);
      getEngagement()
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load engagement.'));
      if (periodRef.current) loadPeople(periodRef.current);
    }, [loadPeople]),
  );

  return (
    <Card style={{ gap: 14 }} elevated={false}>
      <View style={styles.header}>
        <ChartLineUpIcon size={18} color={colors.accent} />
        <Text style={[text.h4, { flex: 1 }]}>Engagement</Text>
        {data && <Text style={styles.footNote}>{data.members.toLocaleString()} members</Text>}
      </View>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={{ gap: 8 }}>
            <Text style={styles.section}>OPENED THE APP</Text>
            <View style={styles.tiles}>
              {(
                [
                  ['day', 'Today', data.active.day],
                  ['week', 'Last 7 days', data.active.week],
                  ['month', 'Last 30 days', data.active.month],
                ] as const
              ).map(([key, label, value]) => (
                <Pressable
                  key={key}
                  onPress={() => pickPeriod(key)}
                  style={[styles.tile, period === key && styles.tileOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === key }}
                  accessibilityLabel={`${value} opened Hound, ${label}. Show who`}
                >
                  <Text style={styles.tileValue}>{value.toLocaleString()}</Text>
                  <Text style={styles.tileLabel}>{label} ›</Text>
                </Pressable>
              ))}
            </View>
            {period && (
              <OpenedList
                period={period}
                people={people}
                error={peopleError}
                showAll={showAll}
                onShowAll={() => setShowAll(true)}
                onOpenUser={onOpenUser}
                styles={styles}
                colors={colors}
              />
            )}
            <DailyBars daily={data.daily} styles={styles} />
            {/* 0311: any visit on any screen, on each person's own calendar day. */}
            <Text style={styles.footNote}>
              Anyone who opened Hound, on any screen, on their own calendar day, counted the moment it opens. Tap a number
              for who.
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.section}>NEW MEMBERS, LAST 30 DAYS · {data.newMembers.joined}</Text>
            {(
              [
                ['Connected health', data.newMembers.health],
                ['Said how they’ll use Hound', data.newMembers.uses],
                ['Set their goals', data.newMembers.goals],
                ['Allowed notifications', data.newMembers.notifications],
                ['Added a friend', data.newMembers.friend],
                ['Joined a challenge', data.newMembers.challenge],
                ['Finished setup', data.newMembers.finishedSetup],
                ['Hound as avatar', data.newMembers.houndAvatar],
              ] as const
            ).map(([label, value]) => (
              <Funnel key={label} label={label} part={value} whole={data.newMembers.joined} styles={styles} />
            ))}
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.section}>COMING BACK</Text>
            <Funnel
              label="Opened it the day after joining"
              part={data.cameBack.nextDay}
              whole={data.cameBack.nextDayOf}
              styles={styles}
            />
            <Funnel
              label="Opened it in their second week"
              part={data.cameBack.secondWeek}
              whole={data.cameBack.secondWeekOf}
              styles={styles}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={styles.section}>LAST 7 DAYS</Text>
            <View style={styles.grid}>
              {(
                [
                  ['Goal days', data.week.goalDays],
                  ['Hounds treated or fed', data.week.treats],
                  ['Kennel items bought', data.week.kennelItems],
                  ['Bone Digs', data.week.boneDigs],
                  ['Bounties posted', data.week.bounties],
                  ['Challenges started', data.week.challenges],
                  ['Global challenge joins', data.week.globalJoins],
                  ['Sponsor link taps', data.week.sponsorTaps],
                ] as const
              ).map(([label, value]) => (
                <View key={label} style={styles.gridCell}>
                  <Text style={styles.cellValue}>{value.toLocaleString()}</Text>
                  <Text style={styles.cellLabel}>{label}</Text>
                </View>
              ))}
            </View>
            {bountyKinds && (
              <Text style={styles.footNote}>
                Bounties this week: {bountyKinds.steps7d} on steps ({bountyKinds.claimedSteps7d} won) · {bountyKinds.move7d} on Move
                points ({bountyKinds.claimedMove7d} won, {bountyKinds.postersMove7d} posting them)
              </Text>
            )}
          </View>

          {/* Which dog people picked (0133): the plain hound, and each
              breed as wearing now / ever bought. */}
          <View style={{ gap: 6 }}>
            <Text style={styles.section}>HOUNDS · {data.kennel.kennels.toLocaleString()} KENNELS</Text>
            <View style={styles.grid}>
              <View style={styles.gridCell}>
                <Text style={styles.cellValue}>{data.kennel.hound.toLocaleString()}</Text>
                <Text style={styles.cellLabel}>Hound</Text>
              </View>
              {data.kennel.breeds.map((b) => (
                <View key={b.id} style={styles.gridCell}>
                  <Text style={styles.cellValue}>
                    {b.wearing.toLocaleString()}
                    <Text style={styles.cellLabel}> · {b.bought.toLocaleString()} bought</Text>
                  </Text>
                  <Text style={styles.cellLabel}>{b.name}</Text>
                </View>
              ))}
            </View>
          </View>

          <Text style={styles.footNote}>
            Coming back counts people who joined 2–31 days ago (day after) and 2–8 weeks ago (second week).
          </Text>
        </>
      )}
    </Card>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// People who opened the app each of the last 14 days.
function DailyBars({ daily, styles }: { daily: Engagement['daily']; styles: Styles }) {
  const max = Math.max(1, ...daily.map((d) => d.people));
  if (daily.length === 0) return null;
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.bars} accessibilityLabel={`Daily opens: ${daily.map((d) => d.people).join(', ')}`}>
        {daily.map((d, i) => (
          <View key={d.day} style={styles.barCol}>
            <View style={[styles.bar, i === daily.length - 1 && styles.barToday, { height: `${Math.max(4, (d.people / max) * 100)}%` }]} />
          </View>
        ))}
      </View>
      <View style={styles.barLabels}>
        <Text style={styles.footNote}>{shortDay(daily[0].day)}</Text>
        <Text style={styles.footNote}>Most in a day: {max}</Text>
        <Text style={styles.footNote}>Today</Text>
      </View>
    </View>
  );
}

const LIST_FIRST = 30;

function openedAt(at: string | null, period: OpenedPeriod): string {
  if (!at) return '';
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (period === 'day' || Date.now() - d.getTime() < 12 * 3600000) {
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay ? `Last opened ${time}` : `Last opened ${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  }
  return `Last opened ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

// Who a tile counted, latest open first: the name and username, when they
// last opened Hound, how many days of the period, and the app they're on.
function OpenedList({
  period,
  people,
  error,
  showAll,
  onShowAll,
  onOpenUser,
  styles,
  colors,
}: {
  period: OpenedPeriod;
  people: OpenedPerson[] | null;
  error: string | null;
  showAll: boolean;
  onShowAll: () => void;
  onOpenUser?: (u: AdminUserSummary) => void;
  styles: Styles;
  colors: Palette;
}) {
  if (error) return <Text style={styles.loadError}>{error}</Text>;
  if (!people) return <ActivityIndicator color={colors.accent} />;
  if (people.length === 0) return <Text style={styles.footNote}>No one yet.</Text>;
  const span = period === 'week' ? 7 : period === 'month' ? 30 : 1;
  const shown = showAll ? people : people.slice(0, LIST_FIRST);
  return (
    <View style={styles.list}>
      {shown.map((u, i) => {
        const handle = u.username ? `@${u.username}` : null;
        const extra = [
          openedAt(u.lastActiveAt, period),
          span > 1 ? `${u.days} of ${span} days` : null,
          u.appVersion ? `${u.platform === 'android' ? 'Android' : u.platform === 'ios' ? 'iPhone' : u.platform ?? ''} ${u.appVersion}`.trim() : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Pressable
            key={u.id}
            onPress={onOpenUser ? () => onOpenUser(u) : undefined}
            disabled={!onOpenUser}
            style={[styles.personRow, i > 0 && styles.personDivider]}
            accessibilityRole={onOpenUser ? 'button' : undefined}
          >
            <Text style={styles.personNum}>{i + 1}</Text>
            <Avatar
              initials={u.displayInitials}
              tint={TINT_A}
              size={28}
              fontSize={10}
              frameId={u.frameId}
              backgroundId={u.backgroundId}
              iconId={u.iconId}
            />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.personName} numberOfLines={1}>
                {u.name}
                {handle && handle !== `@${u.name}` ? <Text style={styles.footNote}> {handle}</Text> : null}
              </Text>
              <Text style={styles.footNote} numberOfLines={1}>
                {extra}
              </Text>
            </View>
            {onOpenUser && <CaretRightIcon size={12} color={withAlpha(colors.text, 0.4)} />}
          </Pressable>
        );
      })}
      {!showAll && people.length > LIST_FIRST && (
        <Pressable onPress={onShowAll} accessibilityRole="button" style={styles.showAll}>
          <Text style={styles.showAllText}>Show all {people.length}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Funnel({ label, part, whole, styles }: { label: string; part: number; whole: number; styles: Styles }) {
  const p = pct(part, whole);
  return (
    <View style={{ gap: 3 }}>
      <View style={styles.funnelRow}>
        <Text style={styles.funnelLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.funnelValue}>
          {part} of {whole} · {p}%
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${p}%` }]} />
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    footNote: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    section: { fontSize: 11, letterSpacing: 0.8, fontFamily: font.heading, color: withAlpha(colors.text, 0.55) },
    tiles: { flexDirection: 'row', gap: 8 },
    tile: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.1), gap: 2 },
    tileValue: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text, fontVariant: ['tabular-nums'] },
    tileOn: { borderWidth: 1.5, borderColor: colors.accent, padding: 8.5 },
    tileLabel: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    list: { borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.04), paddingHorizontal: 10, paddingVertical: 4 },
    personRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
    personDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    personNum: { width: 22, fontSize: 11, color: withAlpha(colors.text, 0.45), fontVariant: ['tabular-nums'] },
    personName: { fontSize: 13.5, color: colors.text },
    showAll: { paddingVertical: 9, alignItems: 'center' },
    showAllText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent },
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 56 },
    barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    bar: { borderRadius: 3, backgroundColor: withAlpha(colors.accent, 0.45) },
    barToday: { backgroundColor: colors.accent },
    barLabels: { flexDirection: 'row', justifyContent: 'space-between' },
    funnelRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    funnelLabel: { flex: 1, fontSize: 13, color: colors.text },
    funnelValue: { fontSize: 12, color: withAlpha(colors.text, 0.6), fontVariant: ['tabular-nums'] },
    track: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: '100%', borderRadius: 3, backgroundColor: colors.accent },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
    gridCell: { width: '50%', gap: 1 },
    cellValue: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text, fontVariant: ['tabular-nums'] },
    cellLabel: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
  });
}
