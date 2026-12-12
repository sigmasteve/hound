import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { getPinballBoard, pinballReady, type PinballBoard, type PinballPrizes, type PinballState } from '../challenges/pinballApi';
import { ordinal } from '../challenges/lanesApi';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { PinballArt } from '../pinball/PinballArt';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Hound Pinball on the challenge's page (0353), picture first (components/
// picture/PictureFirst.tsx): the table with today's score, your place big,
// today's balls as circles (boxes past five), the rules folded, one on one
// head to head, and the board around you (top, friends, your club).
// "Launch ball N" is pinned to the page. The table is 3D, so it needs a
// 1.3.0 build (HAS_3D): before that the card shows the board and how to
// update, and nothing is pinned.

type Tab = 'top' | 'friends' | 'club';

export function pinballPrizeRows(p: PinballPrizes, currency: string, jackpotBones: number): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: '4th to 10th', value: `${p.top10.toLocaleString()} ${currency}` });
  if (jackpotBones > 0) rows.push({ label: 'Every Jackpot', value: `${jackpotBones.toLocaleString()} ${currency}` });
  return rows;
}

export function pinballTodayLine(s: PinballState, sw: string): string {
  if (s.over) return 'The table is closed: the board is final.';
  const played = `${s.ballsUsed} of ${s.ballsOpen} ${s.ballsOpen === 1 ? 'ball' : 'balls'} today`;
  if (s.ballsLeft > 0) return played;
  if (s.nextBallAt != null) return `${played} · the next at ${s.nextBallAt.toLocaleString()} ${sw} (${Math.max(0, s.nextBallAt - s.points).toLocaleString()} to go)`;
  return `${played} · more tomorrow`;
}

// A ball's score, short enough for a pip ("12k").
function shortScore(n: number): string {
  if (n < 10000) return n.toLocaleString();
  if (n < 1000000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
}

// Today's balls: played (its score), ready, then locked.
function pinballPips(s: PinballState): Pip[] {
  return Array.from({ length: Math.max(s.maxBalls, s.ballsOpen, 1) }, (_, i): Pip => {
    if (i < s.ballsUsed) {
      const b = s.today.find((x) => x.ball === i + 1);
      return { state: 'done', mark: b ? shortScore(b.score) : undefined };
    }
    return i < s.ballsOpen ? { state: 'ready' } : { state: 'lock' };
  });
}

export function PinballCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
}: {
  challengeId: string;
  state: PinballState | null;
  onPlay: () => void;
  onPrizes?: (p: PinballPrizes, jackpotBones: number) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<PinballBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [w, setW] = useState(0);

  useEffect(() => {
    let live = true;
    setBoard(null);
    getPinballBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.ballsUsed]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes, state.jackpotBones);
  }, [state?.prizes, state?.jackpotBones, onPrizes]);

  const ready = HAS_3D && state ? pinballReady(state) : 0;
  const pinned = usePinnedAction(ready > 0 && state ? { label: `Launch ball ${state.ballsUsed + 1}`, onPress: onPlay } : null);
  const needsUpdate = !HAS_3D && !state?.over;
  const toGo = state && state.ballsLeft === 0 ? (state.nextBallAt != null ? `${Math.max(0, state.nextBallAt - state.points).toLocaleString()} to go` : 'Tomorrow') : null;
  const boxes = !!state && Math.max(state.maxBalls, state.ballsOpen) > 5;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <View style={styles.art} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && <PinballArt w={w} h={170} look={state?.look ?? 'kennel'} score={state?.joined ? state.todayScore : null} />}
      </View>
      {needsUpdate && (
        <View style={styles.update}>
          <Text style={styles.updateTitle}>It’s in 3D: update Hound to 1.3.0 to play</Text>
          <Text style={styles.updateNote}>The update is free.</Text>
          <Pressable onPress={() => void openStoreForUpdate()} style={styles.play} accessibilityRole="button">
            <Text style={styles.playText}>Update Hound</Text>
          </Pressable>
        </View>
      )}
      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            unit={state.jackpots > 0 ? `pts · ${state.jackpots} ${state.jackpots === 1 ? 'Jackpot' : 'Jackpots'}` : 'pts'}
            empty="No balls yet"
            label={HAS_3D && !state.over && state.started ? 'TODAY’S BALLS' : undefined}
            right={HAS_3D && !state.over && state.started && boxes && toGo ? `next: ${toGo}` : null}
          >
            {HAS_3D && !state.over && state.started && <TodayPips kind={boxes ? 'boxes' : 'circles'} pips={pinballPips(state)} toGo={toGo} />}
          </GameHero>
          {!state.over && (
            <RulesFold>
              {`${state.freeBalls} ${state.freeBalls === 1 ? 'ball' : 'balls'} a day ${state.freeBalls === 1 ? 'is' : 'are'} free; every ${state.perBall.toLocaleString()} ${sw} adds one, up to ${state.maxBalls}. ${state.dayScore === 'total' ? 'All your balls each day add up.' : 'Your best ball each day counts.'}${state.isGlobal ? ` Every ball pays Paw Coins (1 per ${state.pawRate.toLocaleString()} points).` : ''} Spell H-O-U-N-D for multiball.`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>
          Join for {state.freeBalls} free {state.freeBalls === 1 ? 'ball' : 'balls'} a day.
        </Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && ready > 0 && !pinned && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>
            Launch ball {state.ballsUsed + 1}
            {ready > 1 ? ` · ${ready} balls ready` : ''}
          </Text>
        </Pressable>
      )}

      {state && !state.isGlobal && state.players === 2 && board && board.rows.length === 2 && (
        <HeadToHead rows={board.rows} styles={styles} colors={colors} />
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
        <Text style={styles.note}>No balls played yet.</Text>
      ) : (
        <AroundYou
          rows={board.rows}
          me={board.me}
          isMe={(r) => r.isMe}
          keyOf={(r) => r.userId}
          render={(r) => (
            <View style={[styles.row, r.isMe && styles.rowMe]}>
              <Text style={styles.pos}>{r.pos == null ? '' : r.tied ? `T${r.pos}` : r.pos}</Text>
              <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} iconId={r.iconId} />
              <Text style={styles.name} numberOfLines={1}>
                {r.isMe ? 'You' : r.name}
              </Text>
              <Text style={styles.sub}>
                best {r.bestBall.toLocaleString()}
                {r.jackpots > 0 ? ` · ${r.jackpots} JP` : ''}
              </Text>
              <Text style={styles.total}>{r.total.toLocaleString()}</Text>
            </View>
          )}
        />
      )}
    </Card>
  );
}

