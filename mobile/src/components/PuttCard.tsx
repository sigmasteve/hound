import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { getPuttBoard, holesReady, toParText, type PuttBoard, type PuttCardHole, type PuttPrizes, type PuttState } from '../challenges/puttApi';
import { ordinal } from '../challenges/lanesApi';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Putt-Putt on the challenge's page (0331), picture first (components/
// picture/PictureFirst.tsx): your place big and your score to par, today's
// holes as boxes and the hole you're on, the scorecard of all 18, the rules
// folded, and the board around you (top, friends, your club). "Play hole N" is pinned
// to the page. The course is 3D, so it needs a 1.3.0 build (HAS_3D):
// before that the card shows the board and how to update (Steve, Dec 2026:
// the incentive to upgrade), and nothing is pinned.

type Tab = 'top' | 'friends' | 'club';

export function puttPrizeRows(p: PuttPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.ace > 0) rows.push({ label: 'Every hole in one', value: `${p.ace.toLocaleString()} ${currency}` });
  return rows;
}

// "Hole 4 · The Windmill · par 2".
export function puttHoleLine(s: PuttState): string | null {
  if (s.current == null) return null;
  const h = s.card.find((c) => c.n === s.current) ?? (s.hole ? { name: s.hole.name, par: s.hole.par } : null);
  return h ? `Hole ${s.current} · ${h.name} · par ${h.par}` : `Hole ${s.current}`;
}

// Today's holes in a line: "2 of 3 holes today", or what opens the next.
export function puttTodayLine(s: PuttState, sw: string): string {
  if (s.over) return 'The course is closed: the card is final.';
  if (s.holesDone >= 18) return 'All 18 played. Your card is in.';
  const ready = holesReady(s);
  const played = `${s.startedToday} of ${s.openToday} ${s.openToday === 1 ? 'hole' : 'holes'} today`;
  if (ready > 0) return played;
  if (s.nextHoleAt != null) {
    const left = Math.max(0, s.nextHoleAt - s.points);
    return `${played} · the next opens at ${s.nextHoleAt.toLocaleString()} ${sw} (${left.toLocaleString()} to go)`;
  }
  return `${played} · more tomorrow`;
}

// Today's holes as boxes: played (its strokes), ready (the one you're on
// too), then locked. Holes go in order, so today's finished ones are the
// last of those done.
function puttPips(s: PuttState): Pip[] {
  const inPlay = s.strokes > 0 && s.current != null;
  const doneToday = Math.max(0, s.startedToday - (inPlay ? 1 : 0));
  const n = s.unlimited ? Math.max(s.openToday + (s.nextHoleAt != null ? 1 : 0), s.startedToday, 1) : Math.max(3, s.openToday);
  const left = 18 - s.holesDone + doneToday;
  return Array.from({ length: Math.min(n, left) }, (_, i): Pip => {
    if (i < doneToday) {
      const c = s.card.find((x) => x.n === s.holesDone - doneToday + i + 1);
      return { state: 'done', mark: c?.strokes != null ? `${c.strokes}${c.pickedUp ? '*' : ''}` : undefined };
    }
    return i < s.openToday ? { state: 'ready' } : { state: 'lock' };
  });
}

