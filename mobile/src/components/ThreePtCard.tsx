import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { ordinal } from '../challenges/lanesApi';
import { getThreePtBoard, roundsReady, type ThreePtBoard, type ThreePtBoardRow, type ThreePtPrizes, type ThreePtState } from '../challenges/threeptApi';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { openSponsor, PLACEMENTS, type SponsorPlacement } from '../sponsors/sponsorApi';
import { flagOf } from '../regional/countries';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// The 3-Point Contest on the challenge's page (0382), picture first
// (components/picture/PictureFirst.tsx): your place big, today's rounds as
// circles, the days, the rules folded, and the board around you (top,
// friends, your club). Once it's over, the podium and your Bones. "Shoot" is pinned to the
// page (usePinnedAction); an older build is offered the update instead (3D
// only, like Hound Pinball).

type Tab = 'top' | 'friends' | 'club';

export function threePtPrizeRows(p: ThreePtPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  return rows;
}

// "1 of 2 rounds today", or what opens the next.
export function threePtTodayLine(s: ThreePtState, sw: string): string {
  if (s.over) return 'The contest is over: the board is final.';
  if (!s.started) return 'It hasn’t started yet.';
  const played = `${s.roundsDone} of ${s.roundsTotal} ${s.roundsTotal === 1 ? 'round' : 'rounds'} today`;
  if (roundsReady(s) > 0) return played;
  if (s.nextRoundAt != null && s.roundsTotal < s.roundsMax) {
    const left = Math.max(0, s.nextRoundAt - s.points);
    return `${played} · the next opens at ${s.nextRoundAt.toLocaleString()} ${sw} (${left.toLocaleString()} to go)`;
  }
  return `${played} · more tomorrow`;
}

// Today's rounds as circles: played, ready, then locked (the first says
// what's left to open it).
function threePtPips(s: ThreePtState): Pip[] {
  return Array.from({ length: Math.max(s.roundsMax, s.roundsTotal, 1) }, (_, i) =>
    i < s.roundsDone ? { state: 'done' as const, mark: i === s.roundsDone - 1 && s.todayBest != null ? `Best ${s.todayBest}` : 'Done' } : i < s.roundsTotal ? { state: 'ready' as const } : { state: 'lock' as const },
  );
}
function threePtToGo(s: ThreePtState): string | null {
  if (s.nextRoundAt == null || s.roundsTotal >= s.roundsMax) return 'Tomorrow';
  return `${Math.max(0, s.nextRoundAt - s.points).toLocaleString()} to go`;
}