// One on one (Steve, Dec 2026: "can pinball also be a 1 on 1 game"): you
// and your friend side by side, today and over the days, and who leads.
function HeadToHead({ rows, styles, colors }: { rows: PinballBoard['rows']; styles: ReturnType<typeof makeStyles>; colors: Palette }) {
  const me = rows.find((r) => r.isMe) ?? rows[0];
  const them = rows.find((r) => r !== me) ?? rows[1];
  const gap = me.total - them.total;
  const line =
    me.total === 0 && them.total === 0
      ? 'No balls yet. First ball sets the pace.'
      : gap > 0
        ? `You lead by ${gap.toLocaleString()}`
        : gap < 0
          ? `${them.name} leads by ${(-gap).toLocaleString()}`
          : 'All square';
  const side = (r: (typeof rows)[number], mine: boolean) => (
    <View style={[styles.vsSide, mine && { backgroundColor: withAlpha(colors.accent, 0.14) }]}>
      <Text style={styles.vsName} numberOfLines={1}>
        {mine ? 'You' : r.name}
      </Text>
      <Text style={styles.vsTotal}>{r.total.toLocaleString()}</Text>
      <Text style={styles.sub}>
        today {r.today.toLocaleString()} · best {r.bestBall.toLocaleString()}
      </Text>
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.vsRow}>
        {side(me, true)}
        <Text style={styles.vs}>vs</Text>
        {side(them, false)}
      </View>
      <Text style={[styles.note, { textAlign: 'center' }]}>{line}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    art: { height: 170, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1b1d3a' },
    score: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    update: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.1) },
    updateTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    updateNote: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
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
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 56, textAlign: 'right' },
    vsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    vsSide: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    vsName: { fontSize: 13, color: withAlpha(colors.text, 0.75) },
    vsTotal: { fontFamily: font.heading, fontSize: 22, color: colors.text },
    vs: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.5) },
  });
}
