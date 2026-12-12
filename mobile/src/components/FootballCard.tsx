import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import {
  EVENT_NAMES,
  getFootballBoard,
  ordinal,
  playsLeft,
  runsLeft,
  triesLeft,
  type FootballBoard,
  type FootballEvent,
  type FootballPrizes,
  type FootballState,
} from '../challenges/footballApi';
import { AroundYou, GameHero, RulesFold } from './picture/PictureFirst';

// Punt, Pass & Kick on the challenge's page (0298), picture first
// (components/picture/PictureFirst.tsx): your place big, today's best in each
// event this game uses with its tries as dots, the rules folded, and the
// board around you (top, friends, your club). "Play today's tries" is pinned to the page (usePinnedAction).

type Tab = 'top' | 'friends' | 'club';

export function footballPrizeRows(p: FootballPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.longestRun > 0) rows.push({ label: 'Longest Breakaway run', value: `${p.longestRun.toLocaleString()} ${currency}` });
  return rows;
}

export function FootballCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
}: {
  challengeId: string;
  // Your day (football_state); null until it's loaded.
  state: FootballState | null;
  onPlay: () => void;
  onPrizes?: (p: FootballPrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<FootballBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    getFootballBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const left = state ? playsLeft(state) : 0;
  const pinned = usePinnedAction(left > 0 ? { label: `Play today's tries · ${left} left`, onPress: onPlay } : null);

  const events: FootballEvent[] = state?.events ?? ['punt', 'pass', 'kick', 'run'];
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            empty="No scores yet"
            label={state.over ? undefined : state.todayScore > 0 ? `TODAY · ${state.todayScore} PTS` : 'TODAY'}
            right={
              left === 0 && !state.over
                ? state.tries.nextExtraAt != null
                  ? `extra try: ${Math.max(0, state.tries.nextExtraAt - state.points).toLocaleString()} to go`
                  : 'more tomorrow'
                : null
            }
          >
            <View style={styles.events}>
              {events.map((e) => {
                const total = e === 'run' ? state.run.runsTotal : state.tries.perEvent;
                const used = e === 'run' ? Math.min(state.run.runsUsed, total) : Math.min(state.tries.used[e], total);
                const extra = e === 'run' ? 0 : triesLeft(state, e) - (total - used);
                return (
                  <View key={e} style={styles.event} accessibilityLabel={`${EVENT_NAMES[e]}: best ${state.best[e] ?? 'none'}, ${e === 'run' ? runsLeft(state) : triesLeft(state, e)} left`}>
                    <Text style={styles.eventName}>{EVENT_NAMES[e]}</Text>
                    <Text style={styles.eventBest}>{state.best[e] ?? '—'}</Text>
                    {!state.over && (
                      <View style={styles.dots}>
                        {Array.from({ length: Math.min(total, 6) }, (_, i) => (
                          <View key={i} style={[styles.dot, i < used ? styles.dotUsed : styles.dotOpen]} />
                        ))}
                        {extra > 0 && <Text style={styles.eventLeft}>+{extra}</Text>}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </GameHero>
          {!state.over && (
            <RulesFold>
              {`Three tries each at a punt, a pass and a field goal every day, plus Breakaway runs. Each event’s best try counts. Every 2,500 ${sw} is an extra try, and a Breakaway touchdown is one more. Today: ${state.points.toLocaleString()} ${sw}.`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to punt, pass and kick every day.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      {state && left > 0 && !pinned && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>Play · {left} left</Text>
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
        <Text style={styles.note}>No scores yet.</Text>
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
              <Text style={styles.sub}>{r.bestRun != null ? `run ${r.bestRun}` : ''}</Text>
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
    events: { flexDirection: 'row', gap: 6 },
    event: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.green, 0.1) },
    eventName: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    eventBest: { fontSize: 20, fontFamily: font.headingSemibold, color: colors.text },
    eventLeft: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    dots: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
    dot: { width: 9, height: 9, borderRadius: 5 },
    dotUsed: { backgroundColor: '#2fa36b' },
    dotOpen: { backgroundColor: '#f08a24' },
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
