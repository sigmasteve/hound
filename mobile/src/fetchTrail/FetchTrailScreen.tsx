import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GhostIcon, PauseIcon, ShoppingBagIcon, TrophyIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { BonesPacksCard } from '../bones/BonesPacksCard';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { HAS_3D } from '../health/nativeBuild';
import { buyGolden, checkpointRun, finishRun, getFetchState, getGhost, getGhosts, noteFetch, startRun, spendGear, type FetchState, type Ghost, type GhostList, type GhostRow } from './fetchApi';
import type { Kennel as KennelT } from '../kennel/kennelApi';
import { GEAR, GEAR_SAYS, type GearKey } from './gear';
import { FETCH_HOW_TO } from './howTo';
import { POWERS, noPowers, type PowerKind } from './powers';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { houndLookOf } from './houndLook';
import { FetchBoard, GoldenBone, placeLine } from './FetchBoard';
import { BoardTabs } from './BoardTabs';
import { ordinal } from '../challenges/shareResult';
import { fetchScore, meterMultiplier } from './score';
import type { FetchTrail3DProps, TrailHandle } from './FetchTrail3D';
import type { CrashKind, TrailEvent } from './trailWorld';
import { CAUGHT_TREATS, ROOM_SECONDS, SKIP_METERS, type DoorsUsed } from './trailPath';
import { ASK_COPY, offerPushAsk } from '../notifications/pushAsk';
import { getTrailTarget, type TrailTarget } from '../rank/moveBoardApi';
import { localDayKey } from '../challenges/challengeDays';
import { dailyPlayChanged, useDailyPlayBones, waitingBones } from '../home/dailyPlayBones';
import {
  countSponsor,
  flushSponsorCounts,
  getLiveSponsor,
  openSponsor,
  shows,
  sponsorContinue,
  sponsorLookReward,
  type LiveSponsor,
  type SponsorPlacement,
} from '../sponsors/sponsorApi';

// Fetch Trail (0325; Steve, Dec 2026; mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9):
// your hound runs a trail in 3D, as often as you like. Swipe left or right
// to change lanes (or tilt the phone), swipe up or tap to jump. Today's
// Move points fill the gear bag (tap one mid-run); a crash offers a Golden
// Bone to keep running, bought with Bones on the spot, with the Bones packs
// one tap away; today's board shows each run's Golden Bones. On staging
// and 1.3.0 builds (the 3D modules, loaded by a lazy require).
//
// Since 0327 the trail winds over hills at Admin's pace, and every 300 m a
// fence crosses it with two dog doors: +150 m (a white flash, and you're
// further on), a treat room, or a squirrel chase with its own bar here.
// The doors a run went through go to fetch_run_finish with it.

type Phase = 'ready' | 'running' | 'down' | 'over';

// Ghost mode (0372): how a ghost is named on the screen and over its hound.
const ghostWho = (g: GhostRow) => (g.me ? (g.kind === 'mine_today' ? 'Your best today' : 'Your best') : g.name);
const ghostOf = (g: GhostRow) => (g.me ? 'your best' : `${g.name}’s ghost`);
const shortDay = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const CRASH: Record<CrashKind | 'quit', string> = { log: 'Tripped on a log', bush: 'Into the bushes', fence: 'Into the fence', root: 'Tripped on a root', quit: 'Run ended' };
const noDoors = (): DoorsUsed => ({ skip: 0, room: 0, squirrel: 0, caught: 0 });

let Trail3D: React.ForwardRefExoticComponent<FetchTrail3DProps & React.RefAttributes<TrailHandle>> | null = null;
function trail3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Trail3D) Trail3D = require('./FetchTrail3D').FetchTrail3D;
  } catch {
    return null;
  }
  return Trail3D;
}

