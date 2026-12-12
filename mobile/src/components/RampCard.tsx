import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { ballsReady, getRampBoard, type RampBoard, type RampPrizes, type RampState } from '../challenges/rampApi';
import { ordinal } from '../challenges/lanesApi';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Ramp Roll on the challenge's page (0314), picture first (components/
// picture/PictureFirst.tsx): your place big, today's games as circles and the
// game you're on as nine boxes, the hot and big balls as two chips, Paw
// Coins, the rules folded, and the board around you (top, friends, your
// club). "Roll" is pinned to the page.

const GAMES_MAX = 3;

// Today's games as circles: finished (its score), open, then locked.
function rampGamePips(s: RampState): Pip[] {
  return Array.from({ length: GAMES_MAX }, (_, i): Pip => {
    const g = s.games.find((x) => x.game === i + 1);
    if (g && g.balls.length >= 9) return { state: 'done', mark: String(g.score) };
    if (i + 1 <= s.gamesOpen) return { state: 'ready', mark: g && g.balls.length > 0 ? `${g.balls.length}/9` : undefined };
    return { state: 'lock' };
  });
}
// The game you're on, ball by ball.
function rampBallPips(s: RampState): Pip[] | null {
  const n = s.next.game;
  if (n == null || s.next.done || n > s.gamesOpen) return null;
  const balls = s.games.find((x) => x.game === n)?.balls ?? [];
  return Array.from({ length: 9 }, (_, i): Pip => {
    const b = balls.find((x) => x.ball === i + 1);
    return b ? { state: 'done', mark: String(b.points) } : i + 1 === s.next.ball ? { state: 'ready' } : { state: 'off' };
  });
}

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
  const pinned = usePinnedAction(ready > 0 && state?.next.ball ? { label: `Roll ball ${state.next.ball} · game ${state.next.game}`, onPress: onPlay } : null);

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            empty="No games yet"
            label={state.over || !state.started ? undefined : 'TODAY’S GAMES'}
            right={state.hundreds > 0 ? `${state.hundreds} corner ${state.hundreds === 1 ? 'pocket' : 'pockets'}` : null}
          >
            {!state.over && state.started && (
              <TodayPips
                pips={rampGamePips(state)}
                toGo={state.nextGameAt != null && state.gamesOpen < GAMES_MAX ? `${Math.max(0, state.nextGameAt - state.points).toLocaleString()} to go` : 'Tomorrow'}
              />
            )}
            {!state.over && state.started && rampBallPips(state) && <TodayPips kind="boxes" pips={rampBallPips(state)!} />}
            <View style={styles.perks}>
              <Text style={[styles.perk, state.perks.hotEarned && styles.perkOn]}>Hot ball{state.perks.hotEarned ? ' ✓' : ''}</Text>
              <Text style={[styles.perk, state.perks.bigEarned && styles.perkOn]}>Big ball{state.perks.bigEarned ? ' ✓' : ''}</Text>
            </View>
          </GameHero>
          <Pressable onPress={onOpenPrizes} style={styles.coins} accessibilityRole="button">
            <Text style={styles.coinsText}>
              {state.coinsToday > 0 ? `+${state.coinsToday} today · ` : ''}
              {state.wallet.toLocaleString()} Paw Coins · Prize Counter ›
            </Text>
          </Pressable>
          <RulesFold>
            {`Flick nine balls a game up the ramp and into the rings. One game a day is free; every 1,500 ${sw} opens another, up to 3. Your best game each day counts. ${state.perks.need.toLocaleString()} cardio ${sw} give a hot ball (×2), ${state.perks.need.toLocaleString()} strength ${sw} a big ball. Every ball pays Paw Coins into your wallet.`}
          </RulesFold>
        </>
      ) : state ? (
        <Text style={styles.note}>Join to roll nine balls a game.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && ready > 0 && !pinned && (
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
        <AroundYou
          rows={board.rows}
          me={board.me}
          isMe={(r) => r.isMe}
          keyOf={(r) => r.userId}
          render={(r) => (
            <View style={[styles.row, r.isMe && styles.rowMe]}>
              <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
              <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
              <Text style={styles.name} numberOfLines={1}>
                {r.isMe ? 'You' : r.name}
              </Text>
              <Text style={styles.sub}>{r.bestGame ? `best ${r.bestGame}` : ''}</Text>
              <Text style={styles.total}>{r.total.toLocaleString()}</Text>
            </View>
          )}
        />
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
