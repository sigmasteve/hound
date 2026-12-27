import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, LightningIcon, LockIcon, TrendUpIcon, WindIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Avatar } from '../components/Avatar';
import { HomeButton } from '../components/HomeButton';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { buzz } from '../celebrate/feedback';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { ordinal } from '../challenges/lanesApi';
import { betCraps, canOpenCrapsTable, getCrapsState, openCrapsTable, passCrapsDice, rebuyCraps, rollCraps, type CrapsRoll, type CrapsState } from '../challenges/crapsApi';
import { BETS, BET_BY_ID, CHIP_VALUES, LEVELS, callFor, canPlace, explain, levelName, oddsPays, resultWords, type BetId } from '../craps/rules';
import { CRAPS_HOW_TO } from '../craps/howTo';
import type { Craps3DProps, CrapsHandle } from '../craps/Craps3D';
import type { SpotId } from '../craps/layout';

// Hound Craps (0417): a craps table in 3D. Tap a chip, tap a spot on the
// felt to bet it (hold a spot to take a bet down), then flick the dice up the
// table or tap Roll. The server rolls the dice and pays every bet
// (craps_roll); the table only shows it. Chips come from the day's stack and
// Move points, never Bones or money. Each new Craps game you join opens more
// of the table (your level), unless the game is Any bet.
//
// A friends' table (0418) has one shooter: everyone else puts bets down
// between rolls (craps_bet), riding with the shooter or against, and the
// screen looks for a new roll every few seconds and plays it on your table
// with what it did to your bets. The shooter can pass the dice on.
//
// 3D only (HAS_3D, 1.3.0), like Hound Dunk: older builds see how to get it.

let Table3D: React.ComponentType<Craps3DProps & { ref?: React.Ref<CrapsHandle> }> | null = null;
function table3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Table3D) Table3D = require('../craps/Craps3D').Craps3D;
  } catch {
    return null;
  }
  return Table3D;
}

const CHIP_COLOR: Record<number, string> = { 5: '#d8433a', 25: '#2f9e62', 100: '#1b1d29', 500: '#6f5fd6' };
const TAKE_DOWN = new Set(['pass_odds', 'dont_odds', 'place_4', 'place_5', 'place_6', 'place_8', 'place_9', 'place_10', 'hard_4', 'hard_6', 'hard_8', 'hard_10']);

type Pending = Partial<Record<BetId, number>>;

const POLL_MS = 4000;

