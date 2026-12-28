import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { CaretDownIcon, CaretRightIcon, PersonSimpleWalkIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import { flagOf } from '../regional/countries';
import { useAuth } from '../auth/AuthContext';
import { LeagueMomentBody } from './LeagueMoment';
import { ChampionCard, SeasonMomentBody, SeasonStrip, YourSeasons } from './LeagueSeason';
import {
  TIERS,
  adminLeagueTier,
  daysLeftLine,
  gapLine,
  getLeague,
  noteLeague,
  ordinal,
  seenLeagueMoment,
  tierOf,
  type League,
  type LeagueRow,
  type LeagueState,
  type TierView,
} from './leaguesApi';

// Your league this week (0440; Back3 on the design canvas): the tier, the
// week and the days left, the people moving up and down, you among them, and
// the Move points to the next thing worth reaching. Then the five tiers, how
// it works and your last weeks. Record a walk is pinned at the bottom.
// An admin can tap a tier (0451) to see every league of it this week, its
// people and who's moving; "Your league" goes back.

export function LeagueScreen({ from, onBack, onRecord }: { from?: 'today' | 'rank' | 'push'; onBack: () => void; onRecord: () => void }) {
  const { colors, mode, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors, mode), [colors, mode]);
  const [state, setState] = useState<LeagueState | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [how, setHow] = useState(false);
  const [moment, setMoment] = useState<League['moment']>(null);
  const [seasonMoment, setSeasonMoment] = useState<League['seasonMoment']>(null);
  const { user } = useAuth();
  const isAdmin = !!user?.isAdmin;
  const [viewTier, setViewTier] = useState<number | null>(null);
  const [tierView, setTierView] = useState<TierView | null | 'error'>(null);
  const openTier = useCallback((tier: number) => {
    setViewTier(tier);
    setTierView(null);
    adminLeagueTier(tier)
      .then(setTierView)
      .catch(() => setTierView('error'));
  }, []);

  useFocusEffect(
    useCallback(() => {
      noteLeague(from === 'today' ? 'open_today' : from === 'rank' ? 'open_rank' : from === 'push' ? 'open_push' : 'open');
      getLeague()
        .then((s) => {
          setState(s);
          setErr(null);
          // Last week's result shows here once too, if Today hasn't shown it.
          if (s.on && s.moment) {
            setMoment(s.moment);
            seenLeagueMoment(s.moment.week).catch(() => {});
          }
          // The season's end shows here until Got it (league_season_seen).
          if (s.on && s.seasonMoment) setSeasonMoment(s.seasonMoment);
        })
        .catch((e) => setErr(e instanceof Error ? e.message : 'Couldn’t load.'));
    }, [from]),
  );

  const t = state?.on ? tierOf(state.tier) : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Back" onBack={onBack} />
      </View>
      {state === undefined ? (
        err ? <Text style={styles.err}>{err}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : !state || !state.on ? (
        <View style={{ padding: 20, gap: 8 }}>
          <Text style={[text.h2, { fontSize: 26 }]}>Weekly leagues</Text>
          <Text style={styles.sub}>Leagues aren’t on right now.</Text>
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scroll}>
            {seasonMoment && <SeasonMomentBody m={seasonMoment} onClose={() => setSeasonMoment(null)} />}
            {moment && <LeagueMomentBody m={moment} onClose={() => setMoment(null)} />}
            <View style={styles.header}>
              <View style={[styles.badge, { backgroundColor: withAlpha(t!.color, 0.18), borderColor: t!.color }]}>
                <Text style={styles.badgeEmoji}>{t!.emoji}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.h2, { fontSize: 26 }]}>{t!.name} league</Text>
                <Text style={styles.sub}>
                  Week {state.weekNo} · {state.people} {state.people === 1 ? 'person' : 'people'} · {daysLeftLine(state.daysLeft)}
                </Text>
              </View>
            </View>

            {state.season && <SeasonStrip s={state.season} />}

            <Ladder tier={viewTier ?? state.tier} mine={state.tier} onTap={isAdmin ? openTier : undefined} styles={styles} colors={colors} />

            {viewTier !== null ? (
              <TierPanel
                tier={viewTier}
                view={tierView}
                onBack={() => {
                  setViewTier(null);
                  setTierView(null);
                }}
                styles={styles}
                colors={colors}
              />
            ) : (
              <>
                {state.gap && (
                  <View style={[styles.gap, { borderColor: withAlpha(ACT_ORANGE, 0.5) }]}>
                    <Text style={styles.gapText}>{gapLine(state)}</Text>
                    {state.gap.walk ? <Text style={styles.sub}>{state.gap.walk}</Text> : null}
                  </View>
                )}

                {state.champion && <ChampionCard c={state.champion} />}

                <Standings l={state} styles={styles} colors={colors} />
              </>
            )}

            <Pressable
              onPress={() => {
                if (!how) noteLeague('how');
                setHow(!how);
              }}
              style={styles.foldHead}
              accessibilityRole="button"
              accessibilityState={{ expanded: how }}
            >
              <Text style={styles.foldTitle}>How it works</Text>
              {how ? <CaretDownIcon size={14} color={withAlpha(colors.text, 0.6)} /> : <CaretRightIcon size={14} color={withAlpha(colors.text, 0.6)} />}
            </Pressable>
            {how && (
              <View style={{ gap: 6 }}>
                <Text style={styles.body}>
                  Each week, Monday to Sunday, you’re in a league of about 30 people at your tier. Your Move points (steps and every workout, the same as the
                  Move board) are your score.
                </Text>
                {state.season && state.season.drop > 0 && (
                  <Text style={styles.body}>
                    Seasons end on a full moon. Your best tier that season is your badge, and everyone starts the next one {state.season.drop}{' '}
                    {state.season.drop === 1 ? 'tier' : 'tiers'} back. 1st in Diamond wears the crown for a week.
                  </Text>
                )}
                <Text style={styles.body}>
                  When Sunday ends, the top {state.up || 5} move up a tier and the bottom {state.down || 5} move down. No Move points all week moves you down
                  too. Everyone starts in Bronze.
                </Text>
                <Text style={styles.body}>
                  Bones: {state.bones.up.toLocaleString()} for moving up
                  {Object.keys(state.bones.place).length > 0
                    ? `, and ${Object.keys(state.bones.place)
                        .sort((a, b) => Number(a) - Number(b))
                        .map((k) => `${state.bones.place[k]} for ${ordinal(Number(k))}`)
                        .join(', ')}`
                    : ''}
                  .
                </Text>
              </View>
            )}

            {state.seasons.length > 0 && <YourSeasons seasons={state.seasons} />}

            {state.history.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={styles.foldTitle}>Your last weeks</Text>
                {state.history.map((h) => (
                  <View key={h.week} style={styles.histRow}>
                    <Text style={styles.histEmoji}>{tierOf(h.tier).emoji}</Text>
                    <Text style={[styles.body, { flex: 1 }]}>
                      {tierOf(h.tier).name} · {ordinal(h.place)} of {h.people}
                    </Text>
                    <Text style={[styles.histResult, { color: h.result === 'up' ? sectionColor('day', mode) : h.result === 'down' ? ACT_ORANGE : withAlpha(colors.text, 0.55) }]}>
                      {h.result === 'up' ? 'Moved up' : h.result === 'down' ? 'Moved down' : 'Stayed'}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
          <View style={styles.pinned}>
            <Pressable onPress={onRecord} style={styles.record} accessibilityRole="button">
              <PersonSimpleWalkIcon size={20} color="#fff" weight="bold" />
              <Text style={styles.recordText}>Record a walk</Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

// The five tiers. For an admin each one is a button that shows that tier's
// leagues (onTap); yours keeps a dot under it while another is showing.
function Ladder({
  tier,
  mine,
  onTap,
  styles,
  colors,
}: {
  tier: number;
  mine: number;
  onTap?: (tier: number) => void;
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
}) {
  return (
    <View style={styles.ladder} accessibilityLabel={`Tier ${mine} of 5`}>
      {TIERS.map((t) => {
        const on = t.tier === tier;
        const inner = (
          <>
            <Text style={{ fontSize: 16, opacity: on ? 1 : 0.55 }}>{t.emoji}</Text>
            <Text style={[styles.rungText, { color: on ? colors.text : withAlpha(colors.text, 0.5) }]} numberOfLines={1}>
              {t.name}
            </Text>
            {onTap && t.tier === mine && tier !== mine ? <View style={[styles.mineDot, { backgroundColor: t.color }]} /> : null}
          </>
        );
        const style = [styles.rung, on && { backgroundColor: withAlpha(t.color, 0.2), borderColor: t.color }];
        return onTap ? (
          <Pressable key={t.tier} onPress={() => onTap(t.tier)} style={style} accessibilityRole="button" accessibilityLabel={`See ${t.name}`}>
            {inner}
          </Pressable>
        ) : (
          <View key={t.tier} style={style}>
            {inner}
          </View>
        );
      })}
    </View>
  );
}

// Admin: a tier's leagues this week, each in the same rows as your own.
function TierPanel({
  tier,
  view,
  onBack,
  styles,
  colors,
}: {
  tier: number;
  view: TierView | null | 'error';
  onBack: () => void;
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
}) {
  const t = tierOf(tier);
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.adminHead}>
        <Text style={[styles.foldTitle, { flex: 1 }]}>
          {t.emoji} {t.name} this week
          {view && view !== 'error' ? ` · ${view.people} ${view.people === 1 ? 'person' : 'people'}` : ''}
        </Text>
        <Pressable onPress={onBack} style={styles.backChip} accessibilityRole="button">
          <Text style={styles.backChipText}>Your league</Text>
        </Pressable>
      </View>
      <Text style={styles.sub}>Admin view</Text>
      {view === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : view === 'error' ? (
        <Text style={styles.err}>Couldn’t load this tier.</Text>
      ) : view.leagues.length === 0 ? (
        <Text style={styles.sub}>Nobody in {t.name} this week.</Text>
      ) : (
        view.leagues.map((l, i) => (
          <View key={l.id} style={{ gap: 4 }}>
            {view.leagues.length > 1 && (
              <Text style={styles.foldTitle}>
                League {i + 1} · {l.people} {l.people === 1 ? 'person' : 'people'}
              </Text>
            )}
            <Standings l={l} styles={styles} colors={colors} />
          </View>
        ))
      )}
    </View>
  );
}

function Standings({ l, styles, colors }: { l: Pick<League, 'rows' | 'people'>; styles: ReturnType<typeof makeStyles>; colors: Palette }) {
  const up = l.rows.filter((r) => r.zone === 'up');
  const mid = l.rows.filter((r) => r.zone === null);
  const down = l.rows.filter((r) => r.zone === 'down');
  const row = (r: LeagueRow) => (
    <View key={`${r.place}-${r.name}`} style={[styles.row, r.me && styles.rowMe]}>
      <Text style={styles.place}>{r.place}</Text>
      <View style={[styles.face, r.me && styles.meFace]}>
        <Text style={styles.faceText}>{r.initial}</Text>
      </View>
      <Text style={[styles.name, r.me && { fontFamily: font.heading }]} numberOfLines={1}>
        {r.crown ? '👑 ' : ''}
        {r.name}
        {r.country ? `  ${flagOf(r.country)}` : ''}
      </Text>
      <Text style={styles.total}>{r.total.toLocaleString()}</Text>
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      {up.length > 0 && <Text style={[styles.zone, { color: '#2f9e63' }]}>MOVING UP · TOP {up.length}</Text>}
      {up.map(row)}
      {up.length > 0 && mid.length > 0 && <View style={[styles.line, { backgroundColor: withAlpha('#2f9e63', 0.5) }]} />}
      {mid.map(row)}
      {down.length > 0 && <View style={[styles.line, { backgroundColor: withAlpha(ACT_ORANGE, 0.5) }]} />}
      {down.length > 0 && <Text style={[styles.zone, { color: ACT_ORANGE }]}>MOVING DOWN · BOTTOM {down.length}</Text>}
      {down.map(row)}
      {l.people === 1 && <Text style={styles.sub}>You’re first in. More people join as they move this week.</Text>}
    </View>
  );
}

function makeStyles(colors: Palette, mode: string) {
  const MOVE = sectionColor('move', mode);
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingTop: 4 },
    scroll: { padding: 16, gap: 16, paddingBottom: 40 },
    err: { color: colors.amber, padding: 20 },
    sub: { fontSize: 13.5, color: withAlpha(colors.text, 0.65) },
    body: { fontSize: 14, lineHeight: 20, color: withAlpha(colors.text, 0.8) },
    header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    badge: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
    badgeEmoji: { fontSize: 30 },
    ladder: { flexDirection: 'row', gap: 6 },
    rung: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6, borderRadius: 12, borderWidth: 1.5, borderColor: colors.divider },
    rungText: { fontSize: 10.5, fontFamily: font.headingSemibold },
    mineDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 1 },
    adminHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    backChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: 1.5, borderColor: colors.divider },
    backChipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    gap: { borderWidth: 1.5, borderRadius: 14, padding: 12, gap: 4, backgroundColor: withAlpha(ACT_ORANGE, 0.08) },
    gapText: { fontSize: 15.5, lineHeight: 21, fontFamily: font.heading, color: colors.text },
    zone: { fontSize: 11.5, letterSpacing: 1, fontFamily: font.headingSemibold, marginTop: 4 },
    line: { height: 2, borderRadius: 1, marginVertical: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
    rowMe: { backgroundColor: withAlpha(MOVE, 0.12), borderColor: withAlpha(MOVE, 0.55) },
    place: { width: 24, fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    face: { width: 28, height: 28, borderRadius: 14, backgroundColor: withAlpha(colors.accent, 0.2), alignItems: 'center', justifyContent: 'center' },
    meFace: { backgroundColor: withAlpha(MOVE, 0.25) },
    faceText: { fontSize: 13, fontFamily: font.heading, color: colors.text },
    name: { flex: 1, fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    total: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    foldHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
    foldTitle: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    histRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    histEmoji: { fontSize: 16 },
    histResult: { fontSize: 13, fontFamily: font.headingSemibold },
    pinned: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    record: { minHeight: 50, borderRadius: 15, backgroundColor: ACT_ORANGE, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    recordText: { color: '#fff', fontSize: 16.5, fontFamily: font.heading },
  });
}
