import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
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
import { buyGolden, finishRun, getFetchState, noteFetch, startRun, spendGear, type FetchState } from './fetchApi';
import { GEAR, GEAR_SAYS, type GearKey } from './gear';
import { houndLookOf } from './houndLook';
import { fetchScore, meterMultiplier } from './score';
import type { FetchTrail3DProps, TrailHandle } from './FetchTrail3D';
import type { TrailEvent } from './trailWorld';

// Fetch Trail (0325; Steve, Dec 2026; mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9):
// your hound runs a trail in 3D, as often as you like. Swipe left or right
// to change lanes (or tilt the phone), swipe up or tap to jump. Today's
// Move points fill the gear bag (tap one mid-run); a crash offers a Golden
// Bone to keep running, bought with Bones on the spot, with the Bones packs
// one tap away; today's board shows each run's Golden Bones. On staging
// and 1.3.0 builds (the 3D modules, loaded by a lazy require).

type Phase = 'ready' | 'running' | 'down' | 'over';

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

function GoldenBone({ size = 30 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.6} viewBox="0 0 34 20">
      <Path d="M7 4a4 4 0 1 1 3 5h14a4 4 0 1 1 3-5 4 4 0 1 1-3 11H10a4 4 0 1 1-3-11z" fill="#ffd24a" stroke="#a87a12" strokeWidth={1.5} />
    </Svg>
  );
}