export function FetchTrailScreen({ onBack, onOpenShop, ghostRun }: { onBack: () => void; onOpenShop: () => void; ghostRun?: string }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width, height } = useWindowDimensions();
  const { user } = useAuth();
  const currencyName = useCurrencyName();
  const [st, setSt] = useState<FetchState | null | undefined>(undefined);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [meters, setMeters] = useState(0);
  const [treats, setTreats] = useState(0);
  const [golden, setGolden] = useState(0);
  // The live sponsor (0363): its pieces on the trail, the chip, the crash
  // card's free continue and the after-run strip; and this run's visit.
  const [sponsor, setSponsor] = useState<LiveSponsor | null>(null);
  const [visitUsed, setVisitUsed] = useState(false);
  const sponsorViews = useRef<Set<string>>(new Set());
  const seenSponsor = (placement: SponsorPlacement, key: string) => {
    if (!sponsor || sponsorViews.current.has(key)) return;
    sponsorViews.current.add(key);
    countSponsor(sponsor.id, placement, { views: 1 });
  };
  const [active, setActive] = useState<Partial<Record<GearKey, boolean>>>({});
  const [message, setMessage] = useState({ text: 'Tap Start · run as often as you like', good: false });
  // 0414: today's first run pays Bones; said before it and as it starts.
  const [daily, reloadDaily] = useDailyPlayBones();
  const dailyBones = waitingBones(daily, 'fetch');
  useEffect(() => {
    if (dailyBones > 0) setMessage((m) => (m.text.startsWith('Tap Start') ? { text: `Tap Start · today's first run pays ${dailyBones} Bones`, good: false } : m));
  }, [dailyBones]);
  const [packs, setPacks] = useState(false);
  // Today's runs in a sheet, from the Board button.
  const [boardOpen, setBoardOpen] = useState(false);
  const [tilt, setTilt] = useState(false);
  // How to play (0336): shown before a run until it's closed.
  const howTo = useHowToPlay(FETCH_HOW_TO);
  const [busy, setBusy] = useState(false);
  const [chase, setChase] = useState<{ secs: number; close: number } | null>(null);
  // The run just ended, for the card over the trail (Steve: "shouldn't there
  // be something to either start again or something under the message").
  const [result, setResult] = useState<{ score: number; meters: number; treats: number; newBest: boolean; ghost?: { won: boolean; by: number } | null } | null>(null);
  // Ghost mode (0372): the run being raced, the list to pick from, and where
  // the ghost is against you while you run.
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [ghostOpen, setGhostOpen] = useState(false);
  const [ghosts, setGhosts] = useState<GhostList | null>(null);
  const [ghostLive, setGhostLive] = useState<{ gap: number; dist: number; treats: number; done: boolean } | null>(null);
  const ghostRef = useRef<Ghost | null>(null);
  ghostRef.current = ghost;
  const flash = useRef(new Animated.Value(0)).current;
  const trailRef = useRef<TrailHandle>(null);
  const run = useRef<string | null>(null);
  const live = useRef({ phase, meters: 0, treats: 0, crash: 'log' as CrashKind | 'quit', doors: noDoors(), powers: noPowers() });
  // The countdowns on the timed gear and the power-ups, read from the trail a few times a second.
  type Times = Partial<Record<string, { left: number; total: number; jumps?: number }>>;
  const [gearT, setGearT] = useState<Times>({});
  const [powerT, setPowerT] = useState<Times>({});
  // Paused (Steve, Dec 2026: "Can we add a pause button?"), and the 3-2-1
  // before the run goes on again.
  const [paused, setPaused] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const countTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  live.current.phase = phase;

  // The score to beat, who passed you, whom your run passed (0359).
  const [target, setTarget] = useState<TrailTarget | null>(null);
  const load = useCallback(() => {
    getFetchState()
      .then(setSt)
      .catch(() => setSt(null));
    getLiveSponsor('fetch_trail')
      .then(setSponsor)
      .catch(() => {});
    getTrailTarget(localDayKey(new Date()))
      .then(setTarget)
      .catch(() => {});
  }, []);
  // From a push ("Sam beat your ghost"): their run, ready to race back.
  useEffect(() => {
    if (!ghostRun) return;
    getGhost(ghostRun)
      .then(setGhost)
      .catch(() => {});
  }, [ghostRun]);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // Leaving mid-run ends it where it stood.
  useEffect(
    () => () => {
      if (run.current && (live.current.phase === 'running' || live.current.phase === 'down'))
        finishRun(run.current, live.current.meters, live.current.treats, 'quit', live.current.doors, live.current.powers).catch(() => {});
    },
    [],
  );

  // Tilt to steer: right edge down for the right lane, across however many
  // lanes there are (2 on a bridge, 4 in a meadow).
  useEffect(() => {
    if (!tilt) return;
    let sub: { remove: () => void } | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Accelerometer } = require('expo-sensors');
      Accelerometer.setUpdateInterval(80);
      sub = Accelerometer.addListener((a: { x: number }) => {
        const x = Platform.OS === 'android' ? -a.x : a.x;
        // -1 (left) to 1 (right), over however many lanes there are here.
        trailRef.current?.setLane(Math.max(-1, Math.min(1, x / 0.35)));
      });
    } catch {
      setTilt(false);
    }
    return () => sub?.remove();
  }, [tilt]);

  // While running, a message shows for a moment and goes, so it isn't
  // left over the trail (the tester's video: "Alfie is off!" stayed 12 s);
  // before and after a run it stays.
  const sayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = (t: string, good = false) => {
    setMessage({ text: t, good });
    if (sayTimer.current) clearTimeout(sayTimer.current);
    sayTimer.current = null;
    if (live.current.phase === 'running') {
      sayTimer.current = setTimeout(() => setMessage((m) => (m.text === t ? { text: '', good: false } : m)), 2200);
    }
  };
  useEffect(() => () => {
    if (sayTimer.current) clearTimeout(sayTimer.current);
  }, []);

  // Save the run's progress every 10 seconds while it runs, and while the
  // Golden Bone card waits (0339): if Hound closes mid-run, the run still
  // counts with its last saved distance (Steve's daughter's 18,103, Dec 2026).
  const checkpoint = useCallback(() => {
    if (!run.current) return;
    const l = live.current;
    checkpointRun(run.current, l.meters, l.treats, l.doors, l.powers).catch(() => {});
  }, []);
  useEffect(() => {
    if (phase !== 'running' && phase !== 'down') return;
    const t = setInterval(checkpoint, 10000);
    return () => clearInterval(t);
  }, [phase, checkpoint]);

  const sponsorRef = useRef<LiveSponsor | null>(null);
  sponsorRef.current = sponsor;
  const onEvent = useCallback((e: TrailEvent) => {
    if (e.type === 'meters') {
      live.current.meters = e.m;
      setMeters(e.m);
    } else if (e.type === 'treat') {
      live.current.treats += e.n;
      setTreats(live.current.treats);
      if (e.n === 5) say('Fetched the stick! +5 treats', true);
    } else if (e.type === 'sponsorBone') {
      say(`${sponsorRef.current?.name ?? 'Sponsor'} bone! Bonus treats`, true);
    } else if (e.type === 'boardLost') say('Board knocked off, still running!', true);
    else if (e.type === 'gearDone') setActive((a) => ({ ...a, [e.key]: false }));
    else if (e.type === 'power') {
      live.current.powers[e.kind] += 1;
      say(POWERS.find((x) => x.key === e.kind)?.says ?? 'Power-up!', true);
    } else if (e.type === 'shieldUsed') {
      live.current.powers.saved += 1;
      say('Shield saved you!', true);
    }
    else if (e.type === 'downhill') say('Downhill: faster!', true);
    else if (e.type === 'lanes') say(e.n === 4 ? 'Meadow! 4 lanes' : e.n === 2 ? 'Log bridge: 2 lanes' : e.from === 2 ? 'Off the bridge: 3 lanes' : 'Back to 3 lanes', e.n !== 3);
    else if (e.type === 'door') {
      live.current.doors[e.kind] += 1;
      if (e.kind === 'skip') {
        flash.setValue(0.9);
        Animated.timing(flash, { toValue: 0, duration: 450, useNativeDriver: true }).start();
        say(`Whoosh! +${SKIP_METERS} m`, true);
      } else if (e.kind === 'room') say(`Treat room! ${ROOM_SECONDS} seconds of treats`, true);
      else {
        setChase({ secs: 15, close: 0.25 });
        say('Squirrel! Stay on its tail', true);
      }
    } else if (e.type === 'roomEnd') say('Back on the trail');
    else if (e.type === 'chase') setChase({ secs: e.secs, close: e.close });
    else if (e.type === 'chaseEnd') {
      setChase(null);
      if (e.caught) {
        live.current.doors.caught += 1;
        setActive((a) => ({ ...a, magnet: true }));
        say(`Caught it! +${CAUGHT_TREATS} treats and a Treat magnet`, true);
      } else say('It got away! Back to the trail');
    } else if (e.type === 'ghost') {
      const g = ghostRef.current;
      if (!g) return;
      if (e.what === 'passed') say(g.me ? 'Past your best run’s ghost!' : `You passed ${g.name}!`, true);
      else if (e.what === 'passedBy') say(g.me ? 'Your best run’s ghost got ahead' : `${g.name} passed you`);
      else say(`${g.me ? 'Your best run' : g.name} stopped at ${(e.at ?? 0).toLocaleString()} m · ${g.score.toLocaleString()} to beat`, true);
    } else if (e.type === 'crash') {
      live.current.crash = e.kind;
      checkpoint();
      setActive({});
      setChase(null);
      setPhase('down');
      say(`${CRASH[e.kind]}!`);
    }
  }, [flash]);

  // Count the timed gear and power-ups down while running (Steve, Dec 2026:
  // "a countdown timer for the short lived bonuses/gears").
  useEffect(() => {
    if (phase !== 'running' || paused) return;
    const t = setInterval(() => {
      const g = trailRef.current?.gearTimes() ?? {};
      const p = trailRef.current?.powerTimes() ?? {};
      setGearT((o) => (Object.keys(o).length || Object.keys(g).length ? g : o));
      setPowerT((o) => (Object.keys(o).length || Object.keys(p).length ? p : o));
      if (ghostRef.current) setGhostLive(trailRef.current?.ghostInfo() ?? null);
    }, 200);
    return () => clearInterval(t);
  }, [phase, paused]);

  // The ghost on the trail: its hound in its own Kennel look, its name over it.
  useEffect(() => {
    if (st === undefined) return;
    const t = trailRef.current;
    if (!t) return;
    if (!ghost || ghost.trace.length < 5) {
      t.setGhost(null);
      return;
    }
    const k = ghost.look ? ({ breedId: ghost.look.breedId, coatId: ghost.look.coatId, ears: ghost.look.ears, neckId: ghost.look.neckId } as unknown as KennelT) : null;
    t.setGhost({ trace: ghost.trace, look: houndLookOf(k), name: ghost.me ? 'Your best' : ghost.name });
  }, [ghost, st]);

  const openGhosts = () => {
    setGhostOpen(true);
    getGhosts()
      .then(setGhosts)
      .catch(() => setGhosts({ back: [], today: [], best: [], mine: [], friends: 0 }));
  };
  const pickGhost = async (row: GhostRow) => {
    setGhostOpen(false);
    try {
      const g = await getGhost(row.run);
      setGhost(g);
      setResult(null);
      setPhase('ready');
      // The banner over the trail says what to beat.
      setMessage({ text: '', good: false });
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t load that ghost.');
    }
  };

  const start = async () => {
    if (busy || !st) return;
    setBusy(true);
    try {
      run.current = await startRun();
      live.current = { phase: 'running', meters: 0, treats: 0, crash: 'log', doors: noDoors(), powers: noPowers() };
      setGearT({});
      setPowerT({});
      setMeters(0);
      setTreats(0);
      setGolden(0);
      setActive({});
      setChase(null);
      setResult(null);
      setGhostLive(null);
      setPaused(false);
      setCount(null);
      setVisitUsed(false);
      trailRef.current?.setSponsor(
        sponsor
          ? {
              color: sponsor.color,
              sign: sponsor.sign,
              arch: shows(sponsor, 'arch'),
              billboards: shows(sponsor, 'billboards'),
              bones: shows(sponsor, 'bones'),
            }
          : null,
      );
      trailRef.current?.start(st.speed, ghost?.seed);
      setPhase('running');
      live.current.phase = 'running';
      const off = ghost ? `Racing ${ghostOf(ghost)}!` : `${kennel?.name ?? 'Your hound'} is off!`;
      say(dailyBones > 0 ? `+${dailyBones} Bones for today's first run · ${off}` : off, true);
      if (dailyBones > 0) {
        reloadDaily();
        dailyPlayChanged();
      }
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t start a run.');
    } finally {
      setBusy(false);
    }
  };

  const pause = useCallback(() => {
    if (live.current.phase !== 'running') return;
    if (countTimer.current) clearInterval(countTimer.current);
    countTimer.current = null;
    setCount(null);
    trailRef.current?.pause(true);
    setPaused(true);
  }, []);
  const resume = () => {
    if (countTimer.current) return;
    let n = 3;
    setCount(n);
    countTimer.current = setInterval(() => {
      n -= 1;
      if (n > 0) setCount(n);
      else {
        if (countTimer.current) clearInterval(countTimer.current);
        countTimer.current = null;
        setCount(null);
        setPaused(false);
        trailRef.current?.pause(false);
      }
    }, 700);
  };
  useEffect(() => () => {
    if (countTimer.current) clearInterval(countTimer.current);
  }, []);
  // The sponsor's counts so far go when the screen closes (0363).
  useEffect(() => () => flushSponsorCounts(), []);
  // Leaving Hound mid-run (a call, the home screen) pauses it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (a) => {
      if (a !== 'active') pause();
    });
    return () => sub.remove();
  }, [pause]);
  const endFromPause = () => {
    if (countTimer.current) clearInterval(countTimer.current);
    countTimer.current = null;
    setCount(null);
    setPaused(false);
    live.current.crash = 'quit';
    end();
  };

  // What the run showed of the sponsor, counted once it ends.
  const countRunSponsor = () => {
    const sp = sponsorRef.current;
    const seen = trailRef.current?.sponsorSeen();
    if (!sp || !seen) return;
    for (const k of ['arch', 'billboards', 'bones'] as const) {
      if (seen[k].views > 0 || seen[k].seconds > 0) countSponsor(sp.id, k, { views: seen[k].views, seconds: seen[k].seconds });
    }
    flushSponsorCounts();
  };

  const end = async () => {
    const id = run.current;
    setPhase('over');
    countRunSponsor();
    if (!id) return;
    run.current = null;
    try {
      const t = trailRef.current;
      const r = await finishRun(id, live.current.meters, live.current.treats, live.current.crash, live.current.doors, live.current.powers,
        t ? { seed: t.seed(), trace: t.trace(), ghost: ghost?.run ?? null } : undefined);
      say(`${CRASH[live.current.crash]}${r.newBest ? ' · a new best!' : ''}`, r.newBest);
      setResult({ score: r.score, meters: r.meters, treats: r.treats, newBest: r.newBest, ghost: r.ghost });
      // A good moment to ask for notifications (0358), once the result shows.
      if (r.score > 0) offerPushAsk('fetch_trail', ASK_COPY.fetchTrail(r.score, !!target?.pushOn), 1600);
    } catch {
      say(CRASH[live.current.crash]);
      setResult({ score: fetchScore(live.current.meters, live.current.treats), meters: live.current.meters, treats: live.current.treats, newBest: false });
    }
    load();
  };

  const prices = st?.goldenPrices ?? [];
  const price = prices[golden];
  const keepRunning = async () => {
    if (!run.current || price == null || busy) return;
    if ((st?.bones ?? 0) < price) {
      openPacks();
      return;
    }
    setBusy(true);
    try {
      const r = await buyGolden(run.current);
      setSt((s) => (s ? { ...s, bones: r.bones } : s));
      setGolden(r.golden);
      notifyBonesChanged();
      trailRef.current?.revive();
      setPhase('running');
      live.current.phase = 'running';
      say(`Golden Bone! Keep going (${r.golden} of ${prices.length})`, true);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t use a Golden Bone.');
    } finally {
      setBusy(false);
    }
  };

  // "Visit & keep going" (0363): the sponsor's page, then a free Golden Bone.
  const visitAndKeepGoing = async () => {
    if (!run.current || !sponsor || busy) return;
    setBusy(true);
    try {
      await openSponsor(sponsor, 'crash_visit');
      const r = await sponsorContinue(sponsor.id, run.current);
      setGolden(r.golden);
      setVisitUsed(true);
      setSponsor((s) => (s ? { ...s, continuesLeft: Math.max(0, s.continuesLeft - 1) } : s));
      trailRef.current?.revive();
      setPhase('running');
      live.current.phase = 'running';
      say(`Thanks to ${sponsor.name}: keep going!`, true);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t keep going.');
    } finally {
      setBusy(false);
    }
  };

  // The after-run strip: the sponsor's page, then the day's treats for a look.
  const lookAtSponsor = async () => {
    if (!sponsor) return;
    await openSponsor(sponsor, 'after_run');
    if (sponsor.lookDone || sponsor.lookTreats <= 0) return;
    try {
      const r = await sponsorLookReward(sponsor.id);
      setSponsor((s) => (s ? { ...s, lookDone: true } : s));
      if (r.treats > 0) {
        say(`+${r.treats} treats in your jar, thanks to ${sponsor.name}`, true);
        setSt((s) => (s ? { ...s, jar: { ...s.jar, balance: r.balance } } : s));
      }
    } catch {
      // The offer ended meanwhile: nothing to give.
    }
  };

  const openPacks = () => {
    setPacks(true);
    noteFetch('packs_open', run.current);
  };

  const use = (key: GearKey) => {
    if (phase !== 'running' || !st || st.gear[key].left <= 0 || !run.current) return;
    if (!trailRef.current?.use(key)) return;
    setActive((a) => ({ ...a, [key]: true }));
    setSt((s) => (s ? { ...s, gear: { ...s.gear, [key]: { ...s.gear[key], left: s.gear[key].left - 1 } } } : s));
    say(GEAR_SAYS[key], true);
    spendGear(run.current, key).catch(() => {});
  };

  // Swipe sideways for a lane, up (or a tap) to jump, on the trail itself.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          gesture.current = { done: false, at: Date.now() };
        },
        onPanResponderMove: (_, g) => {
          if (gesture.current.done) return;
          if (Math.abs(g.dx) > 30 && Math.abs(g.dx) > Math.abs(g.dy)) {
            trailRef.current?.shift(g.dx > 0 ? 1 : -1);
            gesture.current.done = true;
          } else if (g.dy < -30) {
            trailRef.current?.jump();
            gesture.current.done = true;
          }
        },
        onPanResponderRelease: () => {
          if (!gesture.current.done && Date.now() - gesture.current.at < 300) trailRef.current?.jump();
        },
      }),
    [],
  );
  const gesture = useRef({ done: false, at: 0 });

  const View3D = trail3D();
  // While running the trail takes most of the screen, with the gear you
  // have as buttons on it; before and after, and at a crash, the panel
  // under it is back (the tester's video, Dec 2026).
  const trailH = phase === 'running' ? Math.min(640, Math.round(height * 0.68)) : Math.min(500, Math.round(height * 0.52));
  const look = useMemo(() => houndLookOf(kennel), [kennel]);

  if (!View3D) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.pad}>
          <BackRow label="Back" onBack={onBack} />
          <Text style={text.h4}>Fetch Trail</Text>
          <Text style={styles.muted}>Fetch Trail needs Hound 1.3.0 or later. Update Hound from the App Store or Google Play to run it.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Back" onBack={onBack} />
        <View style={styles.titleRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={text.h4}>Fetch Trail</Text>
            {/* Always two lines high, and only the best during a run: the run's
                numbers beside it change width as they count, and this line
                re-wrapped between 2 and 3 lines, moving the trail under it up
                and down (Steve's video, Dec 2026: "why does the screen shake?"). */}
            <Text style={styles.subtitle} numberOfLines={2}>
              {phase === 'ready'
                ? `Best today ${(st?.best?.score ?? 0).toLocaleString()}\n${(st?.bones ?? 0).toLocaleString()} ${currencyName}`
                : `Best today ${(st?.best?.score ?? 0).toLocaleString()}`}
            </Text>
            {phase === 'ready' && shows(sponsor, 'chip') ? (
              <Pressable
                onPress={() => openSponsor(sponsor, 'chip')}
                onLayout={() => seenSponsor('chip', 'chip')}
                style={[styles.sponsorChip, { borderColor: withAlpha(sponsor.color, 0.5) }]}
                accessibilityRole="link"
                accessibilityLabel={`Presented by ${sponsor.name}. Opens their page`}
              >
                {sponsor.logo ? <Image source={{ uri: sponsor.logo }} style={styles.sponsorLogo} /> : <View style={[styles.sponsorDot, { backgroundColor: sponsor.color }]} />}
                <Text style={styles.sponsorChipText} numberOfLines={1}>
                  Presented by <Text style={{ fontFamily: font.headingSemibold, color: sponsor.color }}>{sponsor.name}</Text>
                </Text>
              </Pressable>
            ) : null}
          </View>
          {phase === 'ready' ? (
            // Before a run the run's numbers are all 0, so their place holds
            // the board and the shop (Steve, Dec 2026: "I had no clue where
            // the trail store was or the leaderboard. This lines up so
            // perfect that I would not think to scroll down").
            <>
              <Pressable onPress={() => setBoardOpen(true)} style={styles.topBtn} accessibilityRole="button" accessibilityLabel={`Today's runs. ${st ? placeLine(st) : ''}`}>
                <TrophyIcon size={18} color={colors.amber} weight="fill" />
                <Text style={styles.topBtnText}>{st?.myPlace ? ordinal(st.myPlace) : 'Board'}</Text>
              </Pressable>
              <Pressable onPress={openGhosts} style={[styles.topBtn, ghost && styles.topBtnOn]} accessibilityRole="button" accessibilityLabel="Race a ghost: a friend's run or your best, on the same trail">
                <GhostIcon size={18} color="#8f7bff" weight="fill" />
                <Text style={styles.topBtnText}>Ghost</Text>
              </Pressable>
              <Pressable onPress={onOpenShop} style={styles.topBtn} accessibilityRole="button" accessibilityLabel="Trail shop: boards, rockets, trails">
                <ShoppingBagIcon size={18} color={colors.accentActive} weight="fill" />
                <Text style={styles.topBtnText}>Shop</Text>
              </Pressable>
            </>
          ) : (
            <>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>TREATS</Text>
              <Text style={styles.statValue}>{treats}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>M ×{meterMultiplier(meters).toFixed(1)}</Text>
              <Text style={styles.statValue}>{meters.toLocaleString()}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>SCORE</Text>
              <Text style={[styles.statValue, { color: colors.amber }]}>{fetchScore(meters, treats).toLocaleString()}</Text>
            </View>
            </>
          )}
        </View>
      </View>

      <View style={{ width, height: trailH }}>
        {st === undefined ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 80 }} />
        ) : (
          <View3D ref={trailRef} w={width} h={trailH} look={look} looks={st?.equipped ?? { board: 'board_classic', rocket: 'rocket_classic', trail: 'trail_woodland', extra: null }} onEvent={onEvent} />
        )}
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#ffffff', opacity: flash }]} pointerEvents="none" />
        <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />
        <View style={styles.msgWrap} pointerEvents="none">
          {ghost && ghostLive && (phase === 'running' || phase === 'down') ? (
            // Where the ghost is: ahead or behind, and its score then.
            <View style={styles.ghostChip} accessibilityLabel={ghostLive.done ? `${ghostWho(ghost)} stopped at ${Math.floor(ghostLive.dist)} meters` : `${ghostWho(ghost)} ${Math.abs(Math.round(ghostLive.gap))} meters ${ghostLive.gap >= 0 ? 'ahead' : 'behind'}`}>
              <GhostIcon size={15} color="#d9ccff" weight="fill" />
              <Text style={styles.ghostChipText} numberOfLines={1}>
                {ghostWho(ghost)}{' '}
                {ghostLive.done
                  ? `stopped · ${ghost.score.toLocaleString()} to beat`
                  : `${ghostLive.gap >= 0 ? '+' : '−'}${Math.abs(Math.round(ghostLive.gap)).toLocaleString()} m · ${fetchScore(ghostLive.dist, ghostLive.treats).toLocaleString()}`}
              </Text>
            </View>
          ) : null}
          {/* Not under the score-to-beat or the ghost's banner while you're
              ready (Steve, Dec 2026: the two overlapped and neither could be read). */}
          {message.text && !(phase === 'ready' && !howTo.open && (ghost || target?.target)) ? (
            <Text style={[styles.msg, message.good && { color: '#ffd24a' }]}>{message.text}</Text>
          ) : null}
          {chase && phase === 'running' ? (
            <View style={styles.chase} accessibilityLabel={`Squirrel chase, ${chase.secs} seconds left`}>
              <View style={styles.rowBetween}>
                <Text style={styles.chaseTitle}>Squirrel chase</Text>
                <Text style={styles.chaseTitle}>{chase.secs} s</Text>
              </View>
              <View style={styles.chaseTrack}>
                <View style={[styles.chaseFill, { width: `${Math.round(chase.close * 100)}%` }]} />
              </View>
              <Text style={styles.chaseSub}>Stay in its lane to close in · jump the roots</Text>
            </View>
          ) : null}
        </View>
        {phase === 'running' && !paused ? (
          <Pressable onPress={pause} style={styles.pauseBtn} accessibilityRole="button" accessibilityLabel="Pause the run" hitSlop={8}>
            <PauseIcon size={20} color="#f2f1f8" weight="fill" />
          </Pressable>
        ) : null}
        {phase === 'running' && paused ? (
          count != null ? (
            <View style={styles.countWrap} pointerEvents="none">
              <Text style={styles.count}>{count}</Text>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Paused</Text>
              <Text style={styles.cardSub}>
                {meters.toLocaleString()} m · {treats} treats · {fetchScore(meters, treats).toLocaleString()} points so far
              </Text>
              <Button label="Resume" variant="primary" onPress={resume} />
              <Button label="End run" variant="ghost" small onPress={endFromPause} />
            </View>
          )
        ) : null}
        {phase === 'running' && !paused ? (
          <View style={styles.gearOn}>
            {GEAR.filter((g) => (st?.gear[g.key]?.left ?? 0) > 0 || active[g.key]).map((g) => {
              const n = st?.gear[g.key]?.left ?? 0;
              const on = !!active[g.key];
              const tm = on ? gearT[g.key] : undefined;
              return (
                <Pressable
                  key={g.key}
                  onPress={() => use(g.key)}
                  style={[styles.gearBtn, on && styles.gearBtnOn]}
                  accessibilityRole="button"
                  accessibilityLabel={tm ? `${g.name}: ${Math.ceil(tm.left)} seconds left${tm.jumps != null ? `, ${tm.jumps} ${tm.jumps === 1 ? 'jump' : 'jumps'}` : ''}` : on ? `${g.name}: on` : `${g.name}: ${n} left`}
                  hitSlop={4}
                >
                  <Text style={styles.gearBtnText}>{tm ? `${g.name} · ${Math.ceil(tm.left)}s${tm.jumps != null ? ` · ${tm.jumps} ${tm.jumps === 1 ? 'jump' : 'jumps'}` : ''}` : on ? `${g.name} · on` : `${g.name} ×${n}`}</Text>
                  {tm ? <Countdown left={tm.left} total={tm.total} color="#ffd24a" /> : null}
                </Pressable>
              );
            })}
            {POWERS.filter((p) => powerT[p.key]).map((p) => {
              const tm = powerT[p.key]!;
              return (
                <View key={p.key} style={[styles.gearBtn, { borderColor: p.color }]} accessibilityLabel={`${p.name}: ${Math.ceil(tm.left)} seconds left`}>
                  <Text style={styles.gearBtnText}>
                    {p.name} · {Math.ceil(tm.left)}s
                  </Text>
                  <Countdown left={tm.left} total={tm.total} color={p.color} />
                </View>
              );
            })}
          </View>
        ) : null}
        {(phase === 'ready' || phase === 'over') && !howTo.open && ghost && !(phase === 'over' && result) ? (
          // The ghost to race (0372): whose run, what to beat, and ✕ to run alone.
          <View style={[styles.target, styles.ghostBanner]}>
            <View style={[styles.targetFace, { backgroundColor: '#e4ddff' }]}>
              <GhostIcon size={20} color="#6b5bd6" weight="fill" />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.targetTitle} numberOfLines={1}>
                Race {ghostOf(ghost)}: {ghost.score.toLocaleString()}
              </Text>
              <Text style={styles.targetSub} numberOfLines={2}>
                {ghost.meters.toLocaleString()} m · {ghost.treats} treats · same trail{ghost.tries > 0 ? ` · try ${ghost.tries + 1}` : ''}
              </Text>
            </View>
            <Pressable onPress={() => setGhost(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Run without the ghost">
              <XIcon size={18} color="#ffffff" weight="bold" />
            </Pressable>
          </View>
        ) : null}
        {phase === 'ready' && !howTo.open && !ghost && target?.target ? (
          // The score to beat (0359; the mock-up's Trail2): the person just
          // above your best today, or before your first run the last of
          // today's top 10.
          <View style={styles.target} pointerEvents="none">
            <View style={styles.targetFace}>
              <Text style={styles.targetFaceText}>{target.target.initial}</Text>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.targetKicker}>TARGET</Text>
              <Text style={styles.targetTitle} numberOfLines={1}>
                Beat {target.target.name}: {target.target.score.toLocaleString()}
              </Text>
              <Text style={styles.targetSub} numberOfLines={2}>
                {target.passedBy && target.passedBy.name === target.target.name
                  ? `Passed you at ${new Date(target.passedBy.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · ${target.target.gap.toLocaleString()} more than your best`
                  : target.target.mode === 'top10'
                    ? `To make today’s top 10 (${ordinal(target.target.place)})`
                    : `${target.target.gap.toLocaleString()} more than your best today, for ${ordinal(target.target.place)}`}
              </Text>
            </View>
          </View>
        ) : null}
        {phase === 'ready' && !howTo.open ? <HowToPlayButton onPress={howTo.reopen} style={styles.howBtn} /> : null}
        {/* Tilt is picked before a run and hidden while it runs (Steve's
            daughter, Dec 2026: on an iPad her arm kept touching it); the
            choice holds for the run. */}
        {(phase === 'ready' || phase === 'over') && (
          <Pressable onPress={() => setTilt((t) => !t)} style={styles.tilt} accessibilityRole="button" accessibilityLabel={tilt ? 'Tilt to steer is on. Turn off' : 'Steer by tilting the phone'}>
            <Text style={styles.tiltText}>{tilt ? 'Tilt: on' : 'Tilt: off'}</Text>
          </Pressable>
        )}
        {phase === 'ready' && howTo.open ? <HowToPlayCard guide={FETCH_HOW_TO} onClose={howTo.close} /> : null}


        {phase === 'over' && (
          // How the run went, and what next, right under the message. Today's
          // runs are in their section below the gear.
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.resultScore}>{result ? `${result.score.toLocaleString()} points` : 'Saving your run…'}</Text>
              {result?.newBest ? <Text style={styles.bestTag}>New best</Text> : null}
            </View>
            {result?.ghost && ghost ? (
              <Text style={[styles.tookBack, !result.ghost.won && { color: '#d9ccff' }]}>
                {result.ghost.won
                  ? ghost.me
                    ? `You beat your best by ${result.ghost.by.toLocaleString()}`
                    : `You beat ${ghost.name}’s ghost by ${result.ghost.by.toLocaleString()}`
                  : `${ghost.me ? 'Your best' : `${ghost.name}’s ghost`} won by ${Math.abs(result.ghost.by).toLocaleString()}`}
              </Text>
            ) : null}
            {result && target?.youPassed && target.youPassed.score === result.score ? (
              <Text style={styles.tookBack}>
                {target.youPassed.place ? `You’re ${ordinal(target.youPassed.place)} now · ` : ''}past {target.youPassed.name} by{' '}
                {target.youPassed.by.toLocaleString()}
              </Text>
            ) : null}
            {result ? (
              <Text style={styles.cardSub}>
                {result.meters.toLocaleString()} m · {result.treats} treats{st ? ` · ${placeLine(st)}` : ''}
              </Text>
            ) : null}
            {shows(sponsor, 'after_run') ? (
              <View style={[styles.sponsorRow, { borderColor: withAlpha(sponsor.color, 0.6) }]} onLayout={() => seenSponsor('after_run', `after-${result?.score ?? 0}-${meters}`)}>
                {sponsor.logo ? <Image source={{ uri: sponsor.logo }} style={styles.sponsorLogo} /> : <View style={[styles.sponsorDot, { backgroundColor: sponsor.color }]} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.cardSub} numberOfLines={1}>Today’s trail by {sponsor.name}</Text>
                  {sponsor.message ? <Text style={styles.cardTitle} numberOfLines={2}>{sponsor.message}</Text> : null}
                  {sponsor.lookTreats > 0 && !sponsor.lookDone ? <Text style={styles.sponsorBonus}>+{sponsor.lookTreats} treats for a look</Text> : null}
                </View>
                <Pressable onPress={lookAtSponsor} style={[styles.sponsorBtn, { backgroundColor: sponsor.color }]} accessibilityRole="link">
                  <Text style={styles.sponsorBtnText}>{sponsor.label}</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.twoCol}>
              <Button label={ghost ? (result?.ghost?.won ? 'Race again' : 'Try again') : 'Run again'} variant="primary" onPress={start} disabled={busy || !st || st.enabled === false} style={{ flex: 1 }} />
              <Button label="Done" variant="secondary" onPress={onBack} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </View>

      {/* At a crash, the Golden Bone card sits here, under the trail, so
          what tripped you stays in view (the tester's video, Dec 2026). */}
        {phase === 'down' && (
          <View style={styles.downCard}>
            <View style={styles.rowGap}>
              <GoldenBone />
              <Text style={styles.cardTitle}>{price != null ? 'Keep running with a Golden Bone?' : 'No more Golden Bones this run'}</Text>
            </View>
            <Text style={styles.cardSub}>
              {golden} of {prices.length} used this run · you have {(st?.bones ?? 0).toLocaleString()} {currencyName}. Each one costs more: {prices.join(', ')}.
            </Text>
            {price != null && (
              <Button
                label={(st?.bones ?? 0) >= price ? `Keep running · ${price} ${currencyName}` : `Get ${currencyName} to keep running (${price})`}
                variant="primary"
                onPress={keepRunning}
                disabled={busy}
              />
            )}
            {price != null && shows(sponsor, 'crash_visit') && sponsor.continuesLeft > 0 && !visitUsed ? (
              <View style={[styles.sponsorRow, { borderColor: withAlpha(sponsor.color, 0.6) }]} onLayout={() => seenSponsor('crash_visit', `crash-${run.current}-${golden}`)}>
                {sponsor.logo ? <Image source={{ uri: sponsor.logo }} style={styles.sponsorLogo} /> : <View style={[styles.sponsorDot, { backgroundColor: sponsor.color }]} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.cardTitle}>Free from {sponsor.name}</Text>
                  <Text style={styles.cardSub}>Visit their page, then keep going · once a run</Text>
                </View>
                <Pressable onPress={visitAndKeepGoing} disabled={busy} style={[styles.sponsorBtn, { backgroundColor: sponsor.color }]} accessibilityRole="button">
                  <Text style={styles.sponsorBtnText}>Visit & keep going</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.twoCol}>
              <Button label={`Get more ${currencyName}`} variant="secondary" small onPress={openPacks} style={{ flex: 1 }} />
              <Button label="End run" variant="ghost" small onPress={end} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      {phase === 'running' || phase === 'down' ? null : (
      <ScrollView contentContainerStyle={styles.below}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>TODAY’S GEAR</Text>
          <Text style={styles.muted}>from {(st?.points ?? 0).toLocaleString()} Move points</Text>
        </View>
        <View style={styles.gearGrid}>
          {GEAR.map((g) => {
            const c = st?.gear[g.key];
            const n = c?.left ?? 0;
            const on = !!active[g.key];
            return (
              <Pressable
                key={g.key}
                onPress={() => use(g.key)}
                style={[styles.gear, { borderColor: on ? '#ffd24a' : withAlpha(colors.text, 0.12) }]}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}: ${n} left`}
              >
                <Text style={[styles.gearName, n === 0 && !on && { color: withAlpha(colors.text, 0.45) }]}>{on ? `${g.name} · on` : `${g.name} ×${n}`}</Text>
                <Text style={styles.gearEarn}>{n > 0 || on ? g.earn(c?.per ?? 0, c?.any ?? 0) : 'Move more for another'}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={onOpenShop} style={styles.shopRow} accessibilityRole="button">
          <Text style={styles.shopText}>Trail shop · {(st?.jar?.balance ?? 0).toLocaleString()} treats in your jar</Text>
          <Text style={styles.shopGo}>›</Text>
        </Pressable>
        {st ? (
          // Today's runs, always here (0328), not only after a run.
          <View style={styles.boardBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>TODAY’S RUNS</Text>
              <Text style={styles.muted}>{placeLine(st)}</Text>
            </View>
            <FetchBoard st={st} />
          </View>
        ) : null}
      </ScrollView>
      )}

      <View style={styles.pinned}>
        {phase === 'running' || phase === 'down' ? (
          <View style={styles.hint}>
            <Text style={styles.muted}>Swipe to change lanes · up or tap to jump · run through a dog door</Text>
          </View>
        ) : phase === 'ready' ? (
          <Button label="Start run" variant="primary" block onPress={start} disabled={busy || !st || st.enabled === false} />
        ) : null}
      </View>

      <Modal visible={boardOpen} transparent animationType="slide" onRequestClose={() => setBoardOpen(false)}>
        <Pressable style={styles.sheetWrap} onPress={() => setBoardOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={text.h4}>Leaderboard</Text>
            {/* Today's runs, Friends and All-time (0337, Steve, Dec 2026). */}
            <BoardTabs refreshKey={st?.best?.score} />
            <Button label="Done" variant="secondary" block onPress={() => setBoardOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={ghostOpen} transparent animationType="slide" onRequestClose={() => setGhostOpen(false)}>
        <Pressable style={styles.sheetWrap} onPress={() => setGhostOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.rowGap}>
              <GhostIcon size={22} color="#8f7bff" weight="fill" />
              <Text style={text.h4}>Race a ghost</Text>
            </View>
            <Text style={styles.muted}>Their hound runs beside yours on the very same trail: the same logs, bushes and doors. Beat their score.</Text>
            {ghosts === null ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: 24 }} />
            ) : (
              <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: 6 }}>
                <GhostSection title="BEAT YOUR GHOST · RACE BACK" rows={ghosts.back} onPick={pickGhost} styles={styles} action="Race back" />
                <GhostSection title="FRIENDS TODAY" rows={ghosts.today} onPick={pickGhost} styles={styles} />
                <GhostSection title="FRIENDS’ BEST" rows={ghosts.best} onPick={pickGhost} styles={styles} />
                {ghosts.back.length + ghosts.today.length + ghosts.best.length === 0 ? (
                  <Text style={styles.muted}>
                    {ghosts.friends === 0
                      ? 'Add friends on Together → Friends to race their ghosts.'
                      : 'No ghosts from your friends yet: their next runs will be here. Send them a nudge to run!'}
                  </Text>
                ) : null}
                <GhostSection title="YOU" rows={ghosts.mine} onPick={pickGhost} styles={styles} />
                {ghosts.mine.length === 0 ? <Text style={styles.muted}>Finish a run and it’s a ghost you can race.</Text> : null}
              </ScrollView>
            )}
            <Button label={ghost ? 'Run without a ghost' : 'Done'} variant="secondary" block onPress={() => { setGhost(null); setGhostOpen(false); }} />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={packs} transparent animationType="slide" onRequestClose={() => setPacks(false)}>
        <View style={styles.sheetWrap}>
          <View style={styles.sheet}>
            <Text style={text.h4}>Get {currencyName}</Text>
            <Text style={styles.muted}>
              Your run waits right here. You have {(st?.bones ?? 0).toLocaleString()} {currencyName}.
            </Text>
            {user?.id ? (
              <BonesPacksCard
                userId={user.id}
                currencyName={currencyName}
                onCredited={(n) => {
                  setSt((s) => (s ? { ...s, bones: s.bones + n } : s));
                  noteFetch('pack_bought', run.current);
                  setPacks(false);
                }}
              />
            ) : null}
            <Button label="Back to my run" variant="ghost" onPress={() => setPacks(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// A list of ghosts in the picker: who, their score and run, and a button.
function GhostSection({ title, rows, onPick, styles, action }: { title: string; rows: GhostRow[]; onPick: (r: GhostRow) => void; styles: ReturnType<typeof makeStyles>; action?: string }) {
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      <Text style={styles.label}>{title}</Text>
      {rows.map((r) => (
        <Pressable key={r.run} onPress={() => onPick(r)} style={styles.ghostRow} accessibilityRole="button" accessibilityLabel={`Race ${ghostWho(r)}: ${r.score} points`}>
          <View style={styles.ghostFace}>
            <Text style={styles.ghostFaceText}>{r.me ? '★' : r.name.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.ghostName} numberOfLines={1}>
              {ghostWho(r)}
              {r.beaten ? <Text style={styles.ghostBeaten}>  ✓ beaten</Text> : null}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              {r.score.toLocaleString()} · {r.meters.toLocaleString()} m
              {r.kind === 'back' && r.by ? ` · beat yours by ${r.by.toLocaleString()}` : r.kind === 'best' || r.kind === 'mine_best' ? ` · ${shortDay(r.day)}` : ''}
              {r.tries > 0 && !r.beaten ? ` · ${r.tries} ${r.tries === 1 ? 'try' : 'tries'}` : ''}
            </Text>
          </View>
          <Text style={styles.ghostGo}>{action ?? 'Race'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
    titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    muted: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    subtitle: { fontSize: 13, lineHeight: 17, height: 34, color: withAlpha(colors.text, 0.65) },
    stat: { alignItems: 'flex-end' },
    topBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 10, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1) },
    topBtnOn: { borderColor: '#8f7bff', backgroundColor: withAlpha('#8f7bff', 0.14) },
    // Clear of the ? at the top left.
    ghostBanner: { borderWidth: 1.5, borderColor: '#8f7bff', left: 56, right: 12, top: 10 },
    ghostChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(36,26,74,0.82)', borderColor: '#8f7bff', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, maxWidth: '90%' },
    ghostChipText: { color: '#efeaff', fontSize: 13.5, fontFamily: font.headingSemibold },
    ghostRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.08) },
    ghostFace: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#e4ddff', alignItems: 'center', justifyContent: 'center' },
    ghostFaceText: { color: '#4b3bb0', fontFamily: font.heading, fontSize: 15 },
    ghostName: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    ghostBeaten: { fontSize: 12.5, color: colors.green, fontFamily: font.headingSemibold },
    ghostGo: { fontSize: 14, fontFamily: font.headingSemibold, color: '#6b5bd6' },
    topBtnText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    statLabel: { fontSize: 11, fontFamily: font.headingSemibold, letterSpacing: 1, color: withAlpha(colors.text, 0.6) },
    statValue: { fontSize: 20, fontFamily: font.heading, color: colors.text, fontVariant: ['tabular-nums'] },
    msgWrap: { position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center', gap: 8 },
    // Right of the ? button (howBtn), so neither covers the other.
    target: {
      position: 'absolute',
      top: 10,
      left: 56,
      right: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: 'rgba(27,29,41,0.82)',
      borderRadius: 16,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    targetFace: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#f6d6e7', alignItems: 'center', justifyContent: 'center' },
    targetFaceText: { color: '#a3306e', fontFamily: font.heading, fontSize: 16 },
    targetTitle: { color: '#ffffff', fontFamily: font.heading, fontSize: 16 },
    targetSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5 },
    targetKicker: { color: '#ffb36b', fontFamily: font.heading, fontSize: 10.5, letterSpacing: 0.8 },
    tookBack: { color: '#7be0a2', fontFamily: font.headingSemibold, fontSize: 14 },
    chase: { width: 230, backgroundColor: 'rgba(11,10,20,0.78)', borderColor: '#8fe36b', borderWidth: 2, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, gap: 5 },
    chaseTitle: { color: '#f2f1f8', fontSize: 13, fontFamily: font.heading },
    chaseTrack: { height: 8, borderRadius: 4, backgroundColor: '#3a3658', overflow: 'hidden' },
    chaseFill: { height: 8, backgroundColor: '#8fe36b' },
    chaseSub: { color: '#c9c5e6', fontSize: 11 },
    msg: { backgroundColor: 'rgba(11,10,20,0.72)', color: '#ffffff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7, overflow: 'hidden', fontSize: 15, fontFamily: font.headingSemibold },
    pauseBtn: { position: 'absolute', left: 10, bottom: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(11,10,20,0.72)', alignItems: 'center', justifyContent: 'center' },
    countWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,10,20,0.25)' },
    count: { fontSize: 72, lineHeight: 80, fontFamily: font.heading, color: '#ffffff' },
    howBtn: { position: 'absolute', left: 10, top: 10 },
    gearOn: { position: 'absolute', right: 10, top: 60, gap: 8, alignItems: 'flex-end' },
    gearBtn: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: 'rgba(11,10,20,0.72)', borderWidth: 1.5, borderColor: '#9184d9' },
    gearBtnOn: { borderColor: '#ffd24a' },
    gearBtnText: { color: '#f2f1f8', fontSize: 14, fontFamily: font.headingSemibold },
    downCard: { marginHorizontal: 16, marginTop: 12, backgroundColor: 'rgba(20,20,32,0.96)', borderColor: '#ffd24a', borderWidth: 2, borderRadius: 16, padding: 14, gap: 10 },
    tilt: { position: 'absolute', right: 10, bottom: 10, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(11,10,20,0.72)', justifyContent: 'center' },
    tiltText: { color: '#f2f1f8', fontSize: 13, fontFamily: font.headingSemibold },
    sponsorChip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8, marginTop: 2 },
    sponsorChipText: { fontSize: 12, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    sponsorLogo: { width: 22, height: 22, borderRadius: 5 },
    sponsorDot: { width: 14, height: 14, borderRadius: 7 },
    sponsorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
    sponsorBtn: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
    sponsorBtnText: { color: '#ffffff', fontFamily: font.headingSemibold, fontSize: 13 },
    sponsorBonus: { color: '#ffd24a', fontSize: 12, fontFamily: font.headingSemibold },
    card: { position: 'absolute', left: 16, right: 16, bottom: 56, backgroundColor: 'rgba(20,20,32,0.96)', borderColor: '#ffd24a', borderWidth: 2, borderRadius: 16, padding: 14, gap: 10 },
    cardTitle: { color: '#f2f1f8', fontSize: 16, fontFamily: font.headingSemibold, flexShrink: 1 },
    cardSub: { color: '#c9c5e6', fontSize: 12.5 },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    twoCol: { flexDirection: 'row', gap: 8 },
    resultScore: { color: '#ffd24a', fontSize: 22, fontFamily: font.heading },
    bestTag: { color: '#1a1208', backgroundColor: '#ffd24a', fontSize: 12, fontFamily: font.heading, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
    boardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rank: { width: 16, color: '#aaa7c0', fontSize: 14 },
    boardName: { color: '#f2f1f8', fontSize: 14 },
    boardSub: { color: 'rgba(242,241,248,0.6)', fontSize: 11.5 },
    goldCount: { color: '#ffd24a', fontSize: 12.5, fontFamily: font.headingSemibold },
    boardM: { width: 76, textAlign: 'right', color: '#f2f1f8', fontSize: 14, fontFamily: font.headingSemibold },
    below: { padding: 16, gap: 8 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    label: { fontSize: 12, fontFamily: font.headingSemibold, letterSpacing: 1, color: withAlpha(colors.text, 0.6) },
    gearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    gear: { width: '48.5%', minHeight: 52, borderRadius: 12, borderWidth: 2, padding: 8, backgroundColor: colors.surface, justifyContent: 'center' },
    gearName: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    gearEarn: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    shopRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.surface },
    shopText: { flex: 1, fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    shopGo: { fontSize: 20, color: colors.accentActive },
    boardBox: { gap: 8, borderRadius: 12, padding: 12, backgroundColor: colors.surface, marginTop: 4 },
    pinned: { paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 },
    hint: { minHeight: 50, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, gap: 10, paddingBottom: 28, maxHeight: '85%' },
  });
}

// A gear or power-up's time left: a bar that drains, red for the last 2 seconds.
function Countdown({ left, total, color }: { left: number; total: number; color: string }) {
  const share = Math.max(0, Math.min(1, left / Math.max(0.1, total)));
  return (
    <View style={{ position: 'absolute', left: 10, right: 10, bottom: 5, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }} pointerEvents="none">
      <View style={{ width: `${Math.round(share * 100)}%`, height: 4, borderRadius: 2, backgroundColor: left <= 2 ? '#ff6b6b' : color }} />
    </View>
  );
}
