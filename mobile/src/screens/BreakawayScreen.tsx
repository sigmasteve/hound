import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { BREAKAWAY_HOW_TO, BREAKAWAY_HOW_TO_V2 } from '../breakaway/howTo';
import { GolferPicker } from '../components/GolferPicker';
import { useGolfer, type GolferPref } from '../three/golferPref';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_3D } from '../health/nativeBuild';
import { useStepsWord } from '../challenges/stepsWord';
import { playSound } from '../celebrate/feedback';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { ordinal } from '../challenges/lanesApi';
import { ME } from '../components/football/FootballArt';
import { bkResultLine, LENGTH, TD_BONUS, type BkInput, type BkResult } from '../challenges/breakawayRun';
import { bkRun, getBkState, type BkRunResult, type BkState } from '../challenges/breakawayApi';
import { useBkRun, type BkView } from '../breakaway/useBkRun';
import { BkField2D, BottleIcon } from '../breakaway/BkField2D';
import type { Breakaway3DProps } from '../breakaway/Breakaway3D';
import type { BkLook } from '../breakaway/bkWorld';

// Breakaway (0334), the Global of its own: field the kick and run it back
// through 12 tacklers, behind two blockers, picking up water bottles for
// juice. ◀ Juke / Juke ▶ (or swipe), Spin beats anyone in the next 2 yards,
// Hurdle (or swipe up) clears a tackler diving low (the ones with a ring),
// and stiff-arms go off on their own. The phone plays the run live
// (useBkRun) and the server plays the moves again (breakaway_run); its
// answer is the one that counts. The field never scrolls away and the
// moves are pinned under it (Steve's rule).
//
// 3D on a 1.3.0 build (HAS_3D) by default, with a 3D switch kept on the
// phone; 2D (BkField2D) on older builds.

const VIEW_KEY = 'hound.breakaway.3d';

let Field3D: React.ComponentType<Breakaway3DProps> | null = null;
function field3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Field3D) Field3D = require('../breakaway/Breakaway3D').Breakaway3D as React.ComponentType<Breakaway3DProps>;
  } catch {
    return null;
  }
  return Field3D;
}

export function BreakawayScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [s, setS] = useState<BkState | null>(null);
  // The leaderboard over the game (GameBoardSheet).
  const [boardOpen, setBoardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [in3D, setIn3D] = useState(HAS_3D);
  // Who runs it back in 3D (0366's pick, Breakaway from 0465).
  const [golfer] = useGolfer();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<BkRunResult | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      setS(await getBkState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Breakaway.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
    if (HAS_3D)
      AsyncStorage.getItem(VIEW_KEY)
        .then((v) => v === '0' && setIn3D(false))
        .catch(() => {});
  }, [load]);
  const flip3D = () => {
    const next = !in3D;
    setIn3D(next);
    AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
  };

  if (error) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <Text style={styles.error}>{error}</Text>
      </SafeAreaView>
    );
  }
  if (!s) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
      </SafeAreaView>
    );
  }

  const Three = in3D ? field3D() : null;
  const can3D = !!field3D();
  const hl = houndLookOf(kennel);
  const look = { coat: hl.coat, jersey: ME, hound: hl };

  const onSent = (r: BkRunResult) => {
    setResult(r);
    if (r.end === 'td') playSound('party');
    else if (r.end === 'tackled') playSound('womp');
  };

  const send = async (inputs: BkInput[]) => {
    setSending(true);
    setSendError(null);
    try {
      // Long enough to see the tackle, or the touchdown, before the result.
      const [r] = await Promise.all([bkRun(challengeId, inputs), new Promise((ok) => setTimeout(ok, 2000))]);
      onSent(r as BkRunResult);
    } catch (e) {
      setSendError(e instanceof Error ? e.message : 'Could not save the run.');
    } finally {
      setSending(false);
    }
  };

  const next = () => {
    if (!result) return;
    setS(result.state);
    setResult(null);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} toggle={can3D ? { on: in3D, flip: flip3D } : undefined} />
      {s.field && s.runNo != null && !result ? (
        <Run
          key={`${s.day}:${s.runNo}`}
          s={s}
          styles={styles}
          colors={colors}
          Three={Three}
          look={look}
          golfer={golfer}
          sw={sw}
          onDone={(ins) => send(ins)}
          onBoard={() => setBoardOpen(true)}
          sending={sending}
          sendError={sendError}
          retry={() => {
            setSendError(null);
          }}
        />
      ) : result ? (
        <After s={s} r={result} styles={styles} sw={sw} onNext={next} onBack={onBack} onBoard={() => setBoardOpen(true)} />
      ) : (
        <Waiting s={s} styles={styles} sw={sw} onBack={onBack} onBoard={() => setBoardOpen(true)} />
      )}
      <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="breakaway" challengeId={challengeId} title="Breakaway" refreshKey={s.total} />
    </SafeAreaView>
  );
}

