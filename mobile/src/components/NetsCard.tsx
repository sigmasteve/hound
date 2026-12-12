import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { usePinnedAction } from './PinnedAction';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { useStepsWord } from '../challenges/stepsWord';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { useAuth } from '../auth/AuthContext';
import { ordinal } from '../challenges/lanesApi';
import { getNetsBoard, oversReady, setNetsTraining, type NetsBoard, type NetsBoardRow, type NetsPrizes, type NetsState } from '../challenges/netsApi';
import { LESSONS } from '../nets/lessons';
import { flagOf } from '../regional/countries';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Cricket Nets on the challenge's page (0375), picture first (components/
// picture/PictureFirst.tsx): today's lesson in a line, your place big,
// today's overs as circles, the days, the rules folded, and the board around
// you (top, friends, your club). Once it's over, the podium and your Bones. "Bat" (or "Bowl"
// on the bowling day) is pinned to the page (usePinnedAction). An admin
// sees the Training switch: the lessons, baseball comparisons and calls in
// plain words, on or off for this game (Steve: validate it in India first).

type Tab = 'top' | 'friends' | 'club';

export function netsPrizeRows(p: NetsPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.six > 0) rows.push({ label: 'Every six', value: `${p.six.toLocaleString()} ${currency}` });
  return rows;
}

// "1 of 2 overs today", or what opens the next.
export function netsTodayLine(s: NetsState, sw: string): string {
  if (s.over) return 'The Nets are over: the board is final.';
  if (!s.started) return 'It hasn’t started yet.';
  const played = `${s.oversDone} of ${s.oversTotal} ${s.oversTotal === 1 ? 'over' : 'overs'} today`;
  if (oversReady(s) > 0) return played;
  if (s.nextOverAt != null && s.oversTotal < s.oversMax) {
    const left = Math.max(0, s.nextOverAt - s.points);
    return `${played} · the next opens at ${s.nextOverAt.toLocaleString()} ${sw} (${left.toLocaleString()} to go)`;
  }
  return `${played} · more tomorrow`;
}

// Today's overs as circles: played, ready, then locked (the first says
// what's left to open it).
function netsPips(s: NetsState): Pip[] {
  return Array.from({ length: Math.max(s.oversMax, s.oversTotal, 1) }, (_, i) =>
    i < s.oversDone ? { state: 'done' as const, mark: i === s.oversDone - 1 && s.todayBest != null ? `Best ${s.todayBest}` : 'Done' } : i < s.oversTotal ? { state: 'ready' as const } : { state: 'lock' as const },
  );
}
function netsToGo(s: NetsState): string | null {
  if (s.nextOverAt == null || s.oversTotal >= s.oversMax) return 'Tomorrow';
  return `${Math.max(0, s.nextOverAt - s.points).toLocaleString()} to go`;
}

