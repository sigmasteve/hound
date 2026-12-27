import { HomeButton } from '../components/HomeButton';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, G, Polyline } from 'react-native-svg';
import { ArrowLeftIcon, StarIcon } from 'phosphor-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HAS_3D } from '../health/nativeBuild';
import { useGolfer } from '../three/golferPref';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { countSponsor, flushSponsorCounts, openSponsor, PLACEMENTS, type LiveSponsor, type SponsorPlacement } from '../sponsors/sponsorApi';
import { PPK_HOW_TO } from '../football3d/howTo';
import {
  BOX,
  GOOD_MS,
  LATE_S,
  PASS_LATE_S,
  RING_LEAD_S,
  SPINS,
  TIMING_WORD,
  beatS,
  guess,
  isFlick,
  passBeatS,
  pickReceiver,
  readKick,
  readPass,
  readPunt,
  timingOf,
  type SwipePt,
} from '../football3d/rules';
import type { PpkOut, PpkShot, PpkSponsor, PpkView } from '../football3d/ppkWorld';
import type { Ppk3DProps } from '../football3d/Ppk3D';
import type { Breakaway3DProps } from '../breakaway/Breakaway3D';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { useStepsWord } from '../challenges/stepsWord';
import { buzz } from '../celebrate/feedback';
import { perspective, sizeAt } from '../components/perspective';
import { FieldArt, Football, Hound, ME, Official, THEM, at, flight, type FieldView } from '../components/football/FootballArt';
import { SpinSlider, spinWord } from '../components/football/SpinSlider';
import { APPROACH_S, POST_AFTER_S, kickBallAt, kickFrame, kickPath, type KickOutcome } from '../components/football/kickPlay';
import { AFTER_CATCH_S, passFrame, routeLine, type PassOutcome } from '../components/football/passPlay';
import { BreakawayRun } from '../components/football/BreakawayRun';
import {
  EVENT_NAMES,
  KICK_DISTANCES,
  PASS_DEPTHS,
  footballRun,
  footballSponsorVisit,
  footballTry,
  getFootballSponsor,
  getFootballState,
  ordinal,
  runsLeft,
  triesLeft,
  tryLine,
  type FootballEvent,
  type FootballSponsor,
  type FootballState,
  type KickEvent,
} from '../challenges/footballApi';

// Punt, Pass & Kick with Breakaway built in (0298). One tab per event this
// game uses. Punt, Pass and Kick: pick the pass depth or the kick's
// distance, then stop the meter twice, power then aim; the server decides
// the try and the replay follows the ball. Breakaway: the run
// (BreakawayRun), played live and replayed by the server.
//
// The field never scrolls away and the meter and button stay pinned at the
// bottom (Steve's rule); only today's tries under the field scroll.

// 'swipe': snapped in Swipe mode, waiting for the flick on the ring's beat.
type Phase = 'ready' | 'power' | 'aim' | 'swipe' | 'waiting' | 'result';

// In 3D (0482, Steve, Dec 2026: "more interaction and maybe 3D ... I like
// the swiping of the dunk contest and the 3pt shootout"; PK1-PK7): on a
// 1.3.0 build (HAS_3D) by default, a 3D switch kept on the phone, 2D before.
// Kick with: Swipe (the default, 3D only) or Meter, kept on the phone. A
// swipe is read into the meter's two numbers (football3d/rules.ts), so the
// server scores both alike.
const VIEW_KEY = 'hound.ppk.3d';
const WITH_KEY = 'hound.ppk.with';

let Field3D: React.ComponentType<Ppk3DProps> | null = null;
function field3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Field3D) Field3D = require('../football3d/Ppk3D').Ppk3D as React.ComponentType<Ppk3DProps>;
  } catch {
    return null;
  }
  return Field3D;
}

// The Run tab in 3D: Breakaway's stadium (Breakaway3D), the same lazy load.
let Run3D: React.ComponentType<Breakaway3DProps> | null = null;
function run3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Run3D) Run3D = require('../breakaway/Breakaway3D').Breakaway3D as React.ComponentType<Breakaway3DProps>;
  } catch {
    return null;
  }
  return Run3D;
}

// The game's sponsor (the 'football' surface) as the shared sponsor code
// counts and opens it.
function asLive(sp: FootballSponsor): LiveSponsor {
  return {
    id: sp.campaign,
    name: sp.name,
    logo: null,
    color: sp.color,
    link: sp.link,
    label: sp.label,
    message: sp.message,
    sign: sp.sign,
    placements: sp.placements.filter((p): p is SponsorPlacement => (PLACEMENTS as string[]).includes(p)),
    endsAt: '',
    continuesLeft: 0,
    lookTreats: 0,
    lookDone: false,
    target: null,
    prizeNote: null,
  };
}
// What's on show while you play, counted as seen each second.
const SEEN_3D: SponsorPlacement[] = ['chip', 'posts', 'endzone', 'screen', 'stand'];

const SWEEP_MS = 1000;
const AIM_MS = 1300;
const FLIGHT_MS = 1000;
// A punt's bounces and roll after it lands (0300).
const BOUNCE_MS = 1100;

const meterAt = (ms: number) => {
  const p = (ms / SWEEP_MS) % 2;
  return (p <= 1 ? p : 2 - p) * 100;
};
const aimAt = (ms: number) => Math.round(Math.sin((ms / AIM_MS) * Math.PI * 2) * 100);

