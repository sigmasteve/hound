import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { ballsReady, getRampBoard, type RampBoard, type RampPrizes, type RampState } from '../challenges/rampApi';
import { ordinal } from '../challenges/lanesApi';

// Ramp Roll on the challenge's page (0314): today's games and the best one,
// the games Move points have opened, the hot and big balls, Paw Coins, and
// the board (top, friends, your club). "Roll" is pinned to the page.

type Tab = 'top' | 'friends' | 'club';

export function rampPrizeRows(p: RampPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.highGame > 0) rows.push({ label: 'High game of the week', value: `${p.highGame.toLocaleString()} ${currency}` });
  return rows;
}

export function RampCard({
  challengeId,
  state,
  onPlay,
  onOpenPrizes,
  onPrizes,
}: {
  challengeId: string;
  state: RampState | null;
  onPlay: () => void;
  onOpenPrizes: () => void;
  onPrizes?: (p: RampPrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<RampBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    getRampBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const ready = state ? ballsReady(state) : 0;
  usePinnedAction(ready > 0 && state?.next.ball ? { label: `Roll ball ${state.next.ball} · game ${state.next.game}`, onPress: onPlay } : null);

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={styles.h}>Ramp Roll</Text>
      {state && state.joined ? (
        <>
          <View style={styles.games}>
            {[1, 2, 3].map((n) => {
              const g = state.games.find((x) => x.game === n);
              const open = n <= state.gamesOpen;
              const best = g && g.score === state.todayScore && state.todayScore > 0;
              return (
                <View key={n} style={[styles.game, !open && styles.gameShut, best && styles.gameBest]}>
                  <Text style={styles.gameLabel}>Game {n}</Text>
                  <Text style={styles.gameScore}>{g ? g.score : open ? '—' : 'locked'}</Text>
                  <Text style={styles.gameSub}>{g ? `${g.balls.length} of 9` : open ? 'ready' : `${((n - 1) * 1500).toLocaleString()}`}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.note}>
            One game a day is free; every 1,500 {sw} opens another, up to 3. Your best game each day counts.
          </Text>
          <View style={styles.perks}>
            <Text style={[styles.perk, state.perks.hotEarned && styles.perkOn]}>
              {state.perks.need.toLocaleString()} cardio {sw}: a hot ball (×2){state.perks.hotEarned ? ' ✓' : ''}
            </Text>
            <Text style={[styles.perk, state.perks.bigEarned && styles.perkOn]}>
              {state.perks.need.toLocaleString()} strength {sw}: a big ball{state.perks.bigEarned ? ' ✓' : ''}
            </Text>
          </View>
          <Pressable onPress={onOpenPrizes} style={styles.coins} accessibilityRole="button">
            <Text style={styles.coinsText}>
              {state.coinsToday > 0 ? `+${state.coinsToday} Paw Coins today · ` : ''}
              {state.wallet.toLocaleString()} in your wallet · Prize Counter ›
            </Text>
          </Pressable>
          <Text style={styles.note}>
            Week: {state.total.toLocaleString()}
            {state.rank ? ` · ${ordinal(state.rank)} of ${state.players}` : ''}
            {state.hundreds > 0 ? ` · ${state.hundreds} corner pockets` : ''}
          </Text>
        </>
      ) : state ? (
        <Text style={styles.note}>Join to play: flick nine balls a game up the ramp and into the rings.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && ready > 0 && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>Roll · {ready} {ready === 1 ? 'ball' : 'balls'} ready</Text>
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
        <Text style={styles.note}>No games yet.</Text>
      ) : (
        <View style={{ gap: 6 }}>
          {board.rows.map((r) => (
            <View key={r.userId} style={[styles.row, r.isMe && styles.rowMe]}>
              <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
              <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
              <Text style={styles.name} numberOfLines={1}>
                {r.isMe ? 'You' : r.name}
              </Text>
              <Text style={styles.sub}>{r.bestGame ? `best ${r.bestGame}` : ''}</Text>
              <Text style={styles.total}>{r.total.toLocaleString()}</Text>
            </View>
          ))}
          <Text style={styles.note}>
            {board.players} rolling
            {/* A friends' or community game (0345) has no prizes. */}
            {state?.prizes && (state.prizes.places.some((n) => n > 0) || state.prizes.top10 > 0 || state.prizes.highGame > 0) ? ` · prizes in ${currency} at the end` : ''}
          </Text>
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    games: { flexDirection: 'row', gap: 6 },
    game: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.accent, 0.12) },
    gameShut: { backgroundColor: withAlpha(colors.text, 0.06) },
    gameBest: { backgroundColor: withAlpha('#ffd24a', 0.4) },
    gameLabel: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    gameScore: { fontSize: 20, fontFamily: font.headingSemibold, color: colors.text },
    gameSub: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    perk: { fontSize: 12.5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, overflow: 'hidden', color: withAlpha(colors.text, 0.7), backgroundColor: withAlpha(colors.text, 0.06) },
    perkOn: { color: colors.text, backgroundColor: withAlpha(colors.green, 0.22) },
    coins: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#fff4d6' },
    coinsText: { fontSize: 13, fontFamily: font.headingSemibold, color: '#7a4d00' },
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
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 48, textAlign: 'right' },
  });
}