export function FetchTrailScreen({ onBack, onOpenShop }: { onBack: () => void; onOpenShop: () => void }) {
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
  const [active, setActive] = useState<Partial<Record<GearKey, boolean>>>({});
  const [message, setMessage] = useState({ text: 'Tap Start · run as often as you like', good: false });
  const [packs, setPacks] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [busy, setBusy] = useState(false);
  const trailRef = useRef<TrailHandle>(null);
  const run = useRef<string | null>(null);
  const live = useRef({ phase, meters: 0, treats: 0, crash: 'log' as 'log' | 'bush' });
  live.current.phase = phase;

  const load = useCallback(() => {
    getFetchState()
      .then(setSt)
      .catch(() => setSt(null));
  }, []);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // Leaving mid-run ends it where it stood.
  useEffect(
    () => () => {
      if (run.current && (live.current.phase === 'running' || live.current.phase === 'down')) finishRun(run.current, live.current.meters, live.current.treats, 'quit').catch(() => {});
    },
    [],
  );

  // Tilt to steer: right edge down for the right lane.
  useEffect(() => {
    if (!tilt) return;
    let sub: { remove: () => void } | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Accelerometer } = require('expo-sensors');
      Accelerometer.setUpdateInterval(80);
      sub = Accelerometer.addListener((a: { x: number }) => {
        const x = Platform.OS === 'android' ? -a.x : a.x;
        trailRef.current?.setLane(x > 0.22 ? 1 : x < -0.22 ? -1 : 0);
      });
    } catch {
      setTilt(false);
    }
    return () => sub?.remove();
  }, [tilt]);

  const say = (t: string, good = false) => setMessage({ text: t, good });

  const onEvent = useCallback((e: TrailEvent) => {
    if (e.type === 'meters') {
      live.current.meters = e.m;
      setMeters(e.m);
    } else if (e.type === 'treat') {
      live.current.treats += e.n;
      setTreats(live.current.treats);
      if (e.n > 1) say('Fetched the stick! +5 treats', true);
    } else if (e.type === 'boardLost') say('Board knocked off, still running!', true);
    else if (e.type === 'gearDone') setActive((a) => ({ ...a, [e.key]: false }));
    else if (e.type === 'crash') {
      live.current.crash = e.kind;
      setActive({});
      setPhase('down');
      say(e.kind === 'log' ? 'Tripped on a log!' : 'Into the bushes!');
    }
  }, []);

  const start = async () => {
    if (busy || !st) return;
    setBusy(true);
    try {
      run.current = await startRun();
      live.current = { phase: 'running', meters: 0, treats: 0, crash: 'log' };
      setMeters(0);
      setTreats(0);
      setGolden(0);
      setActive({});
      trailRef.current?.start();
      setPhase('running');
      say(`${kennel?.name ?? 'Your hound'} is off!`, true);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t start a run.');
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    const id = run.current;
    setPhase('over');
    if (!id) return;
    run.current = null;
    try {
      const r = await finishRun(id, live.current.meters, live.current.treats, live.current.crash);
      say(`${live.current.crash === 'log' ? 'Tripped on a log' : 'Into the bushes'} · ${r.score.toLocaleString()} points${r.newBest ? ', a new best!' : ''}`, r.newBest);
    } catch {
      say(`${fetchScore(live.current.meters, live.current.treats).toLocaleString()} points`);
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
      say(`Golden Bone! Keep going (${r.golden} of ${prices.length})`, true);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Couldn’t use a Golden Bone.');
    } finally {
      setBusy(false);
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
  const trailH = Math.min(500, Math.round(height * 0.52));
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
            <Text style={styles.muted}>
              Best today {(st?.best?.score ?? 0).toLocaleString()} · {currencyName}: {(st?.bones ?? 0).toLocaleString()}
            </Text>
          </View>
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
        </View>
      </View>

      <View style={{ width, height: trailH }}>
        {st === undefined ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 80 }} />
        ) : (
          <View3D ref={trailRef} w={width} h={trailH} look={look} looks={st?.equipped ?? { board: 'board_classic', rocket: 'rocket_classic', trail: 'trail_woodland', extra: null }} onEvent={onEvent} />
        )}
        <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />
        <View style={styles.msgWrap} pointerEvents="none">
          <Text style={[styles.msg, message.good && { color: '#ffd24a' }]}>{message.text}</Text>
        </View>
        <Pressable onPress={() => setTilt((t) => !t)} style={styles.tilt} accessibilityRole="button" accessibilityLabel={tilt ? 'Tilt to steer is on. Turn off' : 'Steer by tilting the phone'}>
          <Text style={styles.tiltText}>{tilt ? 'Tilt: on' : 'Tilt: off'}</Text>
        </Pressable>

        {phase === 'down' && (
          <View style={styles.card}>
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
            <View style={styles.twoCol}>
              <Button label={`Get more ${currencyName}`} variant="secondary" small onPress={openPacks} style={{ flex: 1 }} />
              <Button label="End run" variant="ghost" small onPress={end} style={{ flex: 1 }} />
            </View>
          </View>
        )}

        {phase === 'over' && st && st.board.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Today’s runs</Text>
            {st.board.slice(0, 6).map((r, i) => (
              <View key={r.userId} style={styles.boardRow}>
                <Text style={[styles.rank]}>{i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.boardName, r.me && { color: '#ffd24a', fontFamily: font.headingSemibold }]} numberOfLines={1}>
                    {r.me ? 'You' : r.name}
                  </Text>
                  <Text style={styles.boardSub}>
                    {r.meters.toLocaleString()} m · {r.treats} treats
                  </Text>
                </View>
                {r.golden > 0 && (
                  <View style={styles.rowGap}>
                    <GoldenBone size={20} />
                    <Text style={styles.goldCount}>×{r.golden}</Text>
                  </View>
                )}
                <Text style={styles.boardM}>{r.score.toLocaleString()}</Text>
              </View>
            ))}
            <Text style={styles.cardSub}>Score: your meters, worth more as the trail speeds up (×1, up to ×3 at 2 km), plus 5 a treat. Golden Bones a run used are beside it.</Text>
          </View>
        )}
      </View>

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
                style={[styles.gear, { borderColor: on ? '#ffd24a' : phase === 'running' && n > 0 ? colors.accent : withAlpha(colors.text, 0.12) }]}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}: ${n} left`}
              >
                <Text style={[styles.gearName, n === 0 && !on && { color: withAlpha(colors.text, 0.45) }]}>{on ? `${g.name} · on` : `${g.name} ×${n}`}</Text>
                <Text style={styles.gearEarn}>{n > 0 || on ? g.earn(c?.per ?? 0) : 'Move more for another'}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={onOpenShop} style={styles.shopRow} accessibilityRole="button">
          <Text style={styles.shopText}>Trail shop · boards, rockets, trails</Text>
          <Text style={styles.shopGo}>›</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.pinned}>
        {phase === 'running' || phase === 'down' ? (
          <View style={styles.hint}>
            <Text style={styles.muted}>Swipe to change lanes · swipe up or tap to jump</Text>
          </View>
        ) : (
          <Button label={phase === 'ready' ? 'Start run' : 'Run again'} variant="primary" onPress={start} disabled={busy || !st || st.enabled === false} />
        )}
      </View>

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

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
    titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    muted: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    stat: { alignItems: 'flex-end' },
    statLabel: { fontSize: 11, fontFamily: font.headingSemibold, letterSpacing: 1, color: withAlpha(colors.text, 0.6) },
    statValue: { fontSize: 20, fontFamily: font.heading, color: colors.text },
    msgWrap: { position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' },
    msg: { backgroundColor: 'rgba(11,10,20,0.72)', color: '#ffffff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7, overflow: 'hidden', fontSize: 15, fontFamily: font.headingSemibold },
    tilt: { position: 'absolute', right: 10, bottom: 10, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(11,10,20,0.72)', justifyContent: 'center' },
    tiltText: { color: '#f2f1f8', fontSize: 13, fontFamily: font.headingSemibold },
    card: { position: 'absolute', left: 16, right: 16, bottom: 56, backgroundColor: 'rgba(20,20,32,0.96)', borderColor: '#ffd24a', borderWidth: 2, borderRadius: 16, padding: 14, gap: 10 },
    cardTitle: { color: '#f2f1f8', fontSize: 16, fontFamily: font.headingSemibold, flexShrink: 1 },
    cardSub: { color: '#c9c5e6', fontSize: 12.5 },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    twoCol: { flexDirection: 'row', gap: 8 },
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
    pinned: { paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 },
    hint: { minHeight: 50, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, gap: 10, paddingBottom: 28 },
  });
}