// The green on each meter, as 0298 scores it (power 0-100; aim ±100).
function powerGreen(e: KickEvent, choice: number, strength: number): [number, number] {
  if (e === 'punt') return [56, 76];
  if (e === 'pass') {
    const i = PASS_DEPTHS.indexOf(choice as (typeof PASS_DEPTHS)[number]);
    const pt = [45, 62, 80][Math.max(0, i)];
    const tol = [12, 9, 7][Math.max(0, i)] * strength;
    return [pt - tol, pt + tol];
  }
  const i = KICK_DISTANCES.indexOf(choice as (typeof KICK_DISTANCES)[number]);
  return [Math.min(100, [45, 60, 75][Math.max(0, i)] / strength), 100];
}
function aimGreen(e: KickEvent, choice: number): number {
  if (e === 'punt') return 80;
  if (e === 'pass') return 35;
  return [45, 32, 22][Math.max(0, KICK_DISTANCES.indexOf(choice as (typeof KICK_DISTANCES)[number]))];
}
const VERB: Record<KickEvent, string> = { punt: 'Punt', pass: 'Throw', kick: 'Kick' };

// A tab's tries: the event's own, and the shared extras apart, so three
// tabs don't each count the same extras ("3 + 4 extra").
function ownLeftLine(s: FootballState, e: KickEvent): string {
  const own = Math.max(0, s.tries.perEvent - Math.min(s.tries.used[e], s.tries.perEvent));
  const extra = Math.max(0, s.tries.extraTotal - s.tries.extraUsed);
  return extra > 0 ? `${own} + ${extra} extra` : `${own} left`;
}

// Where each event is seen from (field yards, near to far) and where the
// ball starts. A field goal is held its distance from the posts (yard 120).
function viewFor(e: KickEvent, choice: number): { from: number; to: number; spot: number } {
  if (e === 'punt') return { from: 27, to: 120, spot: 35 };
  if (e === 'pass') return { from: 22, to: 80, spot: 30 };
  const spot = 120 - choice;
  return { from: spot - 8, to: 120, spot };
}

// The field's view, the same object until the size or the event changes, so
// FieldArt (memo: the stand, the crowd, the lines) isn't redrawn every frame.
function useFieldView(vw: { from: number; to: number } | null, size: { w: number; h: number }): FieldView | null {
  const from = vw?.from;
  const to = vw?.to;
  return useMemo(
    () => (from != null && to != null && size.w > 0 ? { v: perspective(size.w, size.h, { stand: size.h * 0.16, a: 0.3, b: 0.62 }), from, to } : null),
    [from, to, size.w, size.h],
  );
}

