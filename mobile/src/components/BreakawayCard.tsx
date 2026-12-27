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
import { getBkBoard, runsReady, type BkBoard, type BkBoardRow, type BkPrizes, type BkState } from '../challenges/breakawayApi';
import { ordinal } from '../challenges/lanesApi';
import { AroundYou, GameHero, RulesFold, TodayPips, type Pip } from './picture/PictureFirst';

// Breakaway on the challenge's page (0334), picture first (components/
// picture/PictureFirst.tsx): your place big, today's runs as circles (each
// run's yards, TD for a touchdown), the kit for every run (juice, spins,
// stiff-arms, hurdles), the rules folded, and the board around you (top,
// friends, your club). Once it's over, the podium and your Bones. "Run" is pinned
// to the page (usePinnedAction). It plays on every build: 3D on 1.3.0, 2D
// before, so there's no update gate.

type Tab = 'top' | 'friends' | 'club';

export function bkPrizeRows(p: BkPrizes, currency: string): { label: string; value: string }[] {
  const rows = p.places.map((b, i) => ({ label: `${ordinal(i + 1)} place`, value: `${b.toLocaleString()} ${currency}` }));
  if (p.top10 > 0) rows.push({ label: `${ordinal(p.places.length + 1)} to 10th`, value: `${p.top10.toLocaleString()} ${currency}` });
  if (p.td > 0) rows.push({ label: 'Every touchdown', value: `${p.td.toLocaleString()} ${currency}` });
  return rows;
}

// Today's runs in a line: "1 of 3 runs today", or what opens the next.
export function bkTodayLine(s: BkState, sw: string): string {
  if (s.over) return 'The game is over: the board is final.';
  if (!s.started) return 'It hasn’t started yet.';
  const ready = runsReady(s);
  const played = `${s.runsUsed} of ${s.runsTotal} ${s.runsTotal === 1 ? 'run' : 'runs'} today`;
  if (ready > 0) return played;
  if (s.nextRunAt != null && s.runsTotal < s.runsMax) {
    const left = Math.max(0, s.nextRunAt - s.points);
    return `${played} · the next opens at ${s.nextRunAt.toLocaleString()} ${sw} (${left.toLocaleString()} to go)`;
  }
  return `${played} · more tomorrow`;
}

// "Best today 54" or "Best today 90 · a touchdown" (a run scores its
// yards, +20 a touchdown).
export function bkBestLine(s: BkState): string | null {
  if (s.todayBest == null) return null;
  return `Best today ${s.todayBest}${s.tdToday ? ' · a touchdown' : ''}`;
}

// Today's runs as circles: run (its yards, or TD), ready, then locked (the
// first says what's left to open it).
function bkPips(s: BkState): Pip[] {
  return Array.from({ length: Math.max(s.runsMax, s.runsTotal, 1) }, (_, i): Pip => {
    if (i < s.runsUsed) {
      const r = s.today.find((x) => x.n === i + 1);
      return { state: 'done', mark: r ? (r.end === 'td' ? 'TD!' : `${r.yards} yd`) : 'Done' };
    }
    return i < s.runsTotal ? { state: 'ready' } : { state: 'lock' };
  });
}
function bkToGo(s: BkState): string | null {
  if (s.nextRunAt == null || s.runsTotal >= s.runsMax) return 'Tomorrow';
  return `${Math.max(0, s.nextRunAt - s.points).toLocaleString()} to go`;
}

