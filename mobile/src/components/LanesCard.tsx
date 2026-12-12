import React, { useEffect, useMemo, useState } from 'react';
import { clubPrizes } from '../clubs/clubPrizes';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { framesReady, getLanesBoard, ordinal, type LanesBoard, type LanesPrizes, type LanesState } from '../challenges/lanesApi';

// Kennel Lanes on the challenge's page (0313): today's game frame by frame,
// the frames Move points have opened, today's perks, and the board (top,
// friends, your club). "Bowl frame N" is pinned to the page.

type Tab = 'top' | 'friends' | 'club';

export function lanesPrizeRows(p: LanesPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.highGame > 0) rows.push({ label: 'High game of the week', value: `${p.highGame.toLocaleString()} ${currency}` });
  return rows;
}

export function LanesCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
}: {
  challengeId: string;
  state: LanesState | null;
  onPlay: () => void;
  onPrizes?: (p: LanesPrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<LanesBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    getLanesBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const ready = state ? framesReady(state) : 0;
  usePinnedAction(ready > 0 && state?.next.frame ? { label: `Bowl frame ${state.next.frame} · ${ready} ready`, onPress: onPlay } : null);

  const byF = new Map((state?.game.frames ?? []).map((f) => [f.f, f]));
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={styles.h}>Kennel Lanes</Text>
      {state && state.joined ? (
        <>
          <View style={styles.headRow}>
            <Text style={styles.sub}>Today’s game</Text>
            <Text style={styles.score}>{state.game.score}</Text>
          </View>
          <View style={styles.frames}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((f) => {
              const fr = byF.get(f);
              const open = f <= state.framesOpen;
              return (
                <View key={f} style={[styles.frame, fr ? styles.frameDone : open ? styles.frameOpen : styles.frameShut]}>
                  <Text style={styles.frameText}>{fr ? fr.marks.join('') : ''}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.note}>
            {state.game.done
              ? `Today’s game is done: ${state.game.score}. Back tomorrow.`
              : `${state.framesOpen} of 10 frames open: 3 to start, one more every 1,000 ${sw}.${
                  state.nextFrameAt != null ? ` ${Math.max(0, state.nextFrameAt - state.points).toLocaleString()} more opens the next.` : ''
                }`}
          </Text>
          <View style={styles.perks}>
            <Text style={[styles.perk, state.perks.heavy && styles.perkOn]}>
              {state.perks.need.toLocaleString()} strength {sw}: heavy ball{state.perks.heavy ? ' ✓' : ''}
            </Text>
            <Text style={[styles.perk, state.perks.steady && styles.perkOn]}>
              {state.perks.need.toLocaleString()} cardio {sw}: steady hand{state.perks.steady ? ' ✓' : ''}
            </Text>
          </View>
          <Text style={styles.note}>
            Week: {state.total.toLocaleString()}
            {state.bestDays ? ` (your best ${state.bestDays} days)` : ' (every day added up)'}
            {state.rank ? ` · ${ordinal(state.rank)} of ${state.players}` : ''}
          </Text>
        </>
      ) : state ? (
        <Text style={styles.note}>Join to bowl: a game of 10 frames every day, rolled with a swipe.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && ready > 0 && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>Bowl · {ready} {ready === 1 ? 'frame' : 'frames'} ready</Text>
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
          <View style={styles.row}>
            <Text style={[styles.pos, { opacity: 0 }]}>0</Text>
            <Text style={[styles.name, styles.colHead, { marginLeft: 36 }]}>{board.bestDays ? `Best ${board.bestDays} days` : 'Every day'}</Text>
            <Text style={[styles.col, styles.colHead]}>Today</Text>
            <Text style={[styles.total, styles.colHead]}>Week</Text>
          </View>
          {board.rows.map((r) => (
            <View key={r.userId} style={[styles.row, r.isMe && styles.rowMe]}>
              <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
              <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
              <Text style={styles.name} numberOfLines={1}>
                {r.isMe ? 'You' : r.name}
              </Text>
              <Text style={styles.col}>{r.today || ''}</Text>
              <Text style={styles.total}>{r.total.toLocaleString()}</Text>
            </View>
          ))}
          <Text style={styles.note}>
            {board.players} bowling{clubPrizes(state?.prizes) ? ` · prizes in ${currency} at the end` : ''}
          </Text>
        </View>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    sub: { fontSize: 14, color: withAlpha(colors.text, 0.7) },
    score: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    frames: { flexDirection: 'row', gap: 3 },
    frame: { flex: 1, height: 22, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
    frameDone: { backgroundColor: withAlpha(colors.accent, 0.85) },
    frameOpen: { backgroundColor: withAlpha(colors.accent, 0.28) },
    frameShut: { backgroundColor: withAlpha(colors.text, 0.08) },
    frameText: { fontSize: 10, fontFamily: font.headingSemibold, color: '#fff' },
    perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    perk: { fontSize: 12.5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, overflow: 'hidden', color: withAlpha(colors.text, 0.7), backgroundColor: withAlpha(colors.text, 0.06) },
    perkOn: { color: colors.text, backgroundColor: withAlpha(colors.green, 0.22) },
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
    col: { width: 44, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.6) },
    colHead: { fontSize: 11, color: withAlpha(colors.text, 0.5) },
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 48, textAlign: 'right' },
  });
}