// ── A run ────────────────────────────────────────────────────────────

function Run({
  s,
  styles,
  colors,
  Three,
  look,
  golfer,
  sw,
  onDone,
  sending,
  sendError,
  onBoard,
}: {
  s: BkState;
  styles: Styles;
  colors: Palette;
  Three: React.ComponentType<Breakaway3DProps> | null;
  look: BkLook;
  golfer: GolferPref;
  sw: string;
  onDone: (inputs: BkInput[], local: BkResult) => void;
  sending: boolean;
  sendError: string | null;
  retry: () => void;
  onBoard: () => void;
}) {
  const field = s.field!;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [sent, setSent] = useState<BkInput[] | null>(null);
  const v2 = s.v === 2;
  const { phase, go, act, view } = useBkRun(
    field,
    s.kit,
    `${s.day}:${s.runNo}`,
    (ins, local) => {
      setSent(ins);
      onDone(ins, local);
    },
    false,
    s.v,
  );
  const v: BkView = view();
  // How to play (0336's card): over the field before a run until it's closed.
  const guide = v2 ? BREAKAWAY_HOW_TO_V2 : BREAKAWAY_HOW_TO;
  const howTo = useHowToPlay(guide);
  const actRef = React.useRef(act);
  actRef.current = act;
  const v2Ref = React.useRef(v2);
  v2Ref.current = v2;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10,
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > Math.abs(g.dy)) {
            if (g.dx > 24) actRef.current('R');
            else if (g.dx < -24) actRef.current('L');
          } else if (g.dy < -28) actRef.current('H');
          // Rules v2: swipe down to pitch it back to your trailer.
          else if (g.dy > 28 && v2Ref.current) actRef.current('P');
        },
      }),
    [],
  );
  const playing = phase === 'run';
  const yards = Math.min(LENGTH, Math.floor(v.pos));
  const juiceShare = Math.min(1, v.juiceLeft / Math.max(1, LENGTH - Math.min(v.pos, LENGTH)));
  const spinsLeft = v.end ? v.s.spinsLeft : v.pending.spinsLeft;
  const hurdlesLeft = v.end ? v.s.hurdlesLeft : v.pending.hurdlesLeft;
  const pitchesLeft = v.end ? v.s.pitchesLeft : v.pending.pitchesLeft;
  const needed = Math.max(0, LENGTH - v.pos);
  const enough = v.juiceLeft >= needed;

  return (
    <>
      <View style={styles.strip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stripBold}>
            Run {s.runNo} of {s.runsTotal} today
          </Text>
          <Text style={styles.small} numberOfLines={1}>
            {s.todayBest != null ? `Best today ${s.todayBest}` : 'A day counts its best run'} · {yards} yds, TD at {LENGTH}
          </Text>
        </View>
        <BoardButton onPress={onBoard}>
          <Text style={styles.stripBold}>{s.total.toLocaleString()}</Text>
          <Text style={styles.small}>{s.rank ? `${ordinal(s.rank)} of ${s.players}` : 'points'}</Text>
        </BoardButton>
      </View>
      <View style={styles.juiceRow}>
        <Text style={styles.juiceLabel}>Juice</Text>
        <View style={styles.juiceBar} accessibilityRole="progressbar" accessibilityLabel={`Juice: ${Math.round(v.juiceLeft)} yards left, ${Math.round(needed)} to the end zone`}>
          <View style={[styles.juiceFill, { width: `${Math.round(juiceShare * 100)}%`, backgroundColor: enough ? '#3fae52' : juiceShare < 0.5 ? colors.amber : '#3fa9f5' }]} />
        </View>
        <Text style={styles.juiceNum}>
          {Math.round(v.juiceLeft)} left · {Math.round(needed)} to go
        </Text>
      </View>

      <View style={styles.field} onLayout={(e) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
        {size.w > 0 && (Three ? <Three w={size.w} h={size.h} look={look} golfer={golfer} view={view} /> : <BkField2D w={size.w} h={size.h} v={v} />)}
        <View style={StyleSheet.absoluteFill} {...(playing ? pan.panHandlers : {})} />
        {v.word && !v.end && (
          <View pointerEvents="none" style={styles.word}>
            <Text style={styles.wordText}>{v.word.text}</Text>
          </View>
        )}
        {phase === 'ready' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', left: 10, top: 10 }} />}
        {phase === 'ready' && !howTo.open && Three && (
          <View style={{ position: 'absolute', right: 10, top: 10 }}>
            <GolferPicker game="breakaway" />
          </View>
        )}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={guide} onClose={howTo.close} />}
        {phase === 'ready' && !howTo.open && (
          <View pointerEvents="none" style={styles.hint}>
            <Text style={styles.hintText}>
              Run through the blue bottles for +{s.kit.bottleYards} juice. Every tackler you beat is +{s.kit.beatYards}. Stay behind a gold blocker and he takes the first one. Hurdle the ones with a ring: they dive low.
              {v2 ? ` Boxed in? Swipe down to pitch it back to your trailer (−${s.kit.pitchYards ?? 0} juice).` : ''}
            </Text>
          </View>
        )}
        {v.end && (
          <View pointerEvents="none" style={[styles.banner, v.end.end === 'td' ? { backgroundColor: '#ffd24a', top: '52%' } : { backgroundColor: 'rgba(15,17,28,0.86)' }]}>
            <Text style={[styles.bannerText, v.end.end === 'td' && { color: '#161826' }]}>{bkResultLine(v.end)}</Text>
            <Text style={[styles.bannerSub, v.end.end === 'td' && { color: '#161826' }]}>
              {v.end.end === 'td' ? `${LENGTH} yards + ${TD_BONUS} = ${v.end.score}` : `${v.end.score} points`}
              {v.end.bottles ? ` · ${v.end.bottles} ${v.end.bottles === 1 ? 'bottle' : 'bottles'}` : ''}
              {v.end.broken.length ? ` · ${v.end.broken.length} beaten` : ''}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.pin}>
        {phase === 'ready' ? (
          <>
            <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={`Go: start run ${s.runNo}`} style={({ pressed }) => [styles.go, pressed && { opacity: 0.85 }]}>
              <Text style={styles.goText}>Go! Run {s.runNo}</Text>
            </Pressable>
            <Kit s={s} styles={styles} sw={sw} />
          </>
        ) : v.end ? (
          <View style={styles.resultBox}>
            {sending ? (
              <ActivityIndicator color={colors.accent} />
            ) : sendError ? (
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Text style={styles.small}>{sendError}</Text>
                {sent && (
                  <Pressable onPress={() => onDone(sent, v.end!)} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Try again</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <Text style={styles.resultText}>{bkResultLine(v.end)}</Text>
            )}
          </View>
        ) : (
          <View style={styles.row}>
            <Btn label={v2 ? '◀' : '◀ Juke'} onPress={() => act('L')} enabled={playing} styles={styles} a11y="Juke left" />
            <Btn label={`Spin ${spinsLeft}`} onPress={() => act('S')} enabled={playing && spinsLeft > 0} styles={styles} a11y={`Spin, ${spinsLeft} left`} accent />
            <Btn label={`Hurdle ${hurdlesLeft}`} onPress={() => act('H')} enabled={playing && hurdlesLeft > 0} styles={styles} a11y={`Hurdle, ${hurdlesLeft} left`} blue />
            {v2 && (
              <Btn
                label={`Pitch ${pitchesLeft}`}
                onPress={() => act('P')}
                enabled={playing && pitchesLeft > 0 && v.trailer !== 0}
                styles={styles}
                a11y={`Pitch it back to your trailer, ${pitchesLeft} left`}
                pitch
              />
            )}
            <Btn label={v2 ? '▶' : 'Juke ▶'} onPress={() => act('R')} enabled={playing} styles={styles} a11y="Juke right" />
          </View>
        )}
        {phase === 'run' && (
          <Text style={styles.under}>
            Stiff-arms: {v.s.stiffLeft} · swipe to juke, up to hurdle{v2 ? ', down to pitch' : ''}
          </Text>
        )}
      </View>
    </>
  );
}

// What this run has, and where it came from (today's Move points).
function Kit({ s, styles, sw }: { s: BkState; styles: Styles; sw: string }) {
  const k = s.kit;
  return (
    <View style={styles.kit}>
      <View style={styles.kitRow}>
        <Chip styles={styles} n={`${k.juice} yds`} label="juice" />
        <Chip styles={styles} n={k.spins} label={k.spins === 1 ? 'spin' : 'spins'} />
        <Chip styles={styles} n={k.hurdles} label={k.hurdles === 1 ? 'hurdle' : 'hurdles'} />
        <Chip styles={styles} n={k.stiffArms} label={k.stiffArms === 1 ? 'stiff-arm' : 'stiff-arms'} />
        {s.v === 2 && <Chip styles={styles} n={k.pitches ?? 0} label={k.pitches === 1 ? 'pitch' : 'pitches'} />}
      </View>
      <Text style={styles.small}>
        Juice: {s.juiceBase} + 1 a {s.juicePer.toLocaleString()} {sw} · <BottleIcon size={11} /> +{k.bottleYards} · beat one +{k.beatYards}. Spins from cardio, stiff-arms from strength.{s.v === 2 ? ` Pitches: ${s.pitchFree}, +1 at ${s.pitchPer.toLocaleString()} ${sw} (−${k.pitchYards ?? 0} juice each).` : ''}
      </Text>
    </View>
  );
}

function Chip({ styles, n, label }: { styles: Styles; n: number | string; label: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipN}>{n}</Text>
      <Text style={styles.chipL}>{label}</Text>
    </View>
  );
}

// ── After a run ──────────────────────────────────────────────────────

function After({ s, r, styles, sw, onNext, onBack, onBoard }: { s: BkState; r: BkRunResult; styles: Styles; sw: string; onNext: () => void; onBack: () => void; onBoard: () => void }) {
  const st = r.state;
  const more = st.canRun && st.runNo != null;
  const best = st.todayBest ?? r.score;
  const how: Record<string, number> = {};
  for (const b of r.broken) how[b.how] = (how[b.how] ?? 0) + 1;
  const words = [
    how.block ? `${how.block} blocked` : null,
    how.spin ? `${how.spin} spun` : null,
    how.hurdle ? `${how.hurdle} hurdled` : null,
    how.stiff ? `${how.stiff} stiff-armed` : null,
    r.bottles ? `${r.bottles} ${r.bottles === 1 ? 'bottle' : 'bottles'}` : null,
  ].filter(Boolean);
  return (
    <ScrollView contentContainerStyle={styles.after}>
      <Text style={styles.afterTitle}>{bkResultLine(r)}</Text>
      <Text style={styles.afterScore}>{r.score} points</Text>
      {words.length > 0 && <Text style={styles.note}>{words.join(' · ')}</Text>}
      <View style={styles.afterBox}>
        <Line styles={styles} l="Best today" r={String(best)} />
        <Line styles={styles} l="Your total" r={st.total.toLocaleString()} />
        {st.rank != null && <Line styles={styles} l="Place" r={`${ordinal(st.rank)} of ${st.players}`} />}
        <Line styles={styles} l="Runs today" r={`${st.runsUsed} of ${st.runsTotal}`} />
        <BoardRow styles={styles} onPress={onBoard} />
      </View>
      {more ? (
        <Pressable onPress={onNext} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Next run: {st.runNo} of {st.runsTotal}</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.note}>{waitLine(st, sw)}</Text>
          <Pressable onPress={onBack} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </>
      )}
      {s.today.length > 0 && <Text style={styles.small}>A day counts its best run; the board adds the days.</Text>}
    </ScrollView>
  );
}

function Line({ styles, l, r }: { styles: Styles; l: string; r: string }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineL}>{l}</Text>
      <Text style={styles.lineR}>{r}</Text>
    </View>
  );
}