export function ThreePtCard({ challengeId, state, onPlay, onPrizes }: { challengeId: string; state: ThreePtState | null; onPlay: () => void; onPrizes?: (p: ThreePtPrizes) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<ThreePtBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    setError(null);
    getThreePtBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.roundsDone]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const ready = state ? roundsReady(state) : 0;
  const action = ready > 0 ? (HAS_3D ? { label: `Shoot${ready > 1 ? ` · ${ready} rounds today` : ''}`, onPress: onPlay } : { label: 'Update Hound to shoot', onPress: () => void openStoreForUpdate() }) : null;
  const pinned = usePinnedAction(action);
  const final = board?.status === 'final' || !!state?.over;
  const podium = final && board ? board.podium.slice(0, 3) : [];
  const meId = board?.me?.userId;
  const sp = state?.sponsor ?? null;
  const showChip = !!sp && sp.placements.includes('chip');

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {showChip && sp && (
        <Pressable
          onPress={() =>
            void openSponsor(
              {
                id: sp.campaign,
                name: sp.name,
                logo: sp.logoUrl,
                color: sp.color,
                link: sp.link,
                label: sp.linkLabel,
                message: sp.message,
                sign: sp.sign,
                placements: sp.placements.filter((p): p is SponsorPlacement => (PLACEMENTS as string[]).includes(p)),
                endsAt: '',
                continuesLeft: 0,
                lookTreats: 0,
                lookDone: false,
                target: null,
                prizeNote: null,
              },
              'chip',
            )
          }
          style={styles.chip}
          accessibilityRole="link"
        >
          <View style={[styles.chipDot, { backgroundColor: sp.color }]} />
          <Text style={styles.note}>
            Presented by <Text style={styles.chipName}>{sp.name}</Text>
          </Text>
        </Pressable>
      )}

      {final && podium.length > 0 && (
        <View style={styles.podium}>
          {[1, 0, 2].map((k) => {
            const p = podium[k];
            if (!p) return <View key={k} style={{ flex: 1 }} />;
            const champ = k === 0;
            const isMe = p.userId === meId;
            return (
              <View key={p.userId} style={[styles.step, champ && styles.stepChamp, { minHeight: champ ? 128 : k === 1 ? 112 : 100 }]}>
                {champ && <Text style={styles.champ}>CHAMPION</Text>}
                <Avatar initials={p.initials} tint={isMe ? TINT_A : TINT_N} size={champ ? 42 : 34} fontSize={champ ? 14 : 12} iconId={p.iconId} />
                <Text style={styles.stepName} numberOfLines={1}>
                  {isMe ? 'You' : p.name.split(' ')[0]}
                </Text>
                <Text style={styles.stepScore}>
                  {p.tied ? `T${p.place}` : ordinal(p.place)} · {p.total.toLocaleString()}
                </Text>
                {p.bones > 0 && <Text style={styles.stepScore}>{p.bones.toLocaleString()} Bones</Text>}
              </View>
            );
          })}
        </View>
      )}

      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            empty="No rounds yet"
            label={state.over || !state.started ? undefined : 'TODAY’S ROUNDS'}
          >
            {!state.over && state.started && <TodayPips pips={threePtPips(state)} toGo={threePtToGo(state)} />}
          </GameHero>
          {state.daysPlayed.length > 0 && (
            <View style={styles.days}>
              {Array.from({ length: state.days }, (_, i) => {
                const d = state.daysPlayed.find((x) => x.dayNo === i + 1);
                const today = i + 1 === state.dayNo && !state.over;
                return (
                  <View key={i} style={[styles.day, d && styles.dayPlayed, today && styles.dayToday]}>
                    <Text style={styles.dayN}>{i + 1}</Text>
                    <Text style={styles.dayScore}>{d ? d.best : '–'}</Text>
                  </View>
                );
              })}
            </View>
          )}
          {state.over && board?.myBones && board.myBones.total > 0 && (
            <Text style={[styles.pill, styles.pillGood]}>
              +{board.myBones.placeBones.toLocaleString()} {currency} for {board.myBones.place ? ordinal(board.myBones.place) : 'your place'}
            </Text>
          )}
          {!state.over && (
            <RulesFold>
              {`Five racks round the arc, 60 seconds, money balls worth 2. ${state.roundsFree === 1 ? 'One round a day is free' : `${state.roundsFree} rounds a day are free`}, and every ${state.roundPer.toLocaleString()} ${sw} opens another, up to ${state.roundsMax}. ${state.hotNeed.toLocaleString()} strength ${sw} give a Hot hand (a wider green), ${state.freshNeed.toLocaleString()} cardio Fresh legs (more time). Your best round each day adds up.${HAS_3D ? '' : ' The contest is in 3D: update Hound to 1.3.0 to shoot.'}`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to shoot a round a day.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}

      {state && action && !pinned && (
        <Pressable onPress={action.onPress} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>{action.label}</Text>
        </Pressable>
      )}

      <View style={styles.tabs}>
        {(['top', 'friends', 'club'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.tabText, tab === t && { color: '#fff' }]}>{t === 'top' ? 'Top' : t === 'friends' ? 'Friends' : 'Your club'}</Text>
          </Pressable>
        ))}
      </View>
      {!board ? (
        error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={colors.accent} />
      ) : board.rows.length === 0 ? (
        <Text style={styles.note}>No rounds yet.</Text>
      ) : (
        <AroundYou rows={board.rows} me={board.me} isMe={(r) => r.isMe} keyOf={(r) => r.userId} render={(r) => <BoardRow r={r} styles={styles} />} />
      )}
    </Card>
  );
}

function BoardRow({ r, styles }: { r: ThreePtBoardRow; styles: Styles }) {
  return (
    <View style={[styles.row, r.isMe && styles.rowMe]}>
      <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
      <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
      <Text style={styles.name} numberOfLines={1}>
        {r.isMe ? 'You' : r.name}
        {r.country ? ` ${flagOf(r.country)}` : ''}
      </Text>
      <Text style={styles.sub}>best {r.bestRound}</Text>
      <Text style={styles.total}>{r.total.toLocaleString()}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6 },
    chipDot: { width: 10, height: 10, borderRadius: 5 },
    chipName: { fontFamily: font.headingSemibold, color: colors.text },
    score: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    days: { flexDirection: 'row', gap: 5 },
    day: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.05), borderWidth: 1.5, borderColor: 'transparent' },
    dayPlayed: { backgroundColor: withAlpha(colors.accent, 0.18) },
    dayToday: { borderColor: colors.accent },
    dayN: { fontSize: 10.5, color: withAlpha(colors.text, 0.55) },
    dayScore: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    podium: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
    step: { flex: 1, borderRadius: 14, padding: 10, gap: 3, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: withAlpha(colors.text, 0.05) },
    stepChamp: { borderWidth: 2, borderColor: '#e0b56a', backgroundColor: withAlpha(colors.accent, 0.14) },
    champ: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.8, color: '#e0b56a' },
    stepName: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    stepScore: { fontSize: 12, color: withAlpha(colors.text, 0.72) },
    pill: { alignSelf: 'flex-start', fontSize: 12, fontFamily: font.headingSemibold, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', color: colors.text },
    pillGood: { backgroundColor: withAlpha(colors.green, 0.2) },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    tabs: { flexDirection: 'row', gap: 6 },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 9, backgroundColor: withAlpha(colors.text, 0.06) },
    tabOn: { backgroundColor: colors.accent },
    tabText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3, paddingHorizontal: 4, borderRadius: 8 },
    rowMe: { backgroundColor: withAlpha(colors.accent, 0.12) },
    pos: { width: 26, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    sub: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 44, textAlign: 'right' },
  });
}
