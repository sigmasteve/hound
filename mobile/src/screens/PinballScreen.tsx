import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, PauseIcon, StorefrontIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { PINBALL_HOW_TO } from '../pinball/howTo';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { useStepsWord } from '../challenges/stepsWord';
import { buzz, playSound } from '../celebrate/feedback';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { ordinal } from '../challenges/lanesApi';
import {
  getPinballShop,
  getPinballState,
  LOOK_NAMES,
  pinballBallFinish,
  pinballBallStart,
  pinballBuy,
  pinballEquip,
  type PinballBallResult,
  type PinballShop,
  type PinballState,
} from '../challenges/pinballApi';
import { PinballGame } from '../pinball/game';
import { SAVE_SECONDS, PB_HZ, type PbEvent, type PbInput, type PbResult, type PbState } from '../pinball/sim';
import type { Pinball3DProps, PinballHandle } from '../pinball/Pinball3D';

// Hound Pinball (0353): the table in 3D, a ball at a time. Three balls a
// day are free (0354) and Move points add more (pinball_state). Launch holds back the
// plunger; touch the left or right half of the table to flip, both at
// once if you like (raw touches, so two thumbs work); Nudge is there when
// strength Move points gave you nudges. The ball is played here against the
// clock with the table's rules (pinball/game.ts) and its inputs go to the
// server, which keeps the score and replays it. The table never scrolls
// away and what you can do sits under it (Steve's rule).
//
// 3D only for now (HAS_3D, 1.3.0; Steve, Dec 2026: "Only 3D right now").
// Older builds see how to get it.

type Phase = 'ready' | 'starting' | 'playing' | 'saving' | 'over';

let Table3D: React.ForwardRefExoticComponent<Pinball3DProps & React.RefAttributes<PinballHandle>> | null = null;
function table3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Table3D) Table3D = require('../pinball/Pinball3D').Pinball3D;
  } catch {
    return null;
  }
  return Table3D;
}