function waitLine(s: BkState, sw: string): string {
  if (s.over) return 'Breakaway is over.';
  if (s.nextRunAt != null) return `Your next run comes at ${s.nextRunAt.toLocaleString()} ${sw}: ${Math.max(0, s.nextRunAt - s.points).toLocaleString()} to go.`;
  return `That's ${s.runsTotal} runs today. Back tomorrow.`;
}

// The whole leaderboard, from a run's result or the waiting screen.
function BoardRow({ styles, onPress }: { styles: Styles; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={styles.line} accessibilityRole="button">
      <Text style={styles.lineL}>Leaderboard</Text>
      <Text style={[styles.lineR, { color: '#8b7cf0' }]}>See it ›</Text>
    </Pressable>
  );
}

function Waiting({ s, styles, sw, onBack, onBoard }: { s: BkState; styles: Styles; sw: string; onBack: () => void; onBoard: () => void }) {
  const line = s.reason ?? (s.runsUsed >= s.runsTotal ? waitLine(s, sw) : 'Nothing to run right now.');
  return (
    <ScrollView contentContainerStyle={styles.after}>
      <Text style={styles.afterTitle}>Breakaway</Text>
      <Text style={styles.note}>{line}</Text>
      {s.today.length > 0 && (
        <View style={styles.afterBox}>
          {s.today.map((r) => (
            <Line key={r.n} styles={styles} l={`Run ${r.n}`} r={`${bkResultLine(r)} · ${r.score}`} />
          ))}
        </View>
      )}
      <View style={styles.afterBox}>
        <Line styles={styles} l="Your total" r={s.total.toLocaleString()} />
        {s.rank != null && <Line styles={styles} l="Place" r={`${ordinal(s.rank)} of ${s.players}`} />}
        <BoardRow styles={styles} onPress={onBoard} />
      </View>
      <Pressable onPress={onBack} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────

function Btn({
  label,
  onPress,
  enabled,
  styles,
  a11y,
  accent = false,
  blue = false,
  pitch = false,
}: {
  label: string;
  onPress: () => void;
  enabled: boolean;
  styles: Styles;
  a11y: string;
  accent?: boolean;
  blue?: boolean;
  pitch?: boolean;
}) {
  return (
    <Pressable
      // On press-in, so a move lands on the yard it was meant for (and
      // react-native-web needs the empty onPress to keep a quick tap's).
      onPressIn={onPress}
      onPress={() => {}}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.btn, accent ? styles.btnAccent : blue ? styles.btnBlue : pitch ? styles.btnPitch : styles.btnPlain, !enabled && styles.off, pressed && { opacity: 0.8 }]}
    >
      <Text style={[styles.btnText, (accent || blue || pitch) && { color: '#161826' }]}>{label}</Text>
    </Pressable>
  );
}

