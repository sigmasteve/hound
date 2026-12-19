import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import type { NeedsRow } from '../home/NeedsYouCard';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { cachedPairs, firstName, getPairs, onPairs, pairLine, type PairState } from '../pairs/pairsApi';
import { cachedRaceState, getRaceState, onRaceState, type RaceState } from '../train/trainApi';
import { todayTraining } from '../train/trainView';
import { onAppSynced } from '../challenges/appSync';
import type { Yard3DProps } from './Yard3D';
import { yardTimeNow, type YardFacts, type YardKey, type YardWorld } from './yardWorld';
import { getYardLast, noteTodayYard, setYardLast } from './todayView';

// Today as your hound's yard (0441; the design canvas's Yard1-4). Your day is a
// glass bar over the sky; the Move board, Your games and Your hound are things
// in the yard (a scoreboard on the fence, a hoop on the house, the doghouse and
// the hound), with a friend's dog at the gate for a pair streak and running
// shoes on the patio on a training day. Each has a label (Steve: "Labels always
// on start"). A tap moves the camera to the thing and opens it (onOpen; the
// screen shows that section in a sheet, or its screen). Under the yard is one
// action, the most urgent thing (Steve: "I like the one action under the yard"):
// what needs you first (a friend request, a pair request: "Urgent items ... can
// take precedent"), then turns waiting and today's training run (both go away
// tonight, so they beat a habit), else the last thing tapped today ("The last
// thing clicked can stay default for the rest of the day"), else a pair
// streak's turn, a hungry hound, the Move board.
//
// Only on a 3D build: the world is loaded by a lazy require behind HAS_3D.

let Yard3DView: React.ComponentType<Yard3DProps> | null = null;

export interface YardRing {
  label: string;
  frac: number;
  color: string;
  big: string;
  small: string;
}

export interface TodayYardProps {
  look: HoundLook;
  name: string;
  mood: string | null;
  hungry: boolean;
  rings: YardRing[];
  goalsLine: string;
  place: number | null;
  people: number | null;
  leagueName: string | null;
  leagueColor: string | null;
  turns: number;
  running: number;
  nextGame: string | null;
  needs: NeedsRow[];
  // Open a thing: the screen shows its section (day, games, hound, board) or
  // its screen (pair, train). null: it's closed, back to the yard.
  focused: YardKey | null;
  onOpen: (key: YardKey) => void;
  onPlayTurns: () => void;
  onRecord: () => void;
  onMoreNeeds: () => void;
}

type Action = { key: string; title: string; sub?: string | null; label: string; onPress: () => void };