export function PinballScreen({
  challengeId,
  onBack,
  onLogActivity,
  onSnack,
}: {
  challengeId: string;
  onBack: () => void;
  onLogActivity: () => void;
  onSnack: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [s, setS] = useState<PinballState | null>(null);
  // The leaderboard over the game (GameBoardSheet).
  const [boardOpen, setBoardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hud, setHud] = useState({ score: 0, balls: 1, saveLeft: 0, houndLeft: 0, nudgesLeft: 0, inLane: true, multiball: false });
  const [power, setPower] = useState(0);
  const [paused, setPaused] = useState(false);
  const [last, setLast] = useState<PinballBallResult | null>(null);
  const [unsent, setUnsent] = useState<{ ballId: number; inputs: PbInput[]; result: PbResult } | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const howTo = useHowToPlay(PINBALL_HOW_TO);
  const table = useRef<PinballHandle | null>(null);
  const game = useRef<PinballGame | null>(null);
  const ballId = useRef<number | null>(null);
  const flips = useRef({ left: false, right: false });
  const charge = useRef<{ at: number; timer: ReturnType<typeof setInterval> | null } | null>(null);
  const lastBumpSound = useRef(0);
  const Table = table3D();
  const hound = useMemo(() => houndLookOf(kennel), [kennel]);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      setS(await getPinballState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Hound Pinball.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // Leaving Hound mid-ball pauses it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && game.current && !game.current.state.over) {
        game.current.paused = true;
        setPaused(true);
      }
    });
    return () => sub.remove();
  }, []);

  // The HUD reads the game a few times a second.
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      const g = game.current;
      if (!g) return;
      const st = g.state;
      setHud({
        score: st.score,
        balls: st.balls.filter((b) => b.mode !== 'gone').length,
        saveLeft: st.saves > st.saveUsed && st.savedUntil > st.tick ? Math.ceil((st.savedUntil - st.tick) / PB_HZ / (s?.speed ?? 1)) : 0,
        houndLeft: st.houndUntil > st.tick ? Math.ceil((st.houndUntil - st.tick) / PB_HZ / (s?.speed ?? 1)) : 0,
        nudgesLeft: st.nudges - st.nudgesUsed,
        inLane: g.ballInLane(),
        multiball: st.multiball,
      });
    }, 150);
    return () => clearInterval(id);
  }, [phase]);

  const onEvents = useCallback((events: PbEvent[], st: PbState) => {
    table.current?.hear(events, st);
    for (const e of events) {
      if (e.k === 'flip') playSound('pinballFlip');
      else if (e.k === 'bumper') {
        const now = Date.now();
        if (now - lastBumpSound.current > 90) {
          lastBumpSound.current = now;
          playSound('pinballBumper');
        }
      } else if (e.k === 'ramp' || e.k === 'jackpot') {
        playSound('pinballRamp');
        if (e.k === 'jackpot') {
          playSound('party');
          buzz('success');
        }
      } else if (e.k === 'multiball') {
        playSound('pinballMultiball');
        buzz('success');
      } else if (e.k === 'houndUp' || e.k === 'houndSave') {
        // Your hound barks as it comes up, and when it bats one back.
        playSound('repsBark');
        if (e.k === 'houndSave') buzz('light');
      } else if (e.k === 'kickback') {
        playSound('pinballRamp');
        buzz('light');
      } else if (e.k === 'save') {
        playSound('pop');
        buzz('light');
      } else if (e.k === 'drain') {
        if (!st.balls.some((b) => b.mode !== 'gone') && st.queue.length === 0) playSound('pinballDrain');
      } else if (e.k === 'sling' || e.k === 'target') buzz('light');
    }
  }, []);

  const send = useCallback(
    async (id: number, inputs: PbInput[], result: PbResult) => {
      try {
        const r = await pinballBallFinish(id, inputs, result);
        setUnsent(null);
        setLast(r);
        setS(r.state);
        if (r.bestToday) buzz('success');
      } catch (e) {
        setUnsent({ ballId: id, inputs, result });
        setError(e instanceof Error ? e.message : 'Could not save that ball.');
      }
    },
    [],
  );

  const onOver = useCallback(
    (result: PbResult, inputs: PbInput[]) => {
      setPhase('saving');
      setHud((h) => ({ ...h, score: result.score }));
      const id = ballId.current;
      if (id == null) return;
      send(id, inputs, result).finally(() => setPhase('over'));
    },
    [send],
  );

  const start = async () => {
    if (!s) return;
    setError(null);
    setPhase('starting');
    try {
      const b = await pinballBallStart(challengeId);
      const g = new PinballGame({ seed: b.seed, saves: b.saves, nudges: b.nudges, hound: b.hound, speed: s.speed });
      g.onEvents = onEvents;
      g.onOver = onOver;
      game.current = g;
      ballId.current = b.ballId;
      table.current?.setGame(g);
      flips.current = { left: false, right: false };
      setLast(null);
      setPaused(false);
      setHud({ score: 0, balls: 1, saveLeft: b.saves ? SAVE_SECONDS : 0, houndLeft: 0, nudgesLeft: b.nudges, inLane: true, multiball: false });
      setPhase('playing');
      table.current?.say(`BALL ${b.ball}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start a ball.');
      setPhase('ready');
      load();
    }
  };

  // Two thumbs: every touch on the table, left half or right half.
  const onTouches = (e: GestureResponderEvent) => {
    const g = game.current;
    if (!g || phase !== 'playing' || paused) return;
    const half = size.w / 2;
    let left = false;
    let right = false;
    for (const t of e.nativeEvent.touches) {
      if (t.locationX < half) left = true;
      else right = true;
    }
    if (left !== flips.current.left) g.flipper('left', left);
    if (right !== flips.current.right) g.flipper('right', right);
    flips.current = { left, right };
  };

  // Launch: hold to pull the plunger back (full in a second), let go to fire.
  const launchIn = () => {
    if (!game.current || !hud.inLane) return;
    const at = Date.now();
    const timer = setInterval(() => {
      const p = Math.min(100, ((Date.now() - at) / 1000) * 100);
      setPower(p);
      table.current?.setCharge(p / 100);
    }, 40);
    charge.current = { at, timer };
  };
  const launchOut = () => {
    const c = charge.current;
    if (!c) return;
    if (c.timer) clearInterval(c.timer);
    charge.current = null;
    const p = Math.min(100, ((Date.now() - c.at) / 1000) * 100);
    setPower(0);
    table.current?.setCharge(0);
    game.current?.launch(Math.max(25, p));
  };

  const togglePause = () => {
    const g = game.current;
    if (!g) return;
    g.paused = !g.paused;
    setPaused(g.paused);
  };
  const endBall = () => {
    setPaused(false);
    game.current?.end();
  };

  if (!HAS_3D || !Table) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <View style={styles.update}>
          <Text style={styles.updateTitle}>Hound Pinball is in 3D</Text>
          <Text style={styles.updateText}>A full pinball table with your hound guarding the drain, H-O-U-N-D multiball and the Fetch ramp. Update Hound to 1.3.0 to play.</Text>
          <Pressable onPress={() => openStoreForUpdate()} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Update Hound</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!s) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />}
      </SafeAreaView>
    );
  }

  const playing = phase === 'playing';
  const ballNo = s.ballsUsed + (playing || phase === 'saving' ? 0 : 1);
  const waitLine = !s.joined
    ? 'Join Hound Pinball to play.'
    : s.reason
      ? s.reason
      : s.ballsLeft > 0
        ? null
        : s.nextBallAt != null
          ? `Ball ${s.ballsUsed + 1} comes at ${s.nextBallAt.toLocaleString()} ${sw}: ${Math.max(0, s.nextBallAt - s.points).toLocaleString()} to go.`
          : `That’s all ${s.ballsOpen} balls today. Back tomorrow.`;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} onShop={playing ? undefined : () => setShopOpen(true)} />
      <View style={styles.strip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stripBold} numberOfLines={1}>
            {playing || phase === 'saving' ? `Ball ${s.ballsUsed} · ${hud.score.toLocaleString()}` : `Today ${s.todayScore.toLocaleString()}`}
          </Text>
          <Text style={styles.small} numberOfLines={1}>
            {s.dayScore === 'total' ? 'Every ball adds up' : 'Your best ball counts'} · {LOOK_NAMES[s.look]}
          </Text>
        </View>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>{s.rank ? `${ordinal(s.rank)} of ${s.players}` : `${s.players} playing`}</Text>
          <Text style={styles.small}>
            {s.ballsLeft} of {s.ballsOpen} {s.ballsOpen === 1 ? 'ball' : 'balls'} left
          </Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="pinball" challengeId={challengeId} title="Hound Pinball" refreshKey={s.todayScore} />
      </View>

      <View style={styles.table} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.w > 0 && <Table ref={table} w={size.w} h={size.h} look={s.look} hound={hound} />}
        {playing && (
          <View style={StyleSheet.absoluteFill} onTouchStart={onTouches} onTouchMove={onTouches} onTouchEnd={onTouches} onTouchCancel={onTouches} />
        )}
        {playing && (
          <View style={styles.topRow} pointerEvents="box-none">
            <Pressable onPress={togglePause} style={styles.round} accessibilityRole="button" accessibilityLabel={paused ? 'Resume' : 'Pause'}>
              <PauseIcon size={18} color="#fff" weight="fill" />
            </Pressable>
            {hud.houndLeft > 0 && (
              <View style={[styles.pill, { backgroundColor: 'rgba(58,45,10,0.88)' }]}>
                <Text style={[styles.pillText, { color: '#ffd24a' }]}>Your hound is up · 0:{String(hud.houndLeft).padStart(2, '0')}</Text>
              </View>
            )}
            {hud.saveLeft > 0 && (
              <View style={styles.pill}>
                <Text style={styles.pillText}>Ball save · your hound’s on guard · 0:{String(hud.saveLeft).padStart(2, '0')}</Text>
              </View>
            )}
          </View>
        )}
        {playing && hud.nudgesLeft > 0 && (
          <View style={styles.nudgeRow} pointerEvents="box-none">
            <Pressable onPress={() => game.current?.nudge(-1)} style={styles.nudge} accessibilityRole="button" accessibilityLabel="Nudge left">
              <Text style={styles.nudgeText}>◀ Nudge</Text>
            </Pressable>
            <Text style={styles.nudgeCount}>×{hud.nudgesLeft}</Text>
            <Pressable onPress={() => game.current?.nudge(1)} style={styles.nudge} accessibilityRole="button" accessibilityLabel="Nudge right">
              <Text style={styles.nudgeText}>Nudge ▶</Text>
            </Pressable>
          </View>
        )}
        {playing && hud.inLane && (
          <View style={styles.launchWrap} pointerEvents="box-none">
            <View style={styles.powerTrack}>
              <View style={[styles.powerFill, { height: `${power}%` }]} />
            </View>
            <Pressable onPressIn={launchIn} onPressOut={launchOut} style={styles.launch} accessibilityRole="button" accessibilityLabel="Hold to pull the plunger, let go to launch">
              <Text style={styles.launchText}>{power > 0 ? `${Math.round(power)}%` : 'Hold to launch'}</Text>
            </Pressable>
          </View>
        )}
        {playing && paused && (
          <View style={styles.pause}>
            <Text style={styles.pauseTitle}>Paused</Text>
            <Pressable onPress={togglePause} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Resume</Text>
            </Pressable>
            <Pressable onPress={endBall} style={styles.ghost} accessibilityRole="button">
              <Text style={styles.ghostText}>End this ball</Text>
            </Pressable>
          </View>
        )}
        {phase === 'ready' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={PINBALL_HOW_TO} onClose={howTo.close} />}
        {phase === 'saving' && <ActivityIndicator style={styles.spinner} color="#fff" />}
      </View>

      {!playing && (
        <View style={styles.bottom}>
          {error ? <Text style={styles.errorSmall}>{error}</Text> : null}
          {phase === 'over' && last ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.result}>
                {last.score.toLocaleString()}
                {last.bestToday ? ' · your best today' : ''}
              </Text>
              <Text style={styles.note}>
                {last.jackpots > 0 ? `${last.jackpots} ${last.jackpots === 1 ? 'Jackpot' : 'Jackpots'} · ` : ''}
                {last.coins > 0 ? `${last.coins} Paw Coins · ` : ''}
                {s.rank ? `${ordinal(s.rank)} of ${s.players} today` : `${s.players} playing`}
              </Text>
            </View>
          ) : (
            <BallsRow s={s} sw={sw} styles={styles} colors={colors} />
          )}
          {unsent ? (
            <Pressable onPress={() => send(unsent.ballId, unsent.inputs, unsent.result)} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Try saving that ball again</Text>
            </Pressable>
          ) : waitLine ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.note}>{waitLine}</Text>
              {s.joined && !s.reason && s.nextBallAt != null && (
                <View style={styles.row}>
                  <Pressable onPress={onSnack} style={[styles.ghost, { flex: 1 }]} accessibilityRole="button">
                    <Text style={styles.ghostText}>Movement snack</Text>
                  </Pressable>
                  <Pressable onPress={onLogActivity} style={[styles.ghost, { flex: 1 }]} accessibilityRole="button">
                    <Text style={styles.ghostText}>Log an activity</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : (
            <Pressable onPress={start} disabled={phase === 'starting' || phase === 'saving'} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>{phase === 'starting' ? 'Getting a ball…' : `Launch ball ${ballNo}`}</Text>
            </Pressable>
          )}
        </View>
      )}

      <ShopSheet open={shopOpen} onClose={() => setShopOpen(false)} onChanged={() => load()} styles={styles} colors={colors} />
    </SafeAreaView>
  );
}

function BallsRow({ s, sw, styles, colors }: { s: PinballState; sw: string; styles: Styles; colors: Palette }) {
  const slots = Array.from({ length: s.maxBalls }, (_, i) => i);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.balls}>
        {slots.map((i) => {
          const free = i < s.freeBalls;
          const at = free ? 0 : (i - s.freeBalls + 1) * s.perBall;
          const used = i < s.ballsUsed;
          const open = i < s.ballsOpen;
          return (
            <View key={i} style={styles.ballCol}>
              <View style={[styles.ballDot, open ? (used ? styles.ballUsed : styles.ballOpen) : styles.ballLocked]} />
              <Text style={[styles.ballText, !open && i === s.ballsOpen && { color: colors.amber }]} numberOfLines={1}>
                {free ? (used ? 'Free · used' : 'Free') : open ? at.toLocaleString() : i === s.ballsOpen ? `${Math.max(0, at - s.points).toLocaleString()} more` : at.toLocaleString()}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.small}>
        {s.freeBalls} free {s.freeBalls === 1 ? 'ball' : 'balls'} a day, then 1 per {s.perBall.toLocaleString()} {sw}
        {s.perks.save ? ' · Ball save on' : s.perks.saveNeed > 0 ? ` · Ball save at ${s.perks.saveNeed.toLocaleString()} cardio` : ''}
        {s.perks.nudges > 0 ? ` · ${s.perks.nudges} nudges` : s.perks.nudgeNeed > 0 ? ` · nudges at ${s.perks.nudgeNeed.toLocaleString()} strength` : ''}
      </Text>
    </View>
  );
}

function ShopSheet({ open, onClose, onChanged, styles, colors }: { open: boolean; onClose: () => void; onChanged: () => void; styles: Styles; colors: Palette }) {
  const [shop, setShop] = useState<PinballShop | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    getPinballShop()
      .then(setShop)
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load the tables.'));
  }, [open]);
  const act = async (id: string, buy: boolean) => {
    setBusy(id);
    setErr(null);
    try {
      setShop(buy ? await pinballBuy(id as never) : await pinballEquip(id as never));
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That didn’t work.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>Pinball tables</Text>
          {shop && <Text style={styles.small}>🦴 {shop.bones.toLocaleString()}</Text>}
        </View>
        <Text style={styles.small}>Your look, in every pinball game. Same table underneath, so the boards stay fair.</Text>
        {err ? <Text style={styles.errorSmall}>{err}</Text> : null}
        {!shop ? (
          <ActivityIndicator color={colors.accent} style={{ marginVertical: 20 }} />
        ) : (
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 8 }}>
            {shop.looks.map((l) => (
              <View key={l.id} style={[styles.lookRow, l.on && { borderColor: colors.accent }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stripBold}>{l.name}</Text>
                  <Text style={styles.small}>
                    {l.holiday ? (l.available ? 'Free while the holiday theme is on' : 'Comes out with a holiday theme') : l.price === 0 ? 'Free' : l.owned ? 'Yours' : `${l.price.toLocaleString()} Bones`}
                  </Text>
                </View>
                {l.on ? (
                  <Text style={[styles.small, { color: colors.accent }]}>On</Text>
                ) : l.owned && l.available ? (
                  <Pressable onPress={() => act(l.id, false)} disabled={!!busy} style={styles.smallBtn} accessibilityRole="button">
                    <Text style={styles.smallBtnText}>{busy === l.id ? '…' : 'Use'}</Text>
                  </Pressable>
                ) : !l.holiday ? (
                  <Pressable onPress={() => act(l.id, true)} disabled={!!busy} style={styles.smallBtn} accessibilityRole="button">
                    <Text style={styles.smallBtnText}>{busy === l.id ? '…' : `Get · ${l.price}`}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </ScrollView>
        )}
        <Pressable onPress={onClose} style={styles.ghost} accessibilityRole="button">
          <Text style={styles.ghostText}>Done</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Header({ styles, colors, onBack, onShop }: { styles: Styles; colors: Palette; onBack: () => void; onShop?: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Hound Pinball</Text>
      {onShop ? (
        <Pressable onPress={onShop} hitSlop={8} style={{ marginRight: 10 }} accessibilityRole="button" accessibilityLabel="Pinball tables">
          <StorefrontIcon size={22} color={colors.accent} />
        </Pressable>
      ) : null}
      <HomeButton />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 6 },
    title: { flex: 1, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    error: { padding: 20, color: colors.amber },
    errorSmall: { color: colors.amber, fontSize: 13, textAlign: 'center' },
    strip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
    table: { flex: 1, marginHorizontal: 12, marginTop: 8, borderRadius: 16, overflow: 'hidden', backgroundColor: '#1b1d3a' },
    topRow: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
    round: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,20,32,0.6)' },
    pill: { flexShrink: 1, backgroundColor: 'rgba(31,58,43,0.85)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    pillText: { color: '#8fe0ad', fontSize: 12.5, fontFamily: font.headingSemibold },
    nudgeRow: { position: 'absolute', top: 56, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    nudge: { paddingHorizontal: 12, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: 'rgba(42,29,16,0.85)' },
    nudgeText: { color: '#ffb36b', fontSize: 13, fontFamily: font.headingSemibold },
    nudgeCount: { color: '#ffb36b', fontSize: 13, fontFamily: font.headingSemibold },
    launchWrap: { position: 'absolute', right: 10, bottom: 12, alignItems: 'center', gap: 6 },
    powerTrack: { width: 14, height: 90, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end', overflow: 'hidden' },
    powerFill: { width: 14, borderRadius: 7, backgroundColor: '#f08a24' },
    launch: { paddingHorizontal: 14, height: 48, minWidth: 120, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f08a24' },
    launchText: { color: '#1a1208', fontFamily: font.heading, fontSize: 15 },
    pause: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,10,18,0.72)', alignItems: 'stretch', justifyContent: 'center', padding: 28, gap: 12 },
    pauseTitle: { color: '#fff', fontFamily: font.heading, fontSize: 22, textAlign: 'center' },
    spinner: { position: 'absolute', top: '45%', alignSelf: 'center' },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    result: { fontFamily: font.heading, fontSize: 22, color: colors.text, textAlign: 'center' },
    balls: { flexDirection: 'row', justifyContent: 'space-between' },
    ballCol: { alignItems: 'center', gap: 4, width: 60 },
    ballDot: { width: 24, height: 24, borderRadius: 12 },
    ballOpen: { backgroundColor: '#c9cfdb', borderWidth: 2, borderColor: '#eef1f6' },
    ballUsed: { backgroundColor: withAlpha(colors.text, 0.25) },
    ballLocked: { borderWidth: 2, borderStyle: 'dashed', borderColor: withAlpha(colors.text, 0.3) },
    ballText: { fontSize: 11, color: withAlpha(colors.text, 0.7) },
    button: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
    buttonText: { color: '#fff', fontFamily: font.heading, fontSize: 16 },
    ghost: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.25), borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
    ghostText: { color: colors.text, fontFamily: font.headingSemibold, fontSize: 14 },
    update: { padding: 24, gap: 12 },
    updateTitle: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    updateText: { fontSize: 14.5, lineHeight: 21, color: withAlpha(colors.text, 0.8) },
    scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 10, paddingBottom: 34 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheetTitle: { fontFamily: font.heading, fontSize: 18, color: colors.text },
    lookRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: colors.surface },
    smallBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    smallBtnText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
  });
}