export function BreakawayCard({
  challengeId,
  state,
  onPlay,
  onPrizes,
}: {
  challengeId: string;
  state: BkState | null;
  onPlay: () => void;
  onPrizes?: (p: BkPrizes) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { sw } = useStepsWord();
  const currency = useCurrencyName();
  const [tab, setTab] = useState<Tab>('top');
  const [board, setBoard] = useState<BkBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setBoard(null);
    setError(null);
    getBkBoard(challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [challengeId, tab, state?.total, state?.runsUsed]);

  useEffect(() => {
    if (state?.prizes && onPrizes) onPrizes(state.prizes);
  }, [state?.prizes, onPrizes]);

  const ready = state ? runsReady(state) : 0;
  const runLabel = `Run${ready > 1 ? ` · ${ready} left today` : ''}`;
  const pinned = usePinnedAction(ready > 0 ? { label: runLabel, onPress: onPlay } : null);
  const final = board?.status === 'final' || !!state?.over;
  const podium = final && board ? board.podium.slice(0, 3) : [];
  const meId = board?.me?.userId;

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

      {state && state.joined ? (
        <>
          <GameHero
            place={state.rank}
            of={state.players}
            score={state.total > 0 ? state.total.toLocaleString() : null}
            empty="No runs yet"
            label={state.over || !state.started ? undefined : 'TODAY’S RUNS'}
            right={[state.tds > 0 ? `${state.tds} TD` : '', state.bestYards > 0 ? `longest ${state.bestYards} yd` : ''].filter(Boolean).join(' · ') || null}
          >
            {!state.over && state.started && <TodayPips pips={bkPips(state)} toGo={bkToGo(state)} />}
          </GameHero>
          {state.over && board?.myBones && board.myBones.total > 0 && (
            <View style={styles.pills}>
              {board.myBones.placeBones > 0 && (
                <Text style={[styles.pill, styles.pillGood]}>
                  +{board.myBones.placeBones.toLocaleString()} {currency} for {board.myBones.place ? ordinal(board.myBones.place) : 'your place'}
                </Text>
              )}
              {board.myBones.tdBones > 0 && (
                <Text style={[styles.pill, styles.pillGood]}>
                  +{board.myBones.tdBones.toLocaleString()} {currency} for touchdowns
                </Text>
              )}
            </View>
          )}
          {!state.over && (
            <View style={styles.kit}>
              <Text style={styles.kitTitle}>Kit for each run</Text>
              <View style={styles.kitRow}>
                <KitItem styles={styles} value={`${state.kit.juice} yd`} label="juice" />
                <KitItem styles={styles} value={String(state.kit.spins)} label={state.kit.spins === 1 ? 'spin' : 'spins'} />
                <KitItem styles={styles} value={String(state.kit.stiffArms)} label={state.kit.stiffArms === 1 ? 'stiff-arm' : 'stiff-arms'} />
                <KitItem styles={styles} value={String(state.kit.hurdles)} label={state.kit.hurdles === 1 ? 'hurdle' : 'hurdles'} />
              </View>
            </View>
          )}
          {!state.over && (
            <RulesFold>
              {`Run back the kickoff through ${state.v === 2 ? '16 tacklers in 7 lanes' : '12 tacklers in 5 lanes'}.${state.v === 2 ? ` Swipe down or tap Pitch to toss it two lanes over to your trailer: ${state.pitchFree} a run, +1 a ${state.pitchPer.toLocaleString()} ${sw}, up to ${state.pitchMax}, and each costs ${state.kit.pitchYards} yards of juice.` : ''} Juice is how far you can run: ${state.juiceBase} yards plus 1 a ${state.juicePer.toLocaleString()} ${sw}, and every water bottle adds ${state.kit.bottleYards} and every tackler you beat ${state.kit.beatYards}. Cardio ${sw} add spins, strength ${sw} stiff-arms, and every 4,000 ${sw} a hurdle. ${state.runsFree} runs a day are free, and every ${state.runsPer.toLocaleString()} ${sw} opens another, up to ${state.runsMax}. Your best run each day adds up (yards, +20 a touchdown).`}
            </RulesFold>
          )}
        </>
      ) : state ? (
        <Text style={styles.note}>Join to run back kickoffs every day.</Text>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}

      {state && ready > 0 && !pinned && (
        <Pressable onPress={onPlay} style={styles.play} accessibilityRole="button">
          <Text style={styles.playText}>{runLabel}</Text>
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
        <Text style={styles.note}>No runs yet.</Text>
      ) : (
        <AroundYou rows={board.rows} me={board.me} isMe={(r) => r.isMe} keyOf={(r) => r.userId} render={(r) => <BoardRow r={r} styles={styles} />} />
      )}
    </Card>
  );
}

function KitItem({ value, label, styles }: { value: string; label: string; styles: Styles }) {
  return (
    <View style={styles.kitItem}>
      <Text style={styles.kitValue}>{value}</Text>
      <Text style={styles.kitLabel}>{label}</Text>
    </View>
  );
}

function BoardRow({ r, styles }: { r: BkBoardRow; styles: Styles }) {
  return (
    <View style={[styles.row, r.isMe && styles.rowMe]}>
      <Text style={styles.pos}>{r.tied ? `T${r.pos}` : r.pos}</Text>
      <Avatar initials={r.initials} tint={TINT_A} size={28} fontSize={10} frameId={r.frameId} backgroundId={r.backgroundId} iconId={r.iconId} />
      <Text style={styles.name} numberOfLines={1}>
        {r.isMe ? 'You' : r.name}
      </Text>
      <Text style={styles.sub}>
        {r.tds > 0 ? `${r.tds} TD · ` : ''}best {r.bestYards} yd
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
    runs: { flexDirection: 'row', gap: 6 },
    run: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.06), borderWidth: 1.5, borderColor: 'transparent' },
    runTd: { backgroundColor: withAlpha(colors.green, 0.28) },
    runBest: { borderColor: colors.accent },
    runN: { fontSize: 10.5, color: withAlpha(colors.text, 0.55) },
    runYds: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    runEnd: { fontSize: 10.5, color: withAlpha(colors.text, 0.65) },
    kit: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: withAlpha(colors.green, 0.1) },
    kitTitle: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    kitRow: { flexDirection: 'row', gap: 6 },
    kitItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.05) },
    kitValue: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    kitLabel: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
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