function Header({ styles, colors, onBack, toggle }: { styles: Styles; colors: Palette; onBack: () => void; toggle?: { on: boolean; flip: () => void } }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Breakaway</Text>
      {toggle && (
        <Pressable
          onPress={toggle.flip}
          style={[styles.pill, toggle.on && styles.pillOn]}
          accessibilityRole="switch"
          accessibilityState={{ checked: toggle.on }}
          accessibilityLabel="3D"
        >
          <Text style={[styles.pillText, toggle.on && { color: '#fff' }]}>3D</Text>
        </Pressable>
      )}
      <HomeButton />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 6 },
    title: { flex: 1, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    pillOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    pillText: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    error: { padding: 20, color: colors.amber },
    strip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 13.5, lineHeight: 19, color: withAlpha(colors.text, 0.8), textAlign: 'center' },
    juiceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginVertical: 7 },
    juiceLabel: { fontFamily: font.headingSemibold, fontSize: 12, color: colors.text },
    juiceBar: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.12) },
    juiceFill: { height: '100%', borderRadius: 5 },
    juiceNum: { fontSize: 12, color: withAlpha(colors.text, 0.7), minWidth: 92, textAlign: 'right' },
    field: { flex: 1, minHeight: 240, marginHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: '#2a6f37' },
    word: { position: 'absolute', alignSelf: 'center', top: '20%', backgroundColor: '#ffd24a', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
    wordText: { fontFamily: font.headingSemibold, fontSize: 18, color: '#161826', letterSpacing: 0.5 },
    hint: { position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: 'rgba(15,17,28,0.82)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
    hintText: { fontSize: 12.5, lineHeight: 17, color: '#ffffff', textAlign: 'center' },
    banner: { position: 'absolute', alignSelf: 'center', top: '24%', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10, alignItems: 'center' },
    bannerText: { fontFamily: font.headingSemibold, fontSize: 22, color: '#ffffff' },
    bannerSub: { fontSize: 12.5, color: '#e9e9ed', marginTop: 2 },
    pin: { gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
    row: { flexDirection: 'row', gap: 7 },
    btn: { flex: 1, minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    btnPlain: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider },
    btnAccent: { backgroundColor: '#ffd24a' },
    btnBlue: { backgroundColor: '#8fe3ff' },
    btnPitch: { backgroundColor: '#b3a9f3' },
    btnText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    off: { opacity: 0.45 },
    go: { minHeight: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
    goText: { fontFamily: font.headingSemibold, fontSize: 18, color: '#ffffff' },
    kit: { gap: 6 },
    kitRow: { flexDirection: 'row', gap: 6 },
    chip: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 10, backgroundColor: colors.surface },
    chipN: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    chipL: { fontSize: 11, color: withAlpha(colors.text, 0.65) },
    resultBox: { minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, padding: 8 },
    resultText: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    under: { fontSize: 12, color: withAlpha(colors.text, 0.65), textAlign: 'center' },
    ghost: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    ghostText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    after: { padding: 20, gap: 14 },
    afterTitle: { fontFamily: font.heading, fontSize: 26, color: colors.text, textAlign: 'center' },
    afterScore: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.accent, textAlign: 'center' },
    afterBox: { borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 6 },
    line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 },
    lineL: { fontSize: 14, color: withAlpha(colors.text, 0.75) },
    lineR: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    button: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15.5 },
  });
}
