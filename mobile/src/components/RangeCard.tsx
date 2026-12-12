import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { TextField } from './TextField';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { ordinal } from '../challenges/lanesApi';
import { flagOf } from '../regional/countries';
import { countSponsor, flushSponsorCounts, getLiveSponsor, openSponsor, shows, type LiveSponsor } from '../sponsors/sponsorApi';
import {
  ballsLeft,
  createBay,
  GAME_LINE,
  GAME_NAME,
  GAME_SHORT,
  getRangeBoard,
  joinBay,
  leaveBay,
  type RangeBoard,
  type RangePrizes,
  type RangeState,
  type RangeTab,
} from '../range/rangeApi';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Hound Range on the challenge's page (0365), picture first (components/
// picture/PictureFirst.tsx): your place big, today's bucket as boxes (6 free,
// +2 per 1,500 Move points), Power and Steady as chips, today's game and
// tomorrow's, the rules folded, the board around you (Everyone with flags,
// Friends, Bays), your bay (open one, or join a
// friend's: up to 4), and, with a sponsor, "Prizes from" with their note.
// "Hit" is pinned to the page.

export function rangePrizeRows(p: RangePrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  return rows;
}

const hasPrizes = (p: RangePrizes | null) => !!p && (p.places.some((n) => n > 0) || p.top10 > 0);

// Today's bucket as boxes: hit (its points while they fit), ready, then the
// balls Move points could still open.
function rangePips(s: RangeState): Pip[] {
  const n = Math.max(s.bucket.max, s.bucket.balls, 1);
  return Array.from({ length: n }, (_, i): Pip => {
    if (i < s.bucket.used) {
      const b = s.balls.find((x) => x.ball === i + 1);
      return { state: 'done', mark: b ? (n <= 10 ? String(b.points) : b.points > 0 ? '✓' : '·') : undefined };
    }
    return i < s.bucket.balls ? { state: 'ready' } : { state: 'lock' };
  });
}