export function TodayYard(p: TodayYardProps) {
  const { colors, mode } = useTheme();
  const { width } = useWindowDimensions();
  const w = width - 32;
  const h = Math.round(w * 1.12);
  const world = useRef<YardWorld | null>(null);
  const [labels, setLabels] = useState<Partial<Record<Exclude<YardKey, 'day'>, { x: number; y: number }>>>({});
  const [pairs, setPairs] = useState<PairState | null>(cachedPairs());
  const [race, setRace] = useState<RaceState | null>(cachedRaceState());
  const [last, setLast] = useState<string | null>(null);
  const [time, setTime] = useState(yardTimeNow());

  useEffect(() => {
    const load = () => {
      getPairs().catch(() => {});
      getRaceState().catch(() => {});
    };
    load();
    getYardLast().then(setLast);
    noteTodayYard('open');
    const off1 = onPairs(setPairs);
    const off2 = onRaceState(setRace);
    const off3 = onAppSynced(load);
    const tick = setInterval(() => setTime(yardTimeNow()), 60_000);
    return () => {
      off1();
      off2();
      off3();
      clearInterval(tick);
    };
  }, []);

  const pair = (pairs?.pairs ?? []).find((x) => x.status === 'active') ?? null;
  const pairTurn = (pairs?.pairs ?? []).find((x) => x.status === 'active' && x.them.done && !x.me.done) ?? null;
  const t = todayTraining(race);
  const run = t?.today && !t.today.done && t.today.kind !== 'strength' && t.plan.status === 'active' ? t.today : null;

  const facts: YardFacts = useMemo(
    () => ({
      name: p.name,
      look: p.look,
      place: p.place,
      people: p.people,
      pennant: p.leagueColor,
      turns: p.turns,
      pair: !!pair,
      train: !!run,
      time,
    }),
    [p.name, p.look, p.place, p.people, p.leagueColor, p.turns, pair, run, time],
  );

  // The labels follow the camera while it rests; hidden while it moves.
  useEffect(() => {
    const id = setInterval(() => {
      const wd = world.current;
      if (!wd) return;
      if (wd.moving() || p.focused) {
        setLabels((l) => (Object.keys(l).length ? {} : l));
        return;
      }
      const next: typeof labels = {};
      for (const k of ['board', 'games', 'hound', 'pair', 'train'] as const) {
        const at = wd.screenOf(k);
        if (at) next[k] = at;
      }
      setLabels((l) => (JSON.stringify(l) === JSON.stringify(next) ? l : next));
    }, 250);
    return () => clearInterval(id);
  }, [p.focused]);

  useEffect(() => {
    world.current?.focus(p.focused);
  }, [p.focused]);

  if (!Yard3DView) Yard3DView = require('./Yard3D').Yard3D as React.ComponentType<Yard3DProps>;
  const View3D = Yard3DView;

  const open = (key: YardKey) => {
    noteTodayYard(`tap_${key}`);
    setYardLast(key);
    setLast(key);
    p.onOpen(key);
  };
  const tap = (e: GestureResponderEvent) => {
    const k = world.current?.pick(e.nativeEvent.locationX, e.nativeEvent.locationY);
    if (k) open(k);
  };

  // The scoreboard shows the place, so its label names the board (and league);
  // the turn count is in the games label's line, in red, not a badge that clips.
  const text: Record<Exclude<YardKey, 'day'>, { kicker: string; line: string; hot?: boolean }> = {
    board: { kicker: 'MOVE BOARD', line: p.leagueName ? `${p.leagueName} league` : 'Today' },
    games: { kicker: 'YOUR GAMES', line: p.turns ? `${p.turns} ${p.turns === 1 ? 'turn' : 'turns'} waiting` : `${p.running} running`, hot: p.turns > 0 },
    hound: { kicker: 'YOUR HOUND', line: p.mood ? `${p.name} · ${p.mood}` : p.name },
    pair: { kicker: 'PAIR STREAK', line: pair ? `${firstName(pair.friend.name)} · 🔥 ${pair.streak}` : '' },
    train: { kicker: 'TRAINING', line: run ? run.title : '' },
  };
  const kickerColor: Record<Exclude<YardKey, 'day'>, string> = {
    board: p.leagueColor ?? '#3b6fd8',
    games: '#7a5cc7',
    hound: '#a87822',
    pair: '#2c8a5c',
    train: ACT_ORANGE,
  };

  // The one action.
  const action: Action | null = (() => {
    const n = p.needs[0];
    if (n) {
      return {
        key: 'needs',
        title: n.title,
        sub: p.needs.length > 1 ? `+${p.needs.length - 1} more waiting` : n.sub,
        label: n.label,
        onPress: n.onPress,
      };
    }
    const cand = (k: string, forced: boolean): Action | null => {
      if (k === 'games') {
        if (p.turns > 0)
          return { key: k, title: p.turns === 1 ? '1 turn waiting' : `${p.turns} turns waiting`, sub: p.nextGame, label: 'Play your turns', onPress: p.onPlayTurns };
        return forced ? { key: k, title: `${p.running} games running`, label: 'Open', onPress: () => open('games') } : null;
      }
      if (k === 'train' && run) return { key: k, title: `Today: ${run.title}`, sub: 'Your training run', label: 'Start', onPress: p.onRecord };
      if (k === 'pair' && (pairTurn || (forced && pair))) {
        const x = pairTurn ?? pair!;
        return { key: k, title: pairLine(x), sub: `Pair streak with ${firstName(x.friend.name)} · 🔥 ${x.streak}`, label: 'Record a walk', onPress: p.onRecord };
      }
      if (k === 'hound' && (p.hungry || forced))
        return { key: k, title: p.hungry ? `${p.name} is hungry` : `Visit ${p.name}`, sub: 'Feed, play and dress up in the Kennel', label: 'The Kennel', onPress: () => open('hound') };
      if (k === 'board' && p.place && p.people)
        return { key: k, title: `#${p.place} of ${p.people} on the Move board`, sub: p.leagueName ? `${p.leagueName} league` : null, label: 'See it', onPress: () => open('board') };
      if (k === 'day' && forced) return { key: k, title: p.goalsLine, label: 'Your day', onPress: () => open('day') };
      return null;
    };
    // Something that goes away tonight comes before the last thing tapped.
    for (const k of ['games', 'train']) {
      const a = cand(k, false);
      if (a) return a;
    }
    if (last) {
      const a = cand(last, true);
      if (a) return a;
    }
    for (const k of ['pair', 'hound', 'board']) {
      const a = cand(k, false);
      if (a) return a;
    }
    return null;
  })();

  const glass = mode === 'dark' || time === 'night' ? 'rgba(18,20,30,0.6)' : 'rgba(255,255,255,0.78)';
  const ink = mode === 'dark' || time === 'night' ? '#ffffff' : '#1c1e2b';
  const sub = mode === 'dark' || time === 'night' ? '#d6d8e4' : '#5c6072';

  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.box, { width: w, height: h }]}>
        <View3D w={w} h={h} facts={facts} onWorld={(x) => (world.current = x)} />
        <Pressable style={StyleSheet.absoluteFill} onPress={tap} accessibilityRole="button" accessibilityLabel="Your hound's yard. Tap something in it to open it" />
        {(Object.keys(labels) as Exclude<YardKey, 'day'>[]).map((k) => {
          const at = labels[k]!;
          const tx = text[k];
          if (!tx.line) return null;
          return (
            <Pressable
              key={k}
              onPress={() => open(k)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`${tx.kicker}: ${tx.line}. Open`}
              style={[styles.tag, { left: Math.max(6, Math.min(w - TAG_W - 6, at.x - TAG_W / 2)), top: Math.max(64, at.y - TAG_H - 8), backgroundColor: glass }]}
            >
              <Text style={[styles.kicker, { color: kickerColor[k] }]} numberOfLines={1}>
                {tx.kicker}
              </Text>
              <Text style={[styles.line, { color: tx.hot ? '#e5484d' : ink }]} numberOfLines={1}>
                {tx.line}
              </Text>
              {/* A pointer down to the thing it names. */}
              <View
                style={[
                  styles.pointer,
                  { borderTopColor: glass, left: Math.max(8, Math.min(TAG_W - 20, at.x - Math.max(6, Math.min(w - TAG_W - 6, at.x - TAG_W / 2)) - 6)) },
                ]}
              />
            </Pressable>
          );
        })}
        {/* Your day, over the sky. */}
        <Pressable
          onPress={() => open('day')}
          style={[styles.hud, { backgroundColor: glass }]}
          accessibilityRole="button"
          accessibilityLabel={`Your day: ${p.goalsLine}. ${p.rings.map((r) => `${r.big} ${r.small}`).join(', ')}. Open`}
        >
          {p.rings.map((r, i) => (
            <View key={i} style={styles.hudItem}>
              <Ring frac={r.frac} color={r.color} track={withAlpha(ink, 0.15)} />
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.hudLabel, { color: r.color }]} numberOfLines={1}>
                  {r.label}
                </Text>
                <Text style={[styles.hudBig, { color: ink }]} numberOfLines={1}>
                  {r.big}
                </Text>
                <Text style={[styles.hudSmall, { color: sub }]} numberOfLines={1}>
                  {r.small}
                </Text>
              </View>
            </View>
          ))}
        </Pressable>
      </View>
      {action ? (
        <View style={[styles.action, { backgroundColor: colors.surface }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actTitle, { color: colors.text }]} numberOfLines={2}>
              {action.title}
            </Text>
            {action.sub ? (
              <Pressable onPress={action.key === 'needs' && p.needs.length > 1 ? p.onMoreNeeds : undefined} disabled={!(action.key === 'needs' && p.needs.length > 1)}>
                <Text style={[styles.actSub, { color: withAlpha(colors.text, 0.6) }]} numberOfLines={1}>
                  {action.sub}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => {
              noteTodayYard(`action_${action.key}`);
              action.onPress();
            }}
            style={styles.actBtn}
            accessibilityRole="button"
            accessibilityLabel={`${action.label}: ${action.title}`}
          >
            <Text style={styles.actBtnText}>{action.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Ring({ frac, color, track }: { frac: number; color: string; track: string }) {
  const s = 32;
  const sw = 4.5;
  const r = (s - sw) / 2;
  const L = 2 * Math.PI * r;
  return (
    <Svg width={s} height={s}>
      <Circle cx={s / 2} cy={s / 2} r={r} stroke={track} strokeWidth={sw} fill="none" />
      <Circle
        cx={s / 2}
        cy={s / 2}
        r={r}
        stroke={color}
        strokeWidth={sw}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${Math.max(0.001, Math.min(1, frac)) * L} ${L}`}
        transform={`rotate(-90 ${s / 2} ${s / 2})`}
      />
    </Svg>
  );
}

const TAG_W = 116;
const TAG_H = 38;

const styles = StyleSheet.create({
  box: { borderRadius: 22, overflow: 'hidden', alignSelf: 'center' },
  hud: { position: 'absolute', left: 10, right: 10, top: 10, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  hudItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  hudBig: { fontSize: 13.5, fontFamily: font.headingSemibold },
  hudSmall: { fontSize: 11, fontFamily: font.body },
  tag: { position: 'absolute', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, width: TAG_W, height: TAG_H, justifyContent: 'center' },
  pointer: { position: 'absolute', bottom: -6, width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 6, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  hudLabel: { fontSize: 9, letterSpacing: 0.7, fontFamily: font.headingSemibold },
  kicker: { fontSize: 9.5, letterSpacing: 0.8, fontFamily: font.headingSemibold },
  line: { fontSize: 12.5, fontFamily: font.headingSemibold },
  action: { marginHorizontal: 0, borderRadius: 18, padding: 12, paddingLeft: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  actTitle: { fontSize: 14.5, fontFamily: font.headingSemibold },
  actSub: { fontSize: 12.5, fontFamily: font.body },
  actBtn: { backgroundColor: ACT_ORANGE, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  actBtnText: { color: '#fff', fontSize: 13.5, fontFamily: font.headingSemibold },
});