export function NetsCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
  onChanged,
}: {
  challengeId: string;
  state: NetsState | null;
  onPlay: () => void;
  onPrizes?: (p: NetsPrizes) => void;
  onChanged?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<NetsBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [training, setTraining] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    setError(null);
    getNetsBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.oversDone]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);
  useEffect(() => {
    if (state) setTraining(state.training);
  }, [state?.training]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = state ? oversReady(state) : 0;
  const verb = state?.role === 'bowl' ? 'Bowl' : 'Bat';
  const playLabel = `${verb}${ready > 1 ? ` · ${ready} overs today` : ''}`;
  const pinned = usePinnedAction(ready > 0 ? { label: playLabel, onPress: onPlay } : null);
  const final = board?.status === 'final' || !!state?.over;
  const podium = final && board ? board.podium.slice(0, 3) : [];
  const meId = board?.me?.userId;
  const lesson = state ? LESSONS[state.lesson] : null;

  const flipTraining = async (on: boolean) => {
    setTraining(on);
    try {
      await setNetsTraining(challengeId, on);
      onChanged?.();
    } catch (e) {
      setTraining(!on);
      Alert.alert('Training', e instanceof Error ? e.message : 'Try again.');
    }
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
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

      {state && !state.over && lesson && (
        <View style={styles.lesson}>
          <Text style={styles.lessonKicker}>
            DAY {state.dayNo} OF {state.days} · {state.role === 'bowl' ? 'YOU BOWL' : 'YOU BAT'}
            {state.mult > 1 ? ` · ×${state.mult}` : ''}
          </Text>
          <Text style={styles.lessonTitle}>{lesson.title}</Text>
          <Text style={styles.note}>{lesson.short}</Text>
        </View>
      )}

      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            empty="No overs yet"
            label={state.over || !state.started ? undefined : 'TODAY’S OVERS'}
            right={state.sixes > 0 ? `${state.sixes} ${state.sixes === 1 ? 'six' : 'sixes'}` : null}
          >
            {!state.over && state.started && <TodayPips pips={netsPips(state)} toGo={netsToGo(state)} />}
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
            <View style={styles.pills}>
              {board.myBones.placeBones > 0 && (
                <Text style={[styles.pill, styles.pillGood]}>
                  +{board.myBones.placeBones.toLocaleString()} {currency} for {board.myBones.place ? ordinal(board.myBones.place) : 'your place'}
                </Text>
              )}
              {board.myBones.sixBones > 0 && (
                <Text style={[styles.pill, styles.pillGood]}>
                  +{board.myBones.sixBones.toLocaleString()} {currency} for sixes
                </Text>
              )}
            </View>
          )}
          {!state.over && (
            <RulesFold>
              {`${state.training && lesson ? `${lesson.lines[0]} ` : ''}A short lesson, then 6 balls a day. ${state.oversFree === 1 ? 'One over a day is free' : `${state.oversFree} overs a day are free`}, and every ${state.overPer.toLocaleString()} ${sw} opens another, up to ${state.oversMax}. ${state.strengthPower.toLocaleString()} strength ${sw} give power (more sixes), ${state.cardioSteady.toLocaleString()} cardio a steady eye (timing counts closer). Your best over each day adds up.`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to learn cricket an over a day.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}

      {state && ready > 0 && !pinned && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>{playLabel}</Text>
        </Pressable>
      )}

      {user?.isAdmin && state && training != null && (
        <View style={styles.admin}>
          <View style={{ flex: 1 }}>
            <Text style={styles.adminTitle}>Training</Text>
            <Text style={styles.note}>{training ? 'On: lessons and calls in plain words.' : 'Off: the game alone.'}</Text>
          </View>
          <Switch
            value={training}
            onValueChange={flipTraining}
            trackColor={{ true: colors.green, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
            accessibilityLabel="Training"
          />
        </View>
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
        <Text style={styles.note}>No overs yet.</Text>
      ) : (
        <AroundYou rows={board.rows} me={board.me} isMe={(r) => r.isMe} keyOf={(r) => r.userId} render={(r) => <BoardRow r={r} styles={styles} />} />
      )}
    </Card>
  );
}

function BoardRow({ r, styles }: { r: NetsBoardRow; styles: Styles }) {
  return (
    <View style={[styles.row, r.isMe && styles.rowMe]}>
      <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
      <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
      <Text style={styles.name} numberOfLines={1}>
        {r.isMe ? 'You' : r.name}
        {r.country ? ` ${flagOf(r.country)}` : ''}
      </Text>
      <Text style={styles.sub}>
        {r.sixes > 0 ? `${r.sixes} × 6 · ` : ''}best {r.bestOver}
      </Text>
      <Text style={styles.total}>{r.total.toLocaleString()}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    score: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    lesson: { gap: 3, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.1) },
    lessonKicker: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.8, color: colors.green },
    lessonTitle: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    days: { flexDirection: 'row', gap: 5 },
    day: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.05), borderWidth: 1.5, borderColor: 'transparent' },
    dayPlayed: { backgroundColor: withAlpha(colors.green, 0.2) },
    dayToday: { borderColor: colors.accent },
    dayN: { fontSize: 10.5, color: withAlpha(colors.text, 0.55) },
    dayScore: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    podium: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
    step: { flex: 1, borderRadius: 14, padding: 10, gap: 3, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: withAlpha(colors.text, 0.05) },
    stepChamp: { borderWidth: 2, borderColor: '#e0b56a', backgroundColor: withAlpha(colors.accent, 0.14) },
    champ: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.8, color: '#e0b56a' },
    stepName: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    stepScore: { fontSize: 12, color: withAlpha(colors.text, 0.72) },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    pill: { fontSize: 12, fontFamily: font.headingSemibold, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', color: colors.text },
    pillGood: { backgroundColor: withAlpha(colors.green, 0.2) },
    play: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
    playText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    admin: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    adminTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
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