export function FootballScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [s, setS] = useState<FootballState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<FootballEvent>('punt');
  const [choice, setChoice] = useState<Record<KickEvent, number>>({ punt: 0, pass: 25, kick: 40 });
  const [phase, setPhase] = useState<Phase>('ready');
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [power, setPower] = useState(0);
  // The pass play's snap: receivers run their routes from here.
  const [snapAt, setSnapAt] = useState(0);
  // A punt's spin (0300): -100 backspin to 100 topspin, 0 by default.
  const [spin, setSpin] = useState(0);
  const [last, setLast] = useState<{ event: KickEvent; choice: number; accuracy: number; score: number; result: Record<string, any>; at: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const busy = useRef(false);
  // 3D and how you kick (0482), each kept on the phone.
  const [in3D, setIn3D] = useState(HAS_3D);
  const [withMode, setWithMode] = useState<'swipe' | 'meter'>('swipe');
  const F3D = in3D ? field3D() : null;
  const swipe = !!F3D && withMode === 'swipe';
  const [golfer] = useGolfer();
  // The Run tab's runner, when it's your hound: its Kennel look.
  const [kennel, setKennel] = useState<Kennel | null>(null);
  useEffect(() => {
    if (!HAS_3D) return;
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);
  const [boardOpen, setBoardOpen] = useState(false);
  const howTo = useHowToPlay(PPK_HOW_TO);
  // The sponsor (0482) and a word when a visit gives a try.
  const [fsp, setFsp] = useState<FootballSponsor | null>(null);
  const [gift, setGift] = useState<string | null>(null);
  const sponsor = useMemo(() => (fsp ? asLive(fsp) : null), [fsp]);
  const on = useCallback((p: SponsorPlacement) => !!sponsor && sponsor.placements.includes(p), [sponsor]);
  // What the 3D field reads each frame: the shot, and where things are on
  // the screen (written back by the world for the rings and the pass's aim).
  const shotRef = useRef<PpkShot | null>(null);
  const outRef = useRef<PpkOut>({ ball: null, qb: null, receivers: [] });
  const pts = useRef<SwipePt[]>([]);
  const lastTiming = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      const st = await getFootballState(challengeId, steps);
      setS(st);
      getFootballSponsor(challengeId)
        .then(setFsp)
        .catch(() => {});
      setTab((t) => (st.events.includes(t) ? t : st.events[0] ?? 'punt'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the game.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!HAS_3D) return;
    AsyncStorage.multiGet([VIEW_KEY, WITH_KEY])
      .then(([[, v], [, w]]) => {
        if (v === '0') setIn3D(false);
        if (w === 'meter') setWithMode('meter');
      })
      .catch(() => {});
  }, []);
  const flip3D = () => {
    if (phase === 'power' || phase === 'aim' || phase === 'swipe' || phase === 'waiting') return;
    const next = !in3D;
    setIn3D(next);
    setPhase('ready');
    setLast(null);
    AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
  };
  const pickWith = (m: 'swipe' | 'meter') => {
    if (phase === 'power' || phase === 'aim' || phase === 'swipe' || phase === 'waiting') return;
    setWithMode(m);
    AsyncStorage.setItem(WITH_KEY, m).catch(() => {});
  };

  // The sponsor seen: once a load, then each second while the game shows.
  useEffect(() => {
    if (!sponsor) return;
    const seen = (F3D ? SEEN_3D : (['chip'] as SponsorPlacement[])).filter((p) => sponsor.placements.includes(p));
    seen.forEach((p) => countSponsor(sponsor.id, p, { views: 1 }));
    const id = setInterval(() => seen.forEach((p) => countSponsor(sponsor.id, p, { seconds: 1 })), 1000);
    return () => {
      clearInterval(id);
      flushSponsorCounts();
    };
  }, [sponsor, F3D]);

  // The meters and the ball's flight run on the frame clock. After a try it
  // runs only until the replay is over, then stops: it used to keep going
  // for as long as the result showed (the deadline was checked once, when
  // the loop started), redrawing the whole field every frame, and the
  // screen stopped answering taps (Steve, Dec 2026: frozen after a kick).
  useEffect(() => {
    const replay = FLIGHT_MS + Math.max(AFTER_CATCH_S * 1000, BOUNCE_MS, (APPROACH_S + POST_AFTER_S) * 1000) + 100;
    const until = phase === 'result' && last ? last.at + replay : phase === 'power' || phase === 'aim' || phase === 'swipe' || phase === 'waiting' ? Infinity : 0;
    if (Date.now() >= until) return;
    let raf = 0;
    const tick = () => {
      const t = Date.now();
      setNow(Math.min(t, until));
      if (t < until) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, last]);

  const event: KickEvent | null = tab === 'run' ? null : tab;
  const left = s && event ? triesLeft(s, event) : 0;

  // A try, from the meter or a swipe: the 3D field flies the phone's guess at
  // once and turns onto the server's answer when it comes.
  const send = async (ev: KickEvent, ch: number, pw: number, accuracy: number, how: { via: 'swipe' | 'meter'; timingMs?: number | null }) => {
    if (!s) return;
    busy.current = true;
    setPhase('waiting');
    const sp = ev === 'punt' ? spin : 0;
    lastTiming.current = how.via === 'swipe' ? (how.timingMs ?? null) : null;
    shotRef.current = {
      at: Date.now(),
      event: ev,
      choice: ch,
      accuracy,
      guess: guess(ev, ch, pw, accuracy, s.strength, sp),
      result: null,
      resultAt: 0,
      swipe: how.via === 'swipe',
    };
    try {
      const r = await footballTry(challengeId, ev, ch, pw, accuracy, sp, F3D ? how : undefined);
      setS(r.state);
      if (shotRef.current) {
        shotRef.current.result = r.result;
        shotRef.current.resultAt = Date.now();
      }
      if (ev === 'pass') setChoice((x) => ({ ...x, pass: ch }));
      setLast({ event: ev, choice: ch, accuracy, score: r.score, result: r.result, at: F3D ? (shotRef.current?.at ?? Date.now()) : Date.now() });
      setNow(Date.now());
      const extras = [
        lastTiming.current != null ? TIMING_WORD[timingOf(lastTiming.current)] : null,
        r.result.gold ? 'Golden ball ×2' : null,
        r.result.box ? `${fsp?.name ?? 'Sponsor'} box ×2` : null,
      ].filter(Boolean);
      setMsg(`${extras.length ? `${extras.join(' · ')} · ` : ''}${tryLine({ event: ev, choice: ch, score: r.score, result: r.result })} · ${r.score} pts`);
      buzz(r.score > 0 ? 'success' : 'light');
      if (r.result.gold) getFootballSponsor(challengeId).then(setFsp).catch(() => {});
    } catch (e) {
      shotRef.current = null;
      Alert.alert('That didn’t go through', e instanceof Error ? e.message : 'Try again.');
    } finally {
      busy.current = false;
      setPhase('result');
    }
  };

  const press = async () => {
    if (!s || !event || busy.current) return;
    if (phase === 'ready' || phase === 'result') {
      if (left <= 0) return;
      setLast(null);
      setMsg(null);
      shotRef.current = null;
      pts.current = [];
      setT0(Date.now());
      setSnapAt(Date.now());
      setNow(Date.now());
      setPhase(swipe ? 'swipe' : 'power');
      return;
    }
    if (phase === 'power') {
      setPower(meterAt(Date.now() - t0));
      setT0(Date.now());
      setPhase('aim');
      buzz('light');
      return;
    }
    if (phase === 'aim') {
      await send(event, choice[event], power, aimAt(Date.now() - t0), { via: 'meter' });
    }
  };

  // The swipe on the field: the flick's end is the kick (or the throw).
  const swipeEnd = () => {
    const p = pts.current;
    pts.current = [];
    if (!s || !event || phase !== 'swipe' || busy.current || !snapAt) return;
    if (!isFlick(p, size.h)) return;
    const end = p[p.length - 1].t;
    if (event === 'pass') {
      const o = outRef.current;
      const pick = o.qb ? pickReceiver(p, o.qb, o.receivers) : null;
      if (!pick) return;
      const dt = end - (snapAt + passBeatS(pick.depth) * 1000);
      const r = readPass(p, dt, pick.depth, pick.err);
      void send('pass', pick.depth, r.power, r.accuracy, { via: 'swipe', timingMs: dt });
      return;
    }
    const dt = end - (snapAt + beatS(event) * 1000);
    const r = event === 'kick' ? readKick(p, dt) : readPunt(p, dt);
    void send(event, choice[event], r.power, r.accuracy, { via: 'swipe', timingMs: dt });
  };

  // No swipe by the end of the play: it breaks down, and no try is used.
  useEffect(() => {
    if (phase !== 'swipe' || !event || !snapAt) return;
    const lastS = event === 'pass' ? PASS_LATE_S : beatS(event) + LATE_S;
    if (now - snapAt > lastS * 1000) {
      setPhase('ready');
      setMsg(event === 'pass' ? 'Nobody got the ball. Snap again: no try used.' : 'Too late. Snap again: no try used.');
    }
  }, [now, phase, event, snapAt]);

  // Back from the sponsor's page: today's extra try (once a day).
  const visit = async (placement: SponsorPlacement) => {
    if (!sponsor) return;
    await openSponsor(sponsor, placement);
    if (!fsp?.tries.offer || fsp.tries.claimed) return;
    try {
      const n = await footballSponsorVisit(challengeId);
      if (n > 0) {
        setGift(`+${n} ${n === 1 ? 'try' : 'tries'} today, from ${sponsor.name}`);
        buzz('success');
        setTimeout(() => setGift(null), 2800);
      }
      load();
    } catch {
      // The offer ended meanwhile: their page still opened.
    }
  };

  const onRunDone = async (inputs: Parameters<typeof footballRun>[1]) => {
    try {
      const r = await footballRun(challengeId, inputs);
      setS(r.state);
      setMsg(
        r.end === 'td'
          ? `Touchdown! ${r.score} pts${r.tdBonusTry ? ' · +1 try for Punt, Pass & Kick today' : ''}`
          : r.end === 'tired'
            ? `Out of juice after ${r.yards} yds · ${r.score} pts`
            : `Tackled after ${r.yards} yds · ${r.score} pts`,
      );
    } catch (e) {
      Alert.alert('That run didn’t go through', e instanceof Error ? e.message : 'Try again.');
      load();
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 1 || Math.abs(height - size.h) > 1) setSize({ w: width, h: height });
  };

  // Before the early return below: it's a hook.
  const f = useFieldView(event ? viewFor(event, choice[event]) : null, size);

  if (!s) {
    return (
      <SafeAreaView style={styles.root}>
        <Header styles={styles} colors={colors} title="Punt, Pass & Kick" onBack={onBack} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />}
      </SafeAreaView>
    );
  }

  const tries = event ? s.today.filter((t) => t.event === event) : [];
  const vw = event ? viewFor(event, choice[event]) : null;
  // The field goal (kickPlay): seconds since the snap, the kick once it's
  // back, and the camera pushing in on the uprights as the ball flies.
  const kickT = event === 'kick' && snapAt && phase !== 'ready' ? (now - snapAt) / 1000 : 0;
  const kicked = event === 'kick' && last && last.event === 'kick' && snapAt ? { at: (last.at - snapAt) / 1000, made: !!last.result.made } : null;
  const kickK = kicked ? Math.max(0, Math.min(1, (kickT - kicked.at - APPROACH_S) / (FLIGHT_MS / 1000))) : 0;
  const zoom = kickK * kickK;
  // The camera: scale up around the uprights (between the crossbar and their
  // tops) and bring them to the middle of the view.
  // Always a transform, never undefined: react-native-svg on a phone keeps
  // the last one when the prop goes away, so the camera stayed zoomed in
  // after a roll (Steve, Dec 2026).
  let camera = 'translate(0 0) scale(1)';
  if (f && zoom > 0) {
    const post = at(f, 120, 0.5);
    const fx = post.x;
    const fy = post.y - 50 * (sizeAt(f.v, post.s, 100) / 100);
    const Z = 1 + 1.1 * zoom;
    const cx = fx + (size.w / 2 - fx) * zoom;
    const cy = fy + (size.h * 0.55 - fy) * zoom;
    camera = `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${Z.toFixed(3)}) translate(${(-fx).toFixed(1)} ${(-fy).toFixed(1)})`;
  }

  // The ball: on the tee, or along its flight in the replay.
  let ball: { x: number; y: number; s: number } | null = null;
  let path: { x: number; y: number; s: number }[] = [];
  let trail = -1;
  let ballRot = -40;
  // Under a bouncing punt, so the hops read.
  let ballShadow: { x: number; y: number; s: number } | null = null;
  // The ball just hit an upright.
  let kickClank = false;
  if (f && vw && event) {
    const start = at(f, vw.spot, 0.5);
    // In hand for a punt or a pass; on the tee at the holder's spot for a kick.
    ball = event === 'kick' ? { x: start.x, y: start.y - 4 * start.s, s: start.s } : { x: start.x + 10 * start.s, y: start.y - 20 * start.s, s: start.s };
    if (event === 'pass' || event === 'kick') {
      // The pass and the field goal are plays that draw their own ball.
      ball = null;
    } else if (last && last.event === event) {
      const r = last.result;
      let to: [number, number];
      // A punt flies to where it lands, then bounces and rolls to where it stops (0300).
      if (event === 'punt') to = [Math.min(118, Number(r.landing ?? vw.spot + Number(r.distance ?? 40))), 0.5 + Number(r.lateral ?? 0) / 100];
      else {
        const a = last.accuracy;
        to = r.made ? [120, 0.5 + Math.max(-0.05, Math.min(0.05, a / 2000))] : r.outcome === 'short' ? [Math.min(118, vw.spot + last.choice - 6), 0.5] : [120, r.outcome === 'wide_left' ? 0.36 : 0.64];
      }
      path = flight(f, [vw.spot, 0.5], to, 150);
      const k = Math.min(1, (now - last.at) / FLIGHT_MS);
      trail = Math.round(k * (path.length - 1));
      ball = path[trail];
      if (event === 'punt' && k >= 1 && r.spot != null && Number(r.landing) < 100) {
        const b = Math.min(1, (now - last.at - FLIGHT_MS) / BOUNCE_MS);
        const ease = 1 - (1 - b) * (1 - b);
        const p = at(f, Math.min(110, Number(r.landing) + (Number(r.spot) - Number(r.landing)) * ease), to[1]);
        // Three hops, each lower, then it rolls.
        const hop = Math.abs(Math.sin(Math.PI * Math.min(b * 3.2, 3))) * Math.pow(1 - b, 2) * 34 * p.s;
        ball = { x: p.x, y: p.y - 3 * p.s - hop, s: p.s };
        ballShadow = { x: p.x, y: p.y, s: p.s };
        const dir = Number(r.spot) >= Number(r.landing) ? 1 : -1;
        ballRot = -40 + dir * 900 * ease;
      }
    }
  }

  // The pass play: everyone where they are now.
  const play =
    f && vw && event === 'pass'
      ? passFrame(
          vw.spot,
          phase === 'ready' || !snapAt ? 0 : (now - snapAt) / 1000,
          last && last.event === 'pass' && snapAt
            ? {
                at: (last.at - snapAt) / 1000,
                depth: last.choice,
                outcome: (last.result.complete ? 'complete' : last.result.outcome === 'short' ? 'short' : last.result.outcome === 'overthrown' ? 'overthrown' : 'wide') as PassOutcome,
              }
            : null,
          FLIGHT_MS / 1000,
        )
      : null;
  // The field goal as a play.
  const kp = f && vw && event === 'kick' ? kickFrame(vw.spot, kickT, kicked, FLIGHT_MS / 1000) : null;
  if (f && vw && kp) {
    if (kp.ball.kind === 'snap') {
      const p = at(f, kp.ball.at.yard, kp.ball.at.x);
      ball = { x: p.x, y: p.y - (4 + kp.ball.lift * 28) * p.s, s: p.s };
      ballRot = -90;
    } else if (kp.ball.kind === 'tee') {
      const p = at(f, kp.ball.at.yard, kp.ball.at.x);
      ball = { x: p.x, y: p.y - 4 * p.s, s: p.s };
      ballRot = -80;
    } else if (last) {
      const kpath = kickPath(vw.spot, last.choice, String(last.result.outcome ?? (last.result.made ? 'good' : 'short')) as KickOutcome, last.accuracy, aimGreen('kick', last.choice));
      const after = kickT - kicked!.at - APPROACH_S - FLIGHT_MS / 1000;
      const b = kickBallAt(vw.spot, kpath, kp.ball.k, Math.max(0, after));
      const g = at(f, b.yard, b.x);
      ball = { x: g.x, y: g.y - b.h * (sizeAt(f.v, g.s, 100) / 100), s: g.s };
      ballShadow = b.h > 2 ? { x: g.x, y: g.y, s: g.s } : null;
      ballRot = -60 + 720 * kp.ball.k + 360 * Math.max(0, after);
      if (kpath.post !== 'none' && after >= 0 && after < 0.12) kickClank = true;
    }
  }
  if (f && play && play.flightK != null) {
    path = flight(f, [play.from.yard, play.from.x], [play.to.yard, play.to.x], 60);
    trail = Math.round(play.flightK * (path.length - 1));
    ball = path[trail];
  }

  const pg = event ? powerGreen(event, choice[event], s.strength) : [0, 0];
  const ag = event ? aimGreen(event, choice[event]) : 0;
  const pMark = phase === 'power' ? meterAt(now - t0) : phase === 'ready' ? null : power;
  const aMark = phase === 'aim' ? aimAt(now - t0) : null;

  const playing = phase === 'power' || phase === 'aim' || phase === 'swipe' || phase === 'waiting';
  const goldReady = !!fsp && !!sponsor && on('gold_kick') && fsp.gold.ready && !playing && left > 0;
  const allDone = s.events.filter((e): e is KickEvent => e !== 'run').every((e) => triesLeft(s, e) <= 0);
  // Who kicks: the golfer pick's man or woman (a hound pick plays a man).
  const look = { jersey: colors.accent, style: golfer.kind === 'woman' ? ('woman' as const) : ('man' as const), tone: golfer.tone };
  const hl = houndLookOf(kennel);
  const runLook = { coat: hl.coat, jersey: ME, hound: hl };
  const sponsor3D: PpkSponsor | null = sponsor
    ? { name: sponsor.name, color: sponsor.color, sign: sponsor.sign, posts: on('posts'), endzone: on('endzone'), screen: on('screen'), stand: on('stand'), box: on('box') }
    : null;
  const view3D = (): PpkView => ({
    event: event ?? 'kick',
    choice: event ? choice[event] : 40,
    snapAt: phase === 'ready' || !snapAt ? null : snapAt,
    swipe,
    shot: shotRef.current,
    gold: goldReady || (phase === 'swipe' && !!fsp?.gold.ready && on('gold_kick')),
    sponsor: sponsor3D,
    w: size.w,
    h: size.h,
    out: outRef.current,
  });

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} title="Punt, Pass & Kick" onBack={onBack} toggle={HAS_3D ? { on: in3D, flip: flip3D } : undefined} />
      {sponsor && on('chip') ? (
        <Pressable onPress={() => void visit('chip')} style={styles.presented} accessibilityRole="link" accessibilityLabel={`Presented by ${sponsor.name}`}>
          <View style={[styles.dot, { backgroundColor: sponsor.color }]} />
          <Text style={styles.small}>
            Presented by <Text style={styles.stripBold}>{sponsor.name}</Text>
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.strip}>
        <Text style={styles.small}>
          Day {s.dayNo} of {s.days} · today {s.todayScore} pts
        </Text>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>
            {s.total} pts{s.rank ? ` · ${ordinal(s.rank)} of ${s.players}` : ''}
          </Text>
        </BoardButton>
      </View>
      <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="football" challengeId={challengeId} title="Punt, Pass & Kick" refreshKey={s.total} />
      <View style={styles.tabs}>
        {s.events.map((e) => (
          <Pressable
            key={e}
            onPress={() => {
              if (phase === 'power' || phase === 'aim' || phase === 'swipe' || phase === 'waiting') return;
              setTab(e);
              setLast(null);
              setMsg(null);
              setPhase('ready');
            }}
            style={[styles.tab, tab === e && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === e }}
          >
            <Text style={[styles.tabText, tab === e && styles.tabTextOn]}>{EVENT_NAMES[e]}</Text>
            <Text style={[styles.tabSub, tab === e && styles.tabTextOn]}>{e === 'run' ? `${runsLeft(s)} left` : ownLeftLine(s, e)}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'run' ? (
        <View style={{ flex: 1 }}>
          <Text style={[styles.small, styles.pad]}>
            {s.points.toLocaleString()} {sw} today · juice {s.run.juice} yds · best run {s.run.bestYards ?? 0} yds
            {s.run.tdToday ? ' · TD today!' : ''}
          </Text>
          {msg ? <Text style={[styles.msg, styles.pad]}>{msg}</Text> : null}
          {s.run.field && runsLeft(s) > 0 ? (
            <View style={[styles.pad, { flex: 1 }]}>
            <BreakawayRun
              key={`${s.run.runNo}-${s.run.runsUsed}`}
              field={s.run.field}
              juice={s.run.juice}
              spins={s.run.spins}
              stiffArms={s.run.stiffArms}
              runNo={s.run.runNo}
              runsLeft={runsLeft(s)}
              onDone={(inputs) => onRunDone(inputs)}
              Three={in3D ? run3D() : null}
              look={runLook}
              golfer={golfer}
            />
            </View>
          ) : (
            <Text style={[styles.done, styles.pad]}>
              {s.over ? 'The game is over.' : `No runs left today. More ${sw} tomorrow means more juice and more runs.`}
            </Text>
          )}
        </View>
      ) : (
        <>
          <View style={styles.field} onLayout={onLayout}>
            {F3D && event && size.w > 0 ? (
              <>
                <F3D w={size.w} h={size.h} look={look} view={view3D} />
                <View
                  style={StyleSheet.absoluteFill}
                  onStartShouldSetResponder={() => phase === 'swipe'}
                  onMoveShouldSetResponder={() => phase === 'swipe'}
                  onResponderGrant={(e) => {
                    pts.current = [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, t: Date.now() }];
                  }}
                  onResponderMove={(e) => {
                    pts.current.push({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, t: Date.now() });
                  }}
                  onResponderRelease={swipeEnd}
                  onResponderTerminate={() => (pts.current = [])}
                >
                  {phase === 'swipe' && <Rings event={event} snapAt={snapAt} now={now} out={outRef.current} />}
                </View>
                {goldReady && (
                  <View style={[styles.gold, { borderColor: sponsor!.color }]} pointerEvents="none">
                    <StarIcon size={14} color="#ffd24a" weight="fill" />
                    <Text style={styles.goldText}>Golden ball · ×{fsp!.gold.mult}</Text>
                  </View>
                )}
                {phase === 'swipe' && (
                  <View style={styles.hint} pointerEvents="none">
                    <Text style={styles.hintText}>{event === 'pass' ? 'Flick toward the receiver as his ring goes green' : 'Flick up as the ring closes'}</Text>
                  </View>
                )}
                {(phase === 'ready' || phase === 'result') && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />}
                {phase === 'ready' && howTo.open && <HowToPlayCard guide={PPK_HOW_TO} onClose={howTo.close} />}
              </>
            ) : f && vw && event ? (
              <Svg width={size.w} height={size.h}>
                <G transform={camera}>
                <FieldArt f={f} />
                {play && phase === 'ready' && (
                  <Polyline
                    points={routeLine(vw.spot, choice.pass)
                      .map((p) => at(f, p.yard, p.x))
                      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                      .join(' ')}
                    stroke="#ffd24a"
                    strokeWidth={2}
                    strokeDasharray="6 5"
                    fill="none"
                    opacity={0.85}
                  />
                )}
                {play &&
                  // Far to near, so nearer hounds stand in front.
                  [
                    ...play.defenders.map((d, i) => ({ key: `d${i}`, yard: d.yard, node: <Hound key={`d${i}`} f={f} yard={d.yard} x={d.x} color={THEM} helmet="#e8e8e8" k={0.9} /> })),
                    ...play.receivers.map((r) => ({
                      key: `r${r.depth}`,
                      yard: r.at.yard,
                      node: <Hound key={`r${r.depth}`} f={f} yard={r.at.yard} x={r.at.x} num={String(80 + r.depth / 5)} ball={r.ball} k={choice.pass === r.depth ? 1 : 0.85} />,
                    })),
                  ]
                    .sort((a, b) => b.yard - a.yard)
                    .map((h) => h.node)}
                {kp && (
                  <>
                    {[0.3, 0.7].map((x) => (
                      <Official key={x} f={f} yard={119.6} x={x} signal={kp.signal} wave={kickT} />
                    ))}
                    {[
                      ...kp.rush.map((r, i) => ({ yard: r.yard, node: <Hound key={`x${i}`} f={f} yard={r.yard} x={r.x} color={THEM} helmet="#e8e8e8" k={0.85} /> })),
                      ...kp.line.map((r, i) => ({ yard: r.yard, node: <Hound key={`o${i}`} f={f} yard={r.yard} x={r.x} num={i === 2 ? '55' : String(60 + i)} k={0.85} /> })),
                      { yard: kp.holder.yard, node: <Hound key="h" f={f} yard={kp.holder.yard} x={kp.holder.x} num="12" k={0.95} /> },
                      { yard: kp.kicker.yard, node: <Hound key="k" f={f} yard={kp.kicker.yard} x={kp.kicker.x} num="3" k={1.15} /> },
                    ]
                      // Far to near, so nearer hounds stand in front.
                      .sort((a, b) => b.yard - a.yard)
                      .map((h) => h.node)}
                    {kickClank && ball && <Circle cx={ball.x} cy={ball.y} r={14 * Math.max(0.6, ball.s * 1.6)} fill="none" stroke="#ffd24a" strokeWidth={3} opacity={0.9} />}
                  </>
                )}
                {path.slice(0, trail + 1).map((p, i) => (i % 2 === 0 ? <Circle key={i} cx={p.x} cy={p.y} r={1.2} fill="#fff" opacity={0.6} /> : null))}
                {play ? (
                  <Hound f={f} yard={play.qb.yard} x={play.qb.x} num="7" ball={!last || last.event !== 'pass'} k={1.15} />
                ) : kp ? null : (
                  <Hound f={f} yard={vw.spot - 2} x={0.5} num="3" k={1.15} />
                )}
                {ballShadow && <Ellipse cx={ballShadow.x} cy={ballShadow.y} rx={7 * Math.max(0.5, ballShadow.s * 1.6)} ry={2.2 * Math.max(0.5, ballShadow.s * 1.6)} fill="#000" opacity={0.3} />}
                {ball && <Football x={ball.x} y={ball.y} size={Math.max(0.7, ball.s * 1.6)} rot={ballRot} />}
                </G>
              </Svg>
            ) : null}
            {msg || gift ? (
              <View style={styles.banner} pointerEvents="none">
                <Text style={styles.bannerText}>{gift ?? msg}</Text>
              </View>
            ) : null}
            {event === 'punt' && !F3D && <SpinSlider value={spin} onChange={setSpin} disabled={phase === 'power' || phase === 'aim' || phase === 'waiting'} />}
          </View>
          {event === 'punt' && F3D && (
            <View style={styles.chips}>
              {SPINS.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => !playing && setSpin(c.spin)}
                  style={[styles.chip, spin === c.spin && styles.chipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: spin === c.spin }}
                >
                  <Text style={[styles.chipText, spin === c.spin && styles.tabTextOn]}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {event === 'punt' && F3D && fsp?.box.on && (
            <Text style={[styles.small, styles.pad, { marginTop: 6 }]}>
              Stop a punt in the {fsp.name} box (inside the {100 - BOX.from + 1}, aimed right): ×{fsp.box.mult}
            </Text>
          )}
          {event === 'punt' && !F3D && (
            <Text style={[styles.small, styles.pad, { marginTop: 6 }]}>
              {spinWord(spin)}
              {spin === 0 ? ': it rolls about 4 yards. Slide up for topspin (more roll), down for backspin (it checks up).' : spin > 0 ? ': more roll, a little less carry.' : ': it checks up, a little less carry.'}
            </Text>
          )}
          {event && event !== 'punt' && !(swipe && event === 'pass') && (
            <View style={styles.chips}>
              {(event === 'pass' ? PASS_DEPTHS : KICK_DISTANCES).map((c) => (
                <Pressable
                  key={c}
                  onPress={() => !playing && setChoice((x) => ({ ...x, [event]: c }))}
                  style={[styles.chip, choice[event] === c && styles.chipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: choice[event] === c }}
                >
                  <Text style={[styles.chipText, choice[event] === c && styles.tabTextOn]}>
                    {event === 'pass' ? `${c} yds · ${Math.round(c * 1.5)} pts` : `${c} yd FG · ${c} pts`}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <ScrollView style={styles.list} contentContainerStyle={{ gap: 4, paddingHorizontal: 14, paddingBottom: 6 }}>
            <Text style={styles.small}>
              {s.points.toLocaleString()} {sw} today
              {s.tries.extraTotal > 0 ? ` · ${s.tries.extraTotal - s.tries.extraUsed} extra ${s.tries.extraTotal - s.tries.extraUsed === 1 ? 'try' : 'tries'} left` : ''}
              {s.tries.nextExtraAt != null ? ` · next extra try at ${s.tries.nextExtraAt.toLocaleString()}` : ''}
            </Text>
            {sponsor && fsp?.tries.offer && !fsp.tries.claimed && on('extra_try') ? (
              <Pressable onPress={() => void visit('extra_try')} style={[styles.offer, { borderColor: sponsor.color }]} accessibilityRole="link">
                <Text style={styles.small}>
                  Visit <Text style={styles.stripBold}>{sponsor.name}</Text>: +{fsp.tries.n} {fsp.tries.n === 1 ? 'try' : 'tries'} today ›
                </Text>
              </Pressable>
            ) : null}
            {sponsor && on('finish') && allDone && sponsor.message ? (
              <Pressable onPress={() => void visit('finish')} style={[styles.offer, { borderColor: sponsor.color }]} accessibilityRole="link">
                <Text style={styles.small}>
                  {sponsor.message} <Text style={styles.stripBold}>{sponsor.label} ›</Text>
                </Text>
              </Pressable>
            ) : null}
            {tries.length === 0 ? (
              <Text style={styles.small}>No {event ? EVENT_NAMES[event].toLowerCase() : ''} tries yet today. Your best one counts.</Text>
            ) : (
              tries.map((t) => (
                <View key={t.n} style={styles.tryRow}>
                  <Text style={[styles.small, { flex: 1 }]}>{tryLine(t)}</Text>
                  <Text style={[styles.tryPts, s.best[t.event] === t.score && t.score > 0 && { color: colors.green }]}>{t.score}</Text>
                </View>
              ))
            )}
          </ScrollView>
          <View style={styles.pin}>
            {F3D && (
              <View style={styles.withRow}>
                <Text style={styles.small}>Kick with</Text>
                {(['swipe', 'meter'] as const).map((m) => (
                  <Pressable key={m} onPress={() => pickWith(m)} style={[styles.pill, withMode === m && styles.pillOn]} accessibilityRole="radio" accessibilityState={{ selected: withMode === m }}>
                    <Text style={[styles.pillText, withMode === m && { color: '#fff' }]}>{m === 'swipe' ? 'Swipe' : 'Meter'}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {!swipe && (
              <>
                <Meter label="Power" from={0} to={100} green={pg} mark={pMark} styles={styles} />
                <Meter label="Aim" from={-100} to={100} green={[-ag, ag]} mark={aMark ?? (phase === 'result' ? (last?.accuracy ?? null) : null)} styles={styles} />
              </>
            )}
            <Pressable
              onPress={press}
              disabled={phase === 'waiting' || phase === 'swipe' || ((phase === 'ready' || phase === 'result') && left <= 0) || !s.joined || s.over}
              style={[styles.btn, (phase === 'waiting' || phase === 'swipe' || ((phase === 'ready' || phase === 'result') && left <= 0) || !s.joined || s.over) && styles.btnOff]}
              accessibilityRole="button"
            >
              <Text style={styles.btnText}>
                {!s.joined
                  ? 'Join to play'
                  : s.over
                    ? 'The game is over'
                    : phase === 'power'
                      ? 'Set the power'
                      : phase === 'aim'
                        ? 'Set the aim'
                        : phase === 'swipe'
                          ? event === 'pass' ? 'Read the field and throw' : 'Swipe on the ring'
                        : phase === 'waiting'
                          ? '…'
                          : left <= 0
                            ? 'No tries left today'
                            : `${swipe ? 'Snap' : event ? VERB[event] : ''}${phase === 'result' ? ' again' : ''} · ${left} left`}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

// Receivers across the field by depth: short left, medium middle, deep right.

function Meter({ label, from, to, green, mark, styles }: { label: string; from: number; to: number; green: [number, number] | number[]; mark: number | null; styles: Styles }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v - from) / (to - from)) * 100))}%` as const;
  return (
    <View style={styles.meterRow}>
      <Text style={styles.meterLabel}>{label}</Text>
      <View style={styles.meter}>
        <View style={[styles.meterGreen, { left: pct(green[0]), width: `${Math.max(2, ((green[1] - green[0]) / (to - from)) * 100)}%` }]} />
        {mark != null && <View style={[styles.meterMark, { left: pct(mark) }]} />}
      </View>
    </View>
  );
}

// The rings after the snap (0482): one closing on the ball for a kick or a
// punt, one on each receiver for a pass, green in the window (Dunk's good
// 175 ms), each round a fixed target ring.
function Rings({ event, snapAt, now, out }: { event: KickEvent; snapAt: number; now: number; out: PpkOut }) {
  const t = (now - snapAt) / 1000;
  const at =
    event === 'pass'
      ? out.receivers.map((r) => ({ key: `r${r.depth}`, p: r.at, beat: passBeatS(r.depth) }))
      : out.ball
        ? [{ key: 'b', p: out.ball, beat: beatS(event) }]
        : [];
  return (
    <>
      {at.map(({ key, p, beat }) => {
        const until = beat - t;
        if (until > RING_LEAD_S || until < -LATE_S) return null;
        const green = Math.abs(until) * 1000 <= GOOD_MS;
        const r = 20 + 56 * Math.max(0, Math.min(1, until / RING_LEAD_S));
        const c = green ? '#3ddc84' : '#ffffff';
        return (
          <React.Fragment key={key}>
            <View pointerEvents="none" style={{ position: 'absolute', left: p.x - 20, top: p.y - 20, width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: withAlpha(c, 0.55) }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: p.x - r, top: p.y - r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: 3, borderColor: c }} />
          </React.Fragment>
        );
      })}
    </>
  );
}

function Header({ styles, colors, title, onBack, toggle }: { styles: Styles; colors: Palette; title: string; onBack: () => void; toggle?: { on: boolean; flip: () => void } }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>{title}</Text>
      {toggle && (
        <Pressable onPress={toggle.flip} style={[styles.pill, toggle.on && styles.pillOn]} accessibilityRole="switch" accessibilityState={{ checked: toggle.on }} accessibilityLabel="3D">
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
    header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
    pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    pillOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    pillText: { fontSize: 12, fontFamily: font.headingSemibold, color: colors.text },
    withRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    presented: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginBottom: 4 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    offer: { borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10 },
    gold: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1, backgroundColor: 'rgba(20,20,32,0.65)' },
    goldText: { color: '#ffd24a', fontSize: 12, fontFamily: font.headingSemibold },
    hint: { position: 'absolute', left: 12, right: 12, top: 12, alignItems: 'center' },
    hintText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
    title: { flex: 1, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    error: { padding: 20, color: colors.amber },
    pad: { paddingHorizontal: 14 },
    strip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 12, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    tabs: { flexDirection: 'row', gap: 6, marginHorizontal: 12, marginTop: 8 },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.06) },
    tabOn: { backgroundColor: colors.accent },
    tabText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    tabSub: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    tabTextOn: { color: '#fff' },
    field: { flex: 1, marginTop: 8, minHeight: 220, overflow: 'hidden' },
    banner: { position: 'absolute', left: 12, right: 12, bottom: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10 },
    bannerText: { color: '#fff', textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 14 },
    msg: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, marginTop: 4 },
    done: { marginTop: 30, textAlign: 'center', color: withAlpha(colors.text, 0.7) },
    chips: { flexDirection: 'row', gap: 6, marginHorizontal: 12, marginTop: 8 },
    chip: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.06) },
    chipOn: { backgroundColor: colors.green },
    chipText: { fontSize: 12, fontFamily: font.headingSemibold, color: colors.text },
    list: { maxHeight: 92, marginTop: 6 },
    tryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    tryPts: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    pin: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    meterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    meterLabel: { width: 44, fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    meter: { flex: 1, height: 14, borderRadius: 7, backgroundColor: withAlpha(colors.text, 0.12), overflow: 'hidden' },
    meterGreen: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.green, opacity: 0.85 },
    meterMark: { position: 'absolute', top: -2, bottom: -2, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: colors.text },
    btn: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
    btnOff: { opacity: 0.45 },
    btnText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16 },
  });
}