// "1 h 20 min", "12 min", "a moment".
function untilWords(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return 'a moment';
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

export function CrapsScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const howTo = useHowToPlay(CRAPS_HOW_TO);
  const Three = table3D();
  const world = useRef<CrapsHandle | null>(null);
  const [s, setS] = useState<CrapsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [chip, setChip] = useState<number>(25);
  const [pending, setPending] = useState<Pending>({});
  const [take, setTake] = useState<string[]>([]);
  const [rolling, setRolling] = useState(false);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (safety.current) clearTimeout(safety.current); }, []);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'lose' | 'plain' } | null>(null);
  // The roll's result, big on the table for a moment (Steve, Dec 2026: "I
  // rolled a 11 ... didn't tell me I won"): WIN +25, LOSE −25, PUSH.
  const [flash, setFlash] = useState<{ big: string; call: string; tone: 'win' | 'lose' | 'plain' | 'point'; key: number } | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash((f) => (f && f.key === flash.key ? null : f)), 2200);
    return () => clearTimeout(t);
  }, [flash]);
  const [lesson, setLesson] = useState<string | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(false);
  // 0462: the game's creator (or an admin) can open the whole table mid-game.
  const [canOpen, setCanOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [ready, setReady] = useState(false);
  const lastRoll = useRef<CrapsRoll | null>(null);
  // The friends' table's last roll this screen has shown (null: not yet read).
  const seenRoll = useRef<number | null>(null);
  // Whose roll is being played: a friend's name, or null for your own.
  const rollBy = useRef<string | null>(null);
  const [sending, setSending] = useState(false);
  const touch = useRef<{ x: number; y: number; t: number; held: boolean; timer: ReturnType<typeof setTimeout> | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      const st = await getCrapsState(challengeId, steps);
      if (seenRoll.current == null) seenRoll.current = st.friendsTable?.lastRoll?.n ?? 0;
      setS(st);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Hound Craps.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    canOpenCrapsTable(challengeId).then(setCanOpen);
  }, [challengeId]);
  const openTable = () => {
    Alert.alert('Open the whole table?', 'Every bet opens for everyone in this game, from the next roll. It can’t be locked again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Open it',
        onPress: async () => {
          setOpening(true);
          try {
            await openCrapsTable(challengeId);
            setCanOpen(false);
            await load();
          } catch (e) {
            Alert.alert('Couldn’t open the table', e instanceof Error ? e.message : 'Try again.');
          } finally {
            setOpening(false);
          }
        },
      },
    ]);
  };
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // A friends' table: look for a friend's roll, and play it on your table.
  const ft = s?.friendsTable ?? null;
  const shared = !!ft && ft.seats.length > 1;
  const busy = useRef(false);
  busy.current = rolling;
  useEffect(() => {
    if (!shared) return;
    const id = setInterval(async () => {
      if (busy.current || !ready) return;
      try {
        const st = await getCrapsState(challengeId);
        const lr = st.friendsTable?.lastRoll;
        if (lr && seenRoll.current != null && lr.n > seenRoll.current && !busy.current) {
          seenRoll.current = lr.n;
          const mine = lr.mine;
          lastRoll.current = {
            d1: lr.d1,
            d2: lr.d2,
            total: lr.total,
            pointBefore: lr.pointBefore,
            point: lr.pointAfter,
            results: mine?.results ?? [],
            chips: st.chips,
            onTable: st.onTable,
            table: st.table,
            net: st.net,
            sevenOut: lr.pointBefore != null && lr.total === 7,
            secondWindUsed: false,
            streak: st.streak,
            tableRoll: lr.n,
            seats: [],
            shooterName: st.friendsTable?.shooter?.name ?? null,
            dicePassed: false,
          };
          rollBy.current = lr.shooterId === st.friendsTable?.seats.find((x) => x.isMe)?.userId ? null : lr.shooterName.split(' ')[0] || 'The shooter';
          setRolling(true);
          setBanner(null);
          world.current?.throwDice({ d1: lr.d1, d2: lr.d2, power: 0.6, angle: 0 });
          if (safety.current) clearTimeout(safety.current);
          safety.current = setTimeout(() => {
            setRolling(false);
            setS(st);
          }, 8000);
          // Keep what's in hand and on the table until the chips have moved.
          setS((cur) => (cur ? { ...st, chips: cur.chips, table: cur.table, onTable: cur.onTable } : st));
        } else {
          setS((cur) => (busy.current ? cur : st));
        }
      } catch {
        // The next look tries again.
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [shared, ready, challengeId]);

  // The table as it'll be rolled: the server's, with this roll's chips on
  // and anything being taken down off.
  const shown = useMemo(() => {
    const t: Partial<Record<string, number>> = { ...(s?.table ?? {}) };
    for (const k of take) delete t[k];
    for (const [k, v] of Object.entries(pending)) t[k] = (t[k] ?? 0) + (v ?? 0);
    return t;
  }, [s?.table, pending, take]);
  const pendingTotal = Object.values(pending).reduce((a: number, v) => a + (v ?? 0), 0);
  const takeBack = take.reduce((a, k) => a + (s?.table[k] ?? 0), 0);
  const inHand = (s?.chips ?? 0) - pendingTotal + takeBack;
  const onTableAfter = Object.values(shown).reduce((a: number, v) => a + (v ?? 0), 0);

  // Keep the 3D table in step with the state.
  useEffect(() => {
    if (!ready || !s || rolling) return;
    world.current?.setLocked(BETS.filter((b) => !s.unlocked.includes(b.id)).map((b) => b.id as SpotId));
    world.current?.setPoint(s.point);
  }, [ready, s, rolling]);
  useEffect(() => {
    if (!ready || rolling) return;
    world.current?.setStakes(shown as Partial<Record<SpotId, number>>);
  }, [ready, shown, rolling]);
  // The bet to make next glows: the Pass Line on a come-out with nothing
  // down, then Odds behind it once there's a point.
  const guide: SpotId | null =
    !s || !s.canPlay || rolling
      ? null
      : s.point == null && !shown.pass && !shown.dontpass
        ? 'pass'
        : s.point != null && (shown.pass ?? 0) > 0 && !shown.pass_odds && s.unlocked.includes('pass_odds')
          ? 'pass_odds'
          : null;
  useEffect(() => {
    if (!ready) return;
    world.current?.highlight(guide);
  }, [ready, guide]);

  const placeOn = (bet: BetId, amount = chip) => {
    if (!s) return;
    const b = BET_BY_ID[bet];
    if (!s.unlocked.includes(bet)) {
      const lv = LEVELS[b.level - 1];
      say(`${b.name} opens at level ${b.level} (${lv.name}): your next Craps game`, 'plain');
      buzz('warning');
      return;
    }
    if (!canPlace(b, { level: 5, point: s.point, table: shown })) {
      say(b.when === 'comeout' ? `${b.name} goes down before the come-out roll` : b.needs ? `${b.name} goes behind your ${b.needs === 'pass' ? 'Pass Line' : 'Don’t Pass'} bet` : `${b.name} needs a point`, 'plain');
      buzz('warning');
      return;
    }
    if (amount > inHand) {
      say(inHand < (s.limits.min || 5) ? 'Out of chips in hand' : `Only ${inHand} chips in hand`, 'plain');
      buzz('warning');
      return;
    }
    const now = shown[bet] ?? 0;
    const max = b.needs ? (s.table[b.needs] ?? shown[b.needs] ?? 0) * s.limits.oddsMult : s.limits.max;
    if (now + amount > max) {
      say(b.needs ? `Odds go up to ${s.limits.oddsMult}× your line bet` : `The most on one bet is ${s.limits.max}`, 'plain');
      buzz('warning');
      return;
    }
    setPending((p) => ({ ...p, [bet]: (p[bet] ?? 0) + amount }));
    setTake((t) => t.filter((k) => k !== bet));
    world.current?.highlight(bet as SpotId);
    buzz('light');
  };

  // Hold a spot: chips just put down come back, or a bet that can come down
  // is taken down before the roll.
  const takeOff = (bet: BetId) => {
    if (pending[bet]) {
      setPending((p) => {
        const n = { ...p };
        delete n[bet];
        return n;
      });
      buzz('light');
      return;
    }
    if (s?.table[bet] && TAKE_DOWN.has(bet)) {
      setTake((t) => (t.includes(bet) ? t : [...t, bet]));
      say(`${BET_BY_ID[bet].name} comes down`, 'plain');
      buzz('light');
    } else if (s?.table[bet]) {
      say(`${BET_BY_ID[bet].name} stays up until it’s settled`, 'plain');
    }
  };

  const say = (text: string, tone: 'win' | 'lose' | 'plain') => {
    setBanner({ text, tone });
  };
  // A message fades on its own (a roll's result stays a little longer).
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner((b) => (b === banner ? null : b)), banner.tone === 'plain' ? 3000 : 4500);
    return () => clearTimeout(t);
  }, [banner]);

  const roll = async (flick: { power: number; angle: number } | null) => {
    if (!s || rolling || !ready) return;
    if (onTableAfter <= 0) {
      say('Put a bet down first: tap a chip, then the Pass Line', 'plain');
      return;
    }
    setRolling(true);
    setBanner(null);
    world.current?.highlight(null);
    try {
      const bets = (Object.entries(pending) as [BetId, number][]).filter(([, v]) => v > 0).map(([bet, amount]) => ({ bet, amount }));
      const r = await rollCraps(challengeId, bets, take, flick);
      lastRoll.current = r;
      rollBy.current = null;
      if (r.tableRoll != null) seenRoll.current = r.tableRoll;
      setPending({});
      setTake([]);
      world.current?.throwDice({ d1: r.d1, d2: r.d2, power: flick?.power ?? 0.6, angle: flick?.angle ?? 0 });
      // If the picture never reports back, don't leave the table stuck.
      if (safety.current) clearTimeout(safety.current);
      safety.current = setTimeout(() => {
        world.current?.setPoint(r.point);
        world.current?.setStakes(r.table as Partial<Record<SpotId, number>>);
        setRolling(false);
        load();
      }, 8000);
    } catch (e) {
      setRolling(false);
      say(e instanceof Error ? e.message : 'Couldn’t roll. Try again.', 'plain');
    }
  };

  const onEvent: Craps3DProps['onEvent'] = (e) => {
    const r = lastRoll.current;
    if (e.type === 'landed' && r) {
      world.current?.payout(
        r.results.map((x) => ({
          spot: x.bet as SpotId,
          outcome: x.outcome,
          to: (x.to ?? undefined) as SpotId | undefined,
          amount: x.profit > 0 ? x.profit : undefined,
        })),
      );
      world.current?.setPoint(r.point);
      const won = r.results.filter((x) => x.outcome === 'win').reduce((a, x) => a + x.profit, 0);
      const lost = r.results.filter((x) => x.outcome === 'lose').reduce((a, x) => a + x.stake, 0);
      const call = (rollBy.current ? `${rollBy.current}: ` : '') + callFor(r.d1, r.d2, r.pointBefore);
      const passed = r.dicePassed && r.shooterName ? ` · the dice go to ${r.shooterName.split(' ')[0]}` : '';
      const each = resultWords(r.results);
      const pushed = r.results.some((x) => x.outcome === 'push');
      const net = won - lost;
      const tone = net > 0 ? 'win' : net < 0 ? 'lose' : 'plain';
      setFlash({
        // A come-out that sets the point says so (Steve, Dec 2026: "make the
        // app say POINT 6"), unless it also won or lost something.
        big:
          net > 0
            ? `WIN +${net}`
            : net < 0
              ? `LOSE −${-net}`
              : r.pointBefore == null && r.point != null
                ? `POINT ${r.point}`
                : won > 0
                  ? 'EVEN'
                  : pushed || r.secondWindUsed
                    ? 'PUSH'
                    : r.results.length
                      ? 'NO DECISION'
                      : `${r.total}`,
        call,
        tone: net === 0 && r.pointBefore == null && r.point != null ? 'point' : tone,
        key: Date.now(),
      });
      say(
        (each.length ? `${call} · ${each.slice(0, 3).join(' · ')}${each.length > 3 ? ` · +${each.length - 3} more` : ''}` : call) +
          (r.secondWindUsed ? ' · Second wind saved your Pass Line' : '') +
          passed,
        tone,
      );
      // The crowd rides with the shooter: a cheer for the point made (or a
      // natural, or a big win of yours), a groan for a seven-out or craps.
      const madePoint = r.pointBefore != null && r.total === r.pointBefore;
      const natural = r.pointBefore == null && (r.total === 7 || r.total === 11);
      const crappedOut = r.pointBefore != null ? r.total === 7 : r.total === 2 || r.total === 3 || r.total === 12;
      if (madePoint || natural || won >= 50) world.current?.cheer();
      else if (crappedOut) world.current?.groan();
      if (won > 0) buzz('success');
      else if (lost > 0) buzz('warning');
      setLesson(explain(r.d1, r.d2, r.pointBefore, r.point));
      setS((cur) =>
        cur && {
          ...cur,
          chips: r.chips,
          onTable: r.onTable,
          table: r.table,
          point: r.point,
          net: r.net,
          streak: r.streak,
          recent: [[r.d1, r.d2] as [number, number], ...cur.recent].slice(0, 12),
          perks: { ...cur.perks, secondWindUsed: cur.perks.secondWindUsed || r.secondWindUsed },
        },
      );
    } else if (e.type === 'paid') {
      if (safety.current) clearTimeout(safety.current);
      if (r) world.current?.setStakes(r.table as Partial<Record<SpotId, number>>);
      setRolling(false);
      load();
    }
  };

  // Touches on the felt: a tap bets the spot, a hold takes it down, a flick
  // up the table rolls.
  const onDown = (e: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    const t = { x, y, t: Date.now(), held: false, timer: null as ReturnType<typeof setTimeout> | null };
    t.timer = setTimeout(() => {
      t.held = true;
      const spot = world.current?.pick(x, y, size.w, size.h);
      if (spot) takeOff(spot);
    }, 450);
    touch.current = t;
  };
  const onMove = (e: GestureResponderEvent) => {
    const t = touch.current;
    if (!t) return;
    const { locationX: x, locationY: y } = e.nativeEvent;
    if (Math.hypot(x - t.x, y - t.y) > 12 && t.timer) {
      clearTimeout(t.timer);
      t.timer = null;
    }
  };
  const onUp = (e: GestureResponderEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    if (t.timer) clearTimeout(t.timer);
    if (t.held || rolling) return;
    const { locationX: x, locationY: y } = e.nativeEvent;
    const dx = x - t.x;
    const dy = y - t.y;
    const ms = Math.max(1, Date.now() - t.t);
    if (dy < -60 && Math.abs(dy) > Math.abs(dx)) {
      if (s?.friendsTable && !s.friendsTable.isShooter) {
        say(`${s.friendsTable.shooter?.name.split(' ')[0] ?? 'The shooter'} has the dice`, 'plain');
        return;
      }
      const speed = Math.abs(dy) / ms; // points a ms
      void roll({ power: Math.max(0.2, Math.min(1, speed / 2)), angle: Math.max(-1, Math.min(1, dx / Math.abs(dy))) });
      return;
    }
    if (Math.hypot(dx, dy) < 12) {
      const spot = world.current?.pick(x, y, size.w, size.h);
      if (spot) placeOn(spot);
    }
  };

  // Not the shooter: chips go down now, and ride on the shooter's next roll.
  const putDown = async () => {
    if (!s || sending) return;
    const bets = (Object.entries(pending) as [BetId, number][]).filter(([, v]) => v > 0).map(([bet, amount]) => ({ bet, amount }));
    if (bets.length === 0 && take.length === 0) return;
    setSending(true);
    try {
      const r = await betCraps(challengeId, bets, take);
      setPending({});
      setTake([]);
      setS((cur) => cur && { ...cur, chips: r.chips, onTable: r.onTable, table: r.table, point: r.point });
      buzz('success');
      say(bets.length ? 'Your chips are down: they ride on the next roll' : 'Taken down', 'plain');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t put those down.', 'plain');
      load();
    } finally {
      setSending(false);
    }
  };

  const passDice = () => {
    Alert.alert('Pass the dice?', 'The next player shoots. Your bets stay on the table.', [
      { text: 'Keep them', style: 'cancel' },
      {
        text: 'Pass',
        onPress: async () => {
          try {
            const name = await passCrapsDice(challengeId);
            say(`The dice go to ${name.split(' ')[0]}`, 'plain');
            load();
          } catch (e) {
            say(e instanceof Error ? e.message : 'Couldn’t pass the dice.', 'plain');
          }
        },
      },
    ]);
  };

  const rebuy = async () => {
    try {
      const r = await rebuyCraps(challengeId);
      say(`+${r.added} chips from your Move points`, 'win');
      load();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t rebuy.', 'plain');
    }
  };

  if (!HAS_3D || !Three) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <View style={styles.update}>
          <Text style={styles.updateTitle}>Hound Craps is in 3D</Text>
          <Text style={styles.updateText}>A craps table with chips from your Move points: flick the dice and learn the table as you go. Update Hound to 1.3.0 to play.</Text>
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

  const point = s.point;
  const passStake = shown.pass ?? 0;
  const oddsOn = shown.pass_odds ?? 0;
  const oddsRoom = point != null && passStake > 0 && s.unlocked.includes('pass_odds') ? passStake * s.limits.oddsMult - oddsOn : 0;
  const canRoll = s.canPlay && onTableAfter > 0 && !rolling;
  const shooterFirst = ft?.shooter?.name.split(' ')[0] ?? 'The shooter';
  const myRoll = !ft || ft.isShooter;
  const passIn = ft?.passAt != null ? untilWords(ft.passAt - Date.now()) : null;
  const outOfChips = s.chips < (s.limits.min || 5) && (s.onTable ?? 0) === 0 && pendingTotal === 0;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} />
      <View style={styles.strip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stripBold} numberOfLines={1}>
            {inHand.toLocaleString()} chips <Text style={styles.small}>· {onTableAfter} on the table</Text>
          </Text>
          <Pressable onPress={() => setLevelsOpen(true)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Your table: what each level opens">
            <Text style={styles.link} numberOfLines={1}>
              {s.options.bets === 'any' ? 'Any bet · the whole table' : `Level ${s.level} · ${levelName(s.level)} ›`}
            </Text>
          </Pressable>
        </View>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>{s.place ? `${ordinal(s.place)} of ${s.players}` : `${s.players} playing`}</Text>
          <Text style={[styles.small, { color: s.net >= 0 ? colors.green : colors.amber }]}>
            {s.net >= 0 ? '+' : ''}
            {s.net.toLocaleString()} won
          </Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="craps" challengeId={challengeId} title="Hound Craps" refreshKey={s.net} />
      </View>
      {shared && ft && (
        <View style={styles.seats}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 6 }}>
            {ft.seats.map((x) => (
              <View key={x.userId} style={styles.seat}>
                <View>
                  <Avatar initials={x.initials} tint={x.isMe ? TINT_A : TINT_N} size={30} fontSize={11} iconId={x.iconId} />
                  {x.isShooter && <Text style={styles.dice}>🎲</Text>}
                </View>
                <Text style={styles.seatName} numberOfLines={1}>
                  {x.isMe ? 'You' : x.name.split(' ')[0]}
                </Text>
                <Text style={[styles.seatBet, x.against > 0 && x.with === 0 && { color: colors.amber }]} numberOfLines={1}>
                  {x.with > 0 && x.against > 0 ? `${x.with} · ${x.against}` : x.with > 0 ? `With ${x.with}` : x.against > 0 ? `Against ${x.against}` : x.onTable > 0 ? `${x.onTable} down` : '—'}
                </Text>
              </View>
            ))}
          </ScrollView>
          <Text style={styles.small} numberOfLines={2}>
            {ft.isShooter
              ? `Your roll${passIn ? ` · the dice pass in ${passIn}` : ''}`
              : `${shooterFirst} has the dice${passIn ? ` · passes in ${passIn}` : ''}. Ride with them (Pass) or against (Don’t Pass).`}
          </Text>
        </View>
      )}

      <View
        style={styles.table}
        onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        onStartShouldSetResponder={() => !howTo.open}
        onMoveShouldSetResponder={() => !howTo.open}
        onResponderGrant={onDown}
        onResponderMove={onMove}
        onResponderRelease={onUp}
      >
        {size.w > 0 && <Three ref={world} w={size.w} h={size.h} look={look} insets={{ top: 40, bottom: 8 }} onReady={() => setReady(true)} onEvent={onEvent} />}
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={styles.pill}>
            <Text style={styles.pillText}>{point == null ? 'Come-out roll' : `Point ${point}${s.streak > 0 ? ` · 🔥 ${s.streak}` : ''}`}</Text>
          </View>
          <View style={{ flex: 1 }} />
          {s.recent.slice(0, 5).map(([a, b], i) => (
            <View key={i} style={[styles.rollChip, i === 0 && { borderColor: '#f3b33d' }]}>
              <Text style={styles.rollText}>{a + b}</Text>
            </View>
          ))}
          {!howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ marginLeft: 6 }} />}
        </View>
        {flash && (
          <View style={styles.flashWrap} pointerEvents="none">
            <View style={[styles.flash, flash.tone === 'win' ? styles.flashWin : flash.tone === 'lose' ? styles.flashLose : flash.tone === 'point' ? styles.flashPoint : null]}>
              <Text style={styles.flashBig}>{flash.big}</Text>
              <Text style={styles.flashCall} numberOfLines={1}>
                {flash.call}
              </Text>
            </View>
          </View>
        )}
        {!ready && <ActivityIndicator style={StyleSheet.absoluteFill} color="#fff" />}
        {howTo.open && <HowToPlayCard guide={CRAPS_HOW_TO} onClose={howTo.close} />}
      </View>

      <View style={styles.under}>
        {/* Messages sit under the table, never over the felt (Steve, Dec 2026:
            the box covered the Pass Line and didn't go away). */}
        {banner ? (
          <Pressable onPress={() => setBanner(null)} style={[styles.banner, banner.tone === 'win' ? styles.bannerWin : banner.tone === 'lose' ? styles.bannerLose : null]}>
            <Text style={styles.bannerText} numberOfLines={2}>
              {banner.text}
            </Text>
          </Pressable>
        ) : s.options.training && (
          <Text style={styles.lesson} numberOfLines={3}>
            {lesson ??
              (!myRoll && point == null
                ? `${shooterFirst} is on the come-out. Pass Line rides with them (7 or 11 wins); Don’t Pass bets against (2 or 3 wins).`
                : point == null
                ? 'Come-out roll: put chips on the Pass Line. 7 or 11 wins, 2, 3 or 12 loses; any other number becomes the point.'
                : `The point is ${point}: roll it again before a 7. Back your Pass Line with Odds (${oddsPays(point)}).`)}
          </Text>
        )}
        <View style={styles.perks}>
          {s.perks.secondWind && (
            <View style={styles.perk}>
              <WindIcon size={13} color={colors.green} weight="bold" />
              <Text style={styles.perkText}>{s.perks.secondWindUsed ? 'Second wind used' : 'Second wind'}</Text>
            </View>
          )}
          {s.perks.highRoller && (
            <View style={styles.perk}>
              <TrendUpIcon size={13} color={colors.green} weight="bold" />
              <Text style={styles.perkText}>High roller</Text>
            </View>
          )}
          <View style={styles.perk}>
            <LightningIcon size={13} color={colors.accent} weight="fill" />
            <Text style={styles.perkText}>
              +{s.mpChips} from Move points{s.mpNext != null ? ` · ${s.mpNext.toLocaleString()} to +${s.mpChipsPer}` : ''}
            </Text>
          </View>
        </View>
        {oddsRoom > 0 && !rolling && (
          <View style={styles.oddsRow}>
            <Text style={styles.small}>Odds {oddsPays(point!)}</Text>
            {[1, 2, s.limits.oddsMult].filter((m, i, a) => a.indexOf(m) === i).map((m) => {
              const want = passStake * m - oddsOn;
              if (want <= 0) return null;
              return (
                <Pressable key={m} onPress={() => placeOn('pass_odds', want)} style={styles.oddsBtn} accessibilityRole="button">
                  <Text style={styles.oddsText}>
                    +{want} ({m}×)
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <View style={styles.chipsRow}>
          {CHIP_VALUES.map((v) => (
            <Pressable
              key={v}
              onPress={() => setChip(v)}
              style={[styles.chip, { backgroundColor: CHIP_COLOR[v] }, chip === v && styles.chipOn, v > inHand && { opacity: 0.35 }]}
              accessibilityRole="button"
              accessibilityLabel={`${v} chip`}
            >
              <Text style={styles.chipText}>{v}</Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          {(pendingTotal > 0 || take.length > 0) && !rolling && (
            <Pressable
              onPress={() => {
                setPending({});
                setTake([]);
              }}
              hitSlop={8}
            >
              <Text style={styles.link}>Clear</Text>
            </Pressable>
          )}
        </View>
        {pendingTotal === 0 && onTableAfter === 0 && !rolling && (
          <Text style={styles.small}>
            {guide === 'pass' ? 'Tap a chip, then the glowing Pass Line. Locked spots open in your next Craps games.' : 'Tap a chip, then a spot on the felt. Hold a spot to take a bet down.'}
          </Text>
        )}
      </View>

      <View style={styles.pinned}>
        {!s.canPlay ? (
          <Text style={styles.note}>{s.reason ?? (s.over ? 'Hound Craps is over.' : 'Hound Craps hasn’t started yet.')}</Text>
        ) : outOfChips ? (
          s.rebuysLeft > 0 ? (
            <Pressable onPress={rebuy} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>
                Rebuy {s.rebuyChips} chips · {s.rebuysLeft} left today
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.note}>Out of chips: every 1,000 Move points today buys {s.rebuyChips} more.</Text>
          )
        ) : !myRoll ? (
          <Pressable
            onPress={() => void putDown()}
            disabled={sending || rolling || (pendingTotal === 0 && take.length === 0)}
            style={[styles.button, (sending || rolling || (pendingTotal === 0 && take.length === 0)) && { opacity: 0.45 }]}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>
              {rolling ? `${shooterFirst} is rolling…` : pendingTotal > 0 ? `Put ${pendingTotal} down` : take.length > 0 ? 'Take it down' : `${shooterFirst}’s roll`}
            </Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => void roll(null)} disabled={!canRoll} style={[styles.button, !canRoll && { opacity: 0.45 }]} accessibilityRole="button">
            <Text style={styles.buttonText}>{rolling ? 'Rolling…' : pendingTotal > 0 ? `Roll 🎲 · ${pendingTotal} down` : 'Roll 🎲'}</Text>
          </Pressable>
        )}
        {s.canPlay && !outOfChips && myRoll && (
          <View style={styles.hintRow}>
            <Text style={styles.hint}>or flick the dice up the table</Text>
            {shared && !rolling && (
              <Pressable onPress={passDice} hitSlop={8} accessibilityRole="button">
                <Text style={styles.link}>Pass the dice</Text>
              </Pressable>
            )}
          </View>
        )}
        {s.canPlay && !outOfChips && !myRoll && <Text style={styles.hint}>Your chips ride on {shooterFirst}’s next roll</Text>}
      </View>

      <Modal visible={levelsOpen} transparent animationType="fade" onRequestClose={() => setLevelsOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setLevelsOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Your craps table</Text>
            <Text style={styles.small}>Each new Craps game you join opens the next level.{s.options.bets === 'any' ? ' This game is Any bet: everything is open.' : ''}</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {LEVELS.map((l) => {
                const open = s.options.bets === 'any' || l.level <= s.level;
                const isNext = s.options.bets !== 'any' && l.level === s.level + 1;
                return (
                  <View key={l.level} style={styles.levelRow}>
                    <View style={[styles.levelDot, open ? { backgroundColor: colors.green } : { backgroundColor: withAlpha(colors.text, 0.12) }]}>
                      {open ? <Text style={styles.levelNum}>{l.level}</Text> : <LockIcon size={13} color={withAlpha(colors.text, 0.6)} weight="fill" />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stripBold}>
                        {l.name}
                        {isNext ? <Text style={[styles.small, { color: colors.amber }]}> · your next Craps game</Text> : null}
                      </Text>
                      <Text style={styles.small}>{l.adds}</Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
            {s.options.bets !== 'any' &&
              (canOpen ? (
                <Pressable onPress={openTable} disabled={opening} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'center', paddingVertical: 4 }}>
                  <Text style={styles.link}>{opening ? 'Opening…' : 'Open the whole table for everyone'}</Text>
                </Pressable>
              ) : (
                <Text style={styles.small}>The game’s creator can open the whole table for everyone.</Text>
              ))}
            <Pressable onPress={() => setLevelsOpen(false)} style={styles.button}>
              <Text style={styles.buttonText}>Got it</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Header({ styles, colors, onBack }: { styles: Styles; colors: Palette; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Hound Craps</Text>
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
    strip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    link: { fontSize: 12.5, color: colors.accentActive, fontFamily: font.headingSemibold },
    note: { fontSize: 13.5, color: withAlpha(colors.text, 0.8), textAlign: 'center' },
    hint: { fontSize: 11.5, color: withAlpha(colors.text, 0.5), textAlign: 'center' },
    hintRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14 },
    seats: { marginHorizontal: 12, marginTop: 6, gap: 4 },
    seat: { alignItems: 'center', width: 56, gap: 1 },
    dice: { position: 'absolute', right: -8, top: -6, fontSize: 14 },
    seatName: { fontSize: 11.5, fontFamily: font.headingSemibold, color: colors.text },
    seatBet: { fontSize: 10.5, color: colors.green },
    table: { flex: 1, marginTop: 8, overflow: 'hidden', backgroundColor: '#140f1c' },
    topRow: { position: 'absolute', top: 8, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
    pill: { backgroundColor: 'rgba(18,20,32,0.85)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    pillText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 12.5 },
    rollChip: { minWidth: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(18,20,32,0.85)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    rollText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 12 },
    banner: { alignItems: 'center', backgroundColor: 'rgba(18,20,32,0.92)', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)' },
    bannerWin: { borderColor: '#7fd39b' },
    flashWrap: { position: 'absolute', left: 0, right: 0, top: '22%', alignItems: 'center' },
    flash: { alignItems: 'center', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 18, backgroundColor: 'rgba(18,20,32,0.88)', borderWidth: 2.5, borderColor: 'rgba(255,255,255,0.35)' },
    flashWin: { backgroundColor: 'rgba(28,120,70,0.92)', borderColor: '#7fd39b' },
    // The puck's colours: the point is set, nothing won or lost yet.
    flashPoint: { backgroundColor: 'rgba(18,20,32,0.92)', borderColor: '#f3b33d' },
    flashLose: { backgroundColor: 'rgba(150,40,40,0.92)', borderColor: '#f08a8a' },
    flashBig: { color: '#fff', fontFamily: font.heading, fontSize: 34, letterSpacing: 1 },
    flashCall: { color: 'rgba(255,255,255,0.9)', fontFamily: font.headingSemibold, fontSize: 14 },
    bannerLose: { borderColor: '#e06c6c' },
    bannerText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14.5, textAlign: 'center' },
    under: { paddingHorizontal: 14, paddingTop: 8, gap: 7 },
    lesson: { fontSize: 13, lineHeight: 18, color: colors.text, backgroundColor: withAlpha(colors.green, 0.12), borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
    perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    perk: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: withAlpha(colors.text, 0.07) },
    perkText: { fontSize: 11.5, color: colors.text },
    oddsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    oddsBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: withAlpha(colors.green, 0.18), borderWidth: 1, borderColor: colors.green },
    oddsText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    chip: { width: 44, height: 44, borderRadius: 22, borderWidth: 2.5, borderStyle: 'dashed', borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    chipOn: { transform: [{ scale: 1.12 }], borderStyle: 'solid', borderColor: '#f3b33d' },
    chipText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
    pinned: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6, gap: 4 },
    button: { minHeight: 50, borderRadius: 14, backgroundColor: '#f08a24', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    buttonText: { color: '#1b1d29', fontFamily: font.headingSemibold, fontSize: 16 },
    update: { padding: 24, gap: 12 },
    updateTitle: { fontFamily: font.headingSemibold, fontSize: 20, color: colors.text },
    updateText: { fontSize: 14, lineHeight: 20, color: withAlpha(colors.text, 0.75) },
    scrim: { flex: 1, backgroundColor: 'rgba(10,12,20,0.6)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 10 },
    sheetTitle: { fontFamily: font.headingSemibold, fontSize: 19, color: colors.text },
    levelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    levelDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    levelNum: { color: '#1b1d29', fontFamily: font.headingSemibold, fontSize: 13 },
  });
}