export function RangeCard({
  challengeId,
  state,
  onPlay,
  onChanged,
  onPrizes,
}: {
  challengeId: string;
  state: RangeState | null;
  onPlay: () => void;
  onChanged: () => void;
  onPrizes?: (p: RangePrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const currency = useCurrencyName();
  const [tab, setTab] = useState<RangeTab>('top');
  const [board, setBoard] = useState<RangeBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sponsor, setSponsor] = useState<LiveSponsor | null>(null);
  const [bayName, setBayName] = useState('');
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getLiveSponsor('range').then(setSponsor).catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    setBoard(null);
    getRangeBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.bay?.id]);
  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);
  // "Prizes from": seen while the card is on screen.
  const prizesFrom = shows(sponsor, 'prizes') && state?.isGlobal;
  useEffect(() => {
    if (!prizesFrom || !sponsor) return;
    countSponsor(sponsor.id, 'prizes', { views: 1 });
    const id = setInterval(() => countSponsor(sponsor.id, 'prizes', { seconds: 1 }), 1000);
    return () => {
      clearInterval(id);
      flushSponsorCounts();
    };
  }, [prizesFrom, sponsor]);

  const left = state ? ballsLeft(state) : 0;
  const pinned = usePinnedAction(left > 0 && state ? { label: `Hit · ${left} ${left === 1 ? 'ball' : 'balls'} left`, onPress: onPlay } : null);

  const bayAct = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
      setNaming(false);
      setBayName('');
      onChanged();
    } catch (e) {
      Alert.alert('Bays', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const sw = state?.counts === 'move' ? 'Move points' : 'steps';

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            unit={state.bulls > 0 ? `pts · ${state.bulls} ${state.bulls === 1 ? 'bull' : 'bulls'}` : 'pts'}
            empty="No balls yet"
            label={state.over || !state.started ? undefined : state.todayScore > 0 ? `TODAY’S BUCKET · ${state.todayScore.toLocaleString()}` : 'TODAY’S BUCKET'}
            right={
              state.over || !state.started
                ? null
                : state.bucket.nextAt != null
                  ? `+${state.bucket.ballsPer}: ${Math.max(0, state.bucket.nextAt - state.points).toLocaleString()} to go`
                  : state.bucket.used >= state.bucket.balls
                    ? 'more tomorrow'
                    : null
            }
          >
            {!state.over && state.started && <TodayPips kind="boxes" pips={rangePips(state)} />}
            <View style={styles.perks}>
              <Text style={[styles.perk, state.perks.power && styles.perkOn]}>Power{state.perks.power ? ' ✓' : ''}</Text>
              <Text style={[styles.perk, state.perks.steady && styles.perkOn]}>Steady{state.perks.steady ? ' ✓' : ''}</Text>
              {state.coinsToday > 0 && <Text style={[styles.perk, styles.perkOn]}>+{state.coinsToday} Paw Coins</Text>}
            </View>
          </GameHero>
          {!state.over && (
            <View style={styles.today}>
              <Text style={styles.small}>TODAY’S GAME</Text>
              <Text style={styles.game}>{GAME_NAME[state.game]}</Text>
              <Text style={styles.note}>
                {state.game === 'lit' ? `Lit today: the ${state.lit}` : state.game === 'around' ? `You’re on the ${state.aroundNext}` : GAME_SHORT[state.game]}
              </Text>
              {state.tomorrow && <Text style={styles.small}>Tomorrow: {GAME_NAME[state.tomorrow]}</Text>}
            </View>
          )}
          {!state.over && (
            <RulesFold>
              {`${GAME_NAME[state.game]}: ${GAME_LINE[state.game]} A new game each day, the same for everyone. Your bucket: ${state.bucket.free} balls free, +${state.bucket.ballsPer} per ${state.bucket.per.toLocaleString()} ${sw}, up to ${state.bucket.max}. ${state.perks.powerNeed.toLocaleString()} strength ${sw} give Power (+${state.perks.powerYd} yd), ${state.perks.steadyNeed.toLocaleString()} cardio Steady (less wobble). Every ball today adds up.`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to hit a bucket of balls a day.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && left > 0 && !pinned && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>
            Hit · {left} {left === 1 ? 'ball' : 'balls'} left
          </Text>
        </Pressable>
      )}

      {/* Your bay. */}
      {state?.joined && (
        <View style={styles.bay}>
          {state.bay ? (
            <>
              <Text style={styles.label}>
                {state.bay.name} · {state.bay.score.toLocaleString()} · {state.bay.members.length} of 4
              </Text>
              <Text style={styles.note}>{state.bay.members.map((m) => (m.isMe ? 'You' : m.name)).join(', ')}</Text>
              <Pressable onPress={() => bayAct(() => leaveBay(challengeId))} disabled={busy} style={styles.linkBtn} accessibilityRole="button">
                <Text style={styles.link}>Leave the bay</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.label}>Bays: up to 4 friends, ranked together</Text>
              {state.friendBays.map((b) => (
                <View key={b.id} style={styles.bayRow}>
                  <Text style={[styles.note, { flex: 1 }]} numberOfLines={1}>
                    {b.name} · {b.by}’s · {b.members} of 4
                  </Text>
                  <Pressable onPress={() => bayAct(() => joinBay(b.id))} disabled={busy} style={styles.smallBtn} accessibilityRole="button">
                    <Text style={styles.smallBtnText}>Join</Text>
                  </Pressable>
                </View>
              ))}
              {naming ? (
                <View style={{ gap: 6 }}>
                  <TextField label="Your bay’s name" value={bayName} onChangeText={setBayName} maxLength={24} />
                  <View style={styles.bayRow}>
                    <Pressable onPress={() => bayAct(() => createBay(challengeId, bayName))} disabled={busy || !bayName.trim()} style={[styles.smallBtn, !bayName.trim() && { opacity: 0.5 }]} accessibilityRole="button">
                      <Text style={styles.smallBtnText}>Open it</Text>
                    </Pressable>
                    <Pressable onPress={() => setNaming(false)} style={styles.linkBtn} accessibilityRole="button">
                      <Text style={styles.link}>Cancel</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable onPress={() => setNaming(true)} style={styles.linkBtn} accessibilityRole="button">
                  <Text style={styles.link}>Open a bay for your friends ›</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      )}

      <View style={styles.tabs}>
        {(['top', 'friends', 'bays'] as RangeTab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.tabText, tab === t && { color: '#fff' }]}>{t === 'top' ? 'Everyone' : t === 'friends' ? 'Friends' : 'Bays'}</Text>
          </Pressable>
        ))}
      </View>
      {!board ? (
        error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={colors.accent} />
      ) : tab === 'bays' ? (
        board.bays.length === 0 ? (
          <Text style={styles.note}>No bays yet. Open one and your friends can join it.</Text>
        ) : (
          <View style={{ gap: 6 }}>
            {board.bays.map((b) => (
              <View key={b.id} style={[styles.row, b.mine && styles.rowMe]}>
                <Text style={styles.pos}>{b.pos}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {b.members.join(', ')}
                  </Text>
                </View>
                <Text style={styles.total}>{b.score.toLocaleString()}</Text>
              </View>
            ))}
          </View>
        )
      ) : board.rows.length === 0 ? (
        <Text style={styles.note}>No balls hit yet.</Text>
      ) : (
        <View style={{ gap: 6 }}>
          <AroundYou
            rows={board.rows}
            isMe={(r) => r.isMe}
            keyOf={(r) => r.userId}
            render={(r) => (
              <View style={[styles.row, r.isMe && styles.rowMe]}>
                <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
                <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
                <Text style={styles.name} numberOfLines={1}>
                  {r.country ? `${flagOf(r.country)} ` : ''}
                  {r.isMe ? 'You' : r.name}
                </Text>
                <Text style={styles.sub}>{r.today ? `today ${r.today}` : ''}</Text>
                <Text style={styles.total}>{r.total.toLocaleString()}</Text>
              </View>
            )}
          />
          {board.more > 0 && <Text style={styles.note}>… {board.more} more ahead of you</Text>}
        </View>
      )}

      {prizesFrom && sponsor && (
        <Pressable onPress={() => void openSponsor(sponsor, 'prizes')} style={[styles.prizes, { borderColor: sponsor.color }]} accessibilityRole="link">
          <Text style={styles.label}>Prizes from {sponsor.name}</Text>
          {state?.prizes && hasPrizes(state.prizes) && (
            <Text style={styles.note}>{rangePrizeRows(state.prizes, currency).map((r) => `${r.label}: ${r.value}`).join(' · ')}</Text>
          )}
          {sponsor.prizeNote ? <Text style={styles.note}>{sponsor.prizeNote}</Text> : null}
          <Text style={[styles.link, { color: sponsor.color }]}>{sponsor.label} ›</Text>
        </Pressable>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    small: { fontSize: 11.5, letterSpacing: 0.3, color: withAlpha(colors.text, 0.6) },
    label: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    today: { gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.1) },
    game: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    bar: { height: 10, borderRadius: 5, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 5 },
    perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    perk: { fontSize: 12.5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, overflow: 'hidden', color: withAlpha(colors.text, 0.7), backgroundColor: withAlpha(colors.text, 0.06) },
    perkOn: { color: colors.text, backgroundColor: withAlpha(colors.green, 0.22) },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    bay: { gap: 6, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.04) },
    bayRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    smallBtn: { minHeight: 36, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    smallBtnText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13.5 },
    linkBtn: { minHeight: 36, justifyContent: 'center' },
    link: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    tabs: { flexDirection: 'row', gap: 6 },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 9, backgroundColor: withAlpha(colors.text, 0.06) },
    tabOn: { backgroundColor: colors.accent },
    tabText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3, paddingHorizontal: 4, borderRadius: 8 },
    rowMe: { backgroundColor: withAlpha(colors.accent, 0.12) },
    pos: { width: 26, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.6) },
    name: { flex: 1, fontSize: 14, color: colors.text },
    sub: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 48, textAlign: 'right' },
    prizes: { gap: 4, padding: 12, borderRadius: 12, borderWidth: 1.5 },
  });
}