export function PuttCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
}: {
  challengeId: string;
  state: PuttState | null;
  onPlay: () => void;
  onPrizes?: (p: PuttPrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<PuttBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    getPuttBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.holesDone]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const ready = HAS_3D && state ? holesReady(state) : 0;
  const pinned = usePinnedAction(ready > 0 && state?.current != null ? { label: `Play hole ${state.current}`, onPress: onPlay } : null);
  const needsUpdate = !HAS_3D && !state?.over;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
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
            score={state.holesDone > 0 ? toParText(state.toPar) : null}
            unit={state.holesDone > 0 ? `thru ${state.holesDone}${state.aces > 0 ? ` · ${state.aces} ${state.aces === 1 ? 'ace' : 'aces'}` : ''}` : ''}
            empty="No holes yet"
            label={!HAS_3D || state.over || !state.started ? undefined : state.holesDone >= 18 ? 'ALL 18 PLAYED' : 'TODAY’S HOLES'}
            right={HAS_3D && !state.over && state.holesDone < 18 ? puttHoleLine(state) : null}
          >
            {HAS_3D && !state.over && state.started && state.holesDone < 18 && (
              <TodayPips
                kind="boxes"
                pips={puttPips(state)}
                toGo={state.nextHoleAt != null ? `${Math.max(0, state.nextHoleAt - state.points).toLocaleString()} to go` : 'Tomorrow'}
              />
            )}
          </GameHero>
          <Scorecard card={state.card} current={state.over ? null : state.current} styles={styles} />
          {!state.over && (
            <RulesFold>
              {`18 holes of mini golf, par 51, played in order. The first hole each day is free; every ${state.perHole.toLocaleString()} ${sw} opens another${state.unlimited ? '.' : ', up to 3 a day.'} 6 is the most on a hole. Lowest to par wins.`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to play 18 holes of mini golf.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && ready > 0 && !pinned && state.current != null && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>
            Play hole {state.current}
            {ready > 1 ? ` · ${ready} holes ready` : ''}
          </Text>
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
        <Text style={styles.note}>No holes played yet.</Text>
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
              <Text style={styles.sub}>
                {r.holes >= 18 ? 'F' : `thru ${r.holes}`}
                {r.aces > 0 ? ` · ${r.aces} ace${r.aces === 1 ? '' : 's'}` : ''}
              </Text>
              <Text style={styles.total}>{toParText(r.toPar)}</Text>
            </View>
          )}
        />
      )}
    </Card>
  );
}

// The 18 holes in two rows of nine: strokes on finished holes, coloured
// against par (under green, over amber), the hole you're on ringed.
function Scorecard({ card, current, styles }: { card: PuttCardHole[]; current: number | null; styles: Styles }) {
  if (card.length === 0) return null;
  const nine = (from: number) => card.filter((c) => c.n >= from && c.n < from + 9);
  return (
    <View style={{ gap: 4 }}>
      {[1, 10].map((from) => (
        <View key={from} style={styles.strip}>
          {nine(from).map((c) => {
            const d = c.done && c.strokes != null ? c.strokes - c.par : null;
            return (
              <View
                key={c.n}
                style={[
                  styles.cell,
                  d != null && d < 0 && styles.cellUnder,
                  d != null && d > 0 && styles.cellOver,
                  c.done && c.strokes === 1 && styles.cellAce,
                  c.n === current && styles.cellNow,
                ]}
                accessibilityLabel={`Hole ${c.n}, ${c.name}, par ${c.par}${c.done && c.strokes != null ? `, ${c.strokes}` : ''}`}
              >
                <Text style={styles.cellN}>{c.n}</Text>
                <Text style={styles.cellS}>{c.done && c.strokes != null ? `${c.strokes}${c.pickedUp ? '*' : ''}` : '·'}</Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    hole: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    score: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    update: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.1) },
    updateTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    updateNote: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    strip: { flexDirection: 'row', gap: 3 },
    cell: { flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 6, backgroundColor: withAlpha(colors.text, 0.06), borderWidth: 1.5, borderColor: 'transparent' },
    cellUnder: { backgroundColor: withAlpha(colors.green, 0.28) },
    cellOver: { backgroundColor: withAlpha('#f0a030', 0.25) },
    cellAce: { backgroundColor: withAlpha('#ffd24a', 0.55) },
    cellNow: { borderColor: colors.accent },
    cellN: { fontSize: 9.5, color: withAlpha(colors.text, 0.55) },
    cellS: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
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
    total: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, minWidth: 40, textAlign: 'right' },
  });
}
