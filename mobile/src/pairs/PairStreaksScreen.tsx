import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { PactCard } from '../pacts/PactCard';
import { usePact } from '../pacts/pactApi';
import Svg, { Circle } from 'react-native-svg';
import { ChatCircleIcon, CheckIcon, FireIcon, PersonSimpleWalkIcon, PlusIcon, SnowflakeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import { getSocialFriends } from '../together/socialApi';
import {
  endPair,
  firstName,
  fmt,
  getPairMatches,
  getPairs,
  goalLine,
  invitePair,
  isTurn,
  kShort,
  matchLine,
  notePairMatch,
  pairLine,
  pct,
  respondPair,
  type Pair,
  type PairGoal,
  type PairMatchFriend,
  type PairMatches,
  type PairState,
  weekday,
} from './pairsApi';

// Pair streaks (0439; Back1-Back2 on the design canvas): your pairs, each
// with both of you as rings and the streak, "Sam's done. Your turn" when it's
// on you, and a freeze a week each; the ones you've been asked into; and
// Start one: a friend and a goal you both hit each day (each your own Move
// goal, one number, or a fast on plan).
//
// Fair match (0452; FM1-FM3 on the design canvas; Steve: consistency first,
// Move points the tie-break): the friend who hits their goal on as many of
// the last 7 days as you do is suggested on top ("Good match for you", Next
// match through the top 3), the friend list puts matches first with each
// one's week as dots, and "the same number" offers the highest both passed
// on most days.

type GoalOption = { kind: PairGoal; number?: number; label: string; sub: string };

const GOALS: GoalOption[] = [
  { kind: 'own', label: 'Both hit our own Move goal', sub: 'Fair for different levels: each your own daily goal.' },
  { kind: 'number', number: 5000, label: 'Both reach 5,000 Move points', sub: 'One number for both of you.' },
  { kind: 'number', number: 10000, label: 'Both reach 10,000 Move points', sub: 'One number for both of you.' },
  { kind: 'fast', label: 'Both finish a fast on plan', sub: 'A fasting pair: each finishes their fast.' },
];

const goalKey = (g: { kind: PairGoal; number?: number }) => `${g.kind}:${g.number ?? ''}`;

// The goals for a friend: the usual four, with "the same number" both of you
// passed on most days of the last week added (or marked) when there is one.
function goalsFor(m: PairMatchFriend | null): { goals: GoalOption[]; suggested: string | null } {
  const n = m?.number;
  if (!n) return { goals: GOALS, suggested: null };
  const sub = `Suggested: you each passed it on ${n.days} of the last 7 days`;
  const at = GOALS.findIndex((g) => g.kind === 'number' && g.number === n.number);
  if (at >= 0) return { goals: GOALS.map((g, i) => (i === at ? { ...g, sub } : g)), suggested: goalKey(GOALS[at]) };
  const opt: GoalOption = { kind: 'number', number: n.number, label: `Both reach ${fmt(n.number)} Move points`, sub };
  return { goals: [GOALS[0], opt, ...GOALS.slice(1)], suggested: goalKey(opt) };
}

// A week as 7 dots, oldest first: filled on a day the goal was hit.
export function WeekDots({ days, color, size = 9 }: { days: boolean[]; color: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`${days.filter(Boolean).length} of the last ${days.length} days`}>
      {days.map((d, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: d ? color : colors.divider }} />
      ))}
    </View>
  );
}

const addDay = (day: string | null) => {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

export function PairRing({ initials, frac, done, color, size = 52 }: { initials: string; frac: number; done: boolean; color: string; size?: number }) {
  const { colors } = useTheme();
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.divider} strokeWidth={5} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * Math.max(0, Math.min(1, frac))} ${c}`}
        />
      </Svg>
      <View style={{ position: 'absolute', inset: 9, borderRadius: size, backgroundColor: withAlpha(color, 0.22), alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: size * 0.28, fontFamily: font.headingSemibold, color: colors.text }}>{initials}</Text>
      </View>
      {done && (
        <View style={{ position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: '#5fd39a', alignItems: 'center', justifyContent: 'center' }}>
          <CheckIcon size={11} color="#0d2416" weight="bold" />
        </View>
      )}
    </View>
  );
}

export function PairStreaksScreen({
  friendId,
  onBack,
  onRecord,
  onChat,
}: {
  friendId?: string;
  onBack: () => void;
  onRecord: () => void;
  onChat: (friendId: string) => void;
}) {
  const { colors, mode, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const green = sectionColor('day', mode);
  const [state, setState] = useState<PairState | null | undefined>(undefined);
  // A pact on now (0519): its card on top, and the ask says pact.
  const { pact, reload: reloadPact } = usePact();
  const [picking, setPicking] = useState(false);
  const [friend, setFriend] = useState<{ id: string; name: string } | null>(null);
  const [goal, setGoal] = useState(goalKey(GOALS[0]));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [matches, setMatches] = useState<PairMatches | null | undefined>(undefined);
  const [matchAt, setMatchAt] = useState(0);
  // Picked from a match (the card or the list's matches): the ask says so.
  const [fromMatch, setFromMatch] = useState(false);
  const scroller = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    let st: PairState | null = null;
    try {
      st = await getPairs();
      setState(st);
    } catch {
      setState((s) => (s === undefined ? null : s));
    }
    try {
      setMatches(await getPairMatches());
    } catch {
      // A server before 0452: the plain friend list, no matches.
      const taken = new Set((st ? [...st.pairs, ...st.invites] : []).map((x) => x.friend.id));
      getSocialFriends()
        .then((fs) =>
          setMatches({
            me: { days: [], hits: 0, avg: 0 },
            friends: fs.map((f) => ({
              id: f.id,
              name: f.name,
              initials: f.name.slice(0, 1).toUpperCase(),
              days: [],
              hits: 0,
              avg: f.total,
              paired: taken.has(f.id),
              moved: true,
              match: false,
              close: false,
              number: null,
            })),
          }),
        )
        .catch(() => setMatches((m) => (m === undefined ? null : m)));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      reloadPact();
    }, [load, reloadPact]),
  );
  const friends = matches ? matches.friends : null;
  const top = useMemo(() => (friends ?? []).filter((f) => f.match), [friends]);
  const shownMatch = top.length ? top[matchAt % top.length] : null;
  // Opened from a friend: start with them picked.
  useEffect(() => {
    if (!friendId || friend || !friends) return;
    const f = friends.find((x) => x.id === friendId);
    if (f) setFriend({ id: f.id, name: f.name });
  }, [friendId, friend, friends]);

  const picked = useMemo(() => (friend && friends ? friends.find((f) => f.id === friend.id) ?? null : null), [friend, friends]);
  const { goals, suggested } = useMemo(() => goalsFor(picked), [picked]);
  const choose = (f: PairMatchFriend, viaMatch: boolean) => {
    setFriend({ id: f.id, name: f.name });
    setFromMatch(viaMatch);
    setGoal(goalsFor(f).suggested ?? goalKey(GOALS[0]));
    setErr(null);
  };

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const ask = async () => {
    if (!friend) return setErr('Pick a friend first.');
    setErr(null);
    setBusy(true);
    try {
      const g = goals.find((x) => goalKey(x) === goal) ?? goals[0];
      await invitePair(friend.id, g.kind, g.number, fromMatch && !!picked?.match);
      Alert.alert('Asked!', `${firstName(friend.name)} gets a push. Your streak starts the day they say yes.`);
      setFriend(null);
      setFromMatch(false);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t ask.');
    } finally {
      setBusy(false);
    }
  };

  const pairCard = (p: Pair) => {
    const fn = firstName(p.friend.name);
    const turn = isTurn(p);
    // Under a ring: done, how far, and for a day already over (their clock is
    // past midnight) which day it was.
    const ringText = (s: Pair['me']) =>
      s.done ? (s.over ? `Done ${weekday(s.day).slice(0, 3)}` : 'Done') : p.goalKind === 'fast' ? 'Not yet' : fmt(s.total);
    // Whose day has rolled over: the day shown is the one you share, and their new day so far.
    const over = p.me.over ? { who: 'Your', s: p.me } : p.them.over ? { who: `${fn}'s`, s: p.them } : null;
    return (
      <View key={p.id} style={[styles.card, { borderColor: withAlpha(turn ? ACT_ORANGE : green, 0.5), backgroundColor: withAlpha(turn ? ACT_ORANGE : green, 0.07) }]}>
        <View style={styles.headRow}>
          <FireIcon size={18} color={ACT_ORANGE} weight="fill" />
          <Text style={styles.pairTitle}>
            You & {fn}
            {p.status === 'active' ? ` · ${p.streak} ${p.streak === 1 ? 'day' : 'days'}` : ''}
          </Text>
          <View style={{ flex: 1 }} />
          {p.status === 'active' && <Text style={styles.meta}>best {p.best}</Text>}
        </View>
        <Text style={styles.meta}>{goalLine(p)}</Text>
        {p.status === 'active' ? (
          <View style={styles.ringsRow}>
            <View style={styles.ringCol}>
              <PairRing initials="You" frac={pct(p.me) / 100} done={p.me.done} color={ACT_ORANGE} />
              <Text style={styles.ringLabel}>{ringText(p.me)}</Text>
            </View>
            <Text style={[styles.line, { flex: 1 }]}>{pairLine(p)}</Text>
            <View style={styles.ringCol}>
              <PairRing initials={p.friend.initials} frac={pct(p.them) / 100} done={p.them.done} color={green} />
              <Text style={styles.ringLabel}>{ringText(p.them)}</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.line}>{pairLine(p)}</Text>
        )}
        {p.status === 'active' && over && (
          <Text style={styles.meta}>
            {over.who} {weekday(over.s.day)} is over, so this is the day you share.
            {p.goalKind !== 'fast' && over.s.next != null ? ` ${weekday(addDay(over.s.day))} so far: ${fmt(over.s.next)}` : ''}
          </Text>
        )}
        {p.status === 'active' && (
          <View style={styles.btnRow}>
            {!p.me.done && !p.me.over && p.goalKind !== 'fast' && (
              <Pressable onPress={onRecord} style={styles.solidBtn} accessibilityRole="button">
                <PersonSimpleWalkIcon size={16} color="#1d1405" weight="bold" />
                <Text style={styles.solidText}>Record a walk</Text>
              </Pressable>
            )}
            <Pressable onPress={() => onChat(p.friend.id)} style={styles.ghostBtn} accessibilityRole="button" accessibilityLabel={`Message ${fn}`}>
              <ChatCircleIcon size={16} color={colors.text} />
              <Text style={styles.ghostText}>{fn}</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.footRow}>
          {p.status === 'active' && (
            <>
              <SnowflakeIcon size={14} color={withAlpha(colors.text, 0.6)} />
              <Text style={styles.meta}>
                {p.freezesLeft} of {p.freezesWeek} freeze{p.freezesWeek === 1 ? '' : 's'} left this week
                {p.nextBones ? ` · ${p.nextBones.at} days: +${p.nextBones.bones} Bones each` : ''}
              </Text>
            </>
          )}
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() =>
              Alert.alert(p.status === 'active' ? `End your streak with ${fn}?` : `Take back your ask to ${fn}?`, p.status === 'active' ? 'The streak stops for both of you.' : undefined, [
                { text: 'Keep it', style: 'cancel' },
                { text: p.status === 'active' ? 'End it' : 'Take back', style: 'destructive', onPress: () => act(() => endPair(p.id)) },
              ])
            }
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={styles.endText}>{p.status === 'active' ? 'End' : 'Take back'}</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const live = state ? state.pairs.length : 0;
  const canStart = !!state && state.enabled && live < state.maxPairs;
  const showMatch = canStart && !!shownMatch && friend?.id !== shownMatch.id;
  const counted = useRef(false);
  useEffect(() => {
    if (showMatch && !counted.current) {
      counted.current = true;
      notePairMatch('shown');
    }
  }, [showMatch]);

  const matchCard = (m: PairMatchFriend) => {
    const fn = firstName(m.name);
    const me = matches?.me;
    const same = me && me.hits === m.hits;
    return (
      <View style={[styles.card, { borderColor: withAlpha(ACT_ORANGE, 0.55), backgroundColor: withAlpha(ACT_ORANGE, 0.08) }]}>
        <View style={styles.headRow}>
          <View style={[styles.chip, { backgroundColor: withAlpha(ACT_ORANGE, 0.18) }]}>
            <Text style={[styles.chipText, { color: ACT_ORANGE }]}>Good match for you</Text>
          </View>
          <View style={{ flex: 1 }} />
          {top.length > 1 && (
            <Text style={styles.meta}>
              {(matchAt % top.length) + 1} of {top.length}
            </Text>
          )}
        </View>
        <View style={styles.headRow}>
          <PairRing initials={m.initials} frac={m.hits / 7} done={false} color={green} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.pairTitle, { fontSize: 17 }]}>{m.name}</Text>
            <Text style={styles.line}>
              {same ? `You both hit your goal ${m.hits} of the last 7 days` : `You hit your goal ${me?.hits ?? 0} of the last 7 days, ${fn} ${m.hits}`}
            </Text>
          </View>
        </View>
        {me && (
          <View style={{ gap: 6 }}>
            <View style={styles.dotRow}>
              <Text style={[styles.meta, { width: 44 }]}>You</Text>
              <WeekDots days={me.days} color={ACT_ORANGE} />
              <View style={{ flex: 1 }} />
              <Text style={styles.meta}>{kShort(me.avg)} a day</Text>
            </View>
            <View style={styles.dotRow}>
              <Text style={[styles.meta, { width: 44 }]} numberOfLines={1}>
                {fn}
              </Text>
              <WeekDots days={m.days} color={green} />
              <View style={{ flex: 1 }} />
              <Text style={styles.meta}>{kShort(m.avg)} a day</Text>
            </View>
          </View>
        )}
        <View style={styles.btnRow}>
          <Pressable
            onPress={() => {
              notePairMatch('pick');
              choose(m, true);
              setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
            }}
            style={styles.solidBtn}
            accessibilityRole="button"
          >
            <Text style={styles.solidText}>Pair with {fn}</Text>
          </Pressable>
          {top.length > 1 && (
            <Pressable
              onPress={() => {
                notePairMatch('next');
                setMatchAt((i) => i + 1);
              }}
              style={styles.ghostBtn}
              accessibilityRole="button"
            >
              <Text style={styles.ghostText}>Next match ›</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const friendRow = (f: PairMatchFriend) => (
    <Pressable
      key={f.id}
      onPress={() => {
        if (f.match) notePairMatch('picker');
        choose(f, f.match);
        setPicking(false);
      }}
      style={[styles.friendRow, !f.moved && { opacity: 0.55 }]}
      accessibilityRole="button"
    >
      <PairRing initials={f.initials} frac={f.hits / 7} done={false} color={green} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={styles.goalTitle}>{f.name}</Text>
        <Text style={styles.meta}>
          {!f.days.length
            ? f.avg > 0
              ? `${fmt(f.avg)} Move points today`
              : 'Not moving yet today'
            : f.moved
              ? `${f.hits} of 7 days${matches && f.hits === matches.me.hits ? ', like you' : ''} · ${kShort(f.avg)} a day`
              : 'Hasn’t moved this week'}
        </Text>
      </View>
      {f.days.length > 0 && <WeekDots days={f.days} color={f.match ? ACT_ORANGE : withAlpha(colors.text, 0.55)} size={8} />}
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Back" onBack={onBack} />
        <Text style={[text.h2, { fontSize: 26 }]}>Pair streaks</Text>
        <Text style={styles.sub}>A goal you and a friend both hit each day. The streak grows only when you both do.</Text>
      </View>
      {state === undefined ? (
        <ActivityIndicator color={green} style={{ marginTop: 40 }} />
      ) : state === null ? (
        <Text style={[styles.sub, { padding: 16 }]}>Couldn’t load your pairs. Check your connection and try again.</Text>
      ) : (
        <ScrollView ref={scroller} contentContainerStyle={{ padding: 12, paddingBottom: 40, gap: 12 }}>
          {pact && (
            <PactCard
              pact={pact}
              onMakePact={state.enabled && live < state.maxPairs ? () => setPicking(true) : undefined}
            />
          )}
          {state.invites.map((p) => (
            <View key={p.id} style={[styles.card, { borderColor: withAlpha(ACT_ORANGE, 0.6), backgroundColor: withAlpha(ACT_ORANGE, 0.08) }]}>
              <Text style={styles.pairTitle}>{p.friend.name} {pact?.asking ? `wants to make a ${pact.name} with you` : 'wants a pair streak with you'}</Text>
              <Text style={styles.meta}>{goalLine(p)}, every day. One freeze a week each.</Text>
              {matchLine(p) && <Text style={styles.line}>{matchLine(p)}</Text>}
              <View style={styles.btnRow}>
                <Pressable onPress={() => act(() => respondPair(p.id, true))} disabled={busy} style={styles.solidBtn} accessibilityRole="button">
                  <Text style={styles.solidText}>Pair up</Text>
                </Pressable>
                <Pressable onPress={() => act(() => respondPair(p.id, false))} disabled={busy} style={styles.ghostBtn} accessibilityRole="button">
                  <Text style={styles.ghostText}>Not now</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {state.pairs.map(pairCard)}
          {showMatch && shownMatch && matchCard(shownMatch)}
          {!state.enabled ? (
            <Text style={styles.sub}>Pair streaks are paused right now.</Text>
          ) : live < state.maxPairs ? (
            <View style={styles.card}>
              <Text style={styles.pairTitle}>{live ? 'Start another' : 'Start a pair streak'}</Text>
              <Pressable onPress={() => setPicking(true)} style={styles.pick} accessibilityRole="button">
                <PlusIcon size={16} color={colors.text} />
                <Text style={styles.line}>{friend ? `With ${friend.name}` : 'Pick a friend'}</Text>
              </Pressable>
              {goals.map((g) => {
                const k = goalKey(g);
                const on = goal === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setGoal(k)}
                    style={[styles.goal, on && { borderColor: ACT_ORANGE, backgroundColor: withAlpha(ACT_ORANGE, 0.1) }]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={styles.goalTitle}>{g.label}</Text>
                    <Text style={[styles.meta, k === suggested && { color: ACT_ORANGE }]}>{g.sub}</Text>
                  </Pressable>
                );
              })}
              {err && <Text style={{ color: colors.amber, fontSize: 13 }}>{err}</Text>}
              <Pressable onPress={ask} disabled={busy} style={[styles.solidBtn, { alignSelf: 'stretch' }, busy && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.solidText}>{pact?.asking
                    ? friend
                      ? `Make a pact with ${firstName(friend.name)}`
                      : 'Make a pact with a friend'
                    : friend
                      ? `Ask ${firstName(friend.name)} to pair up`
                      : 'Ask a friend to pair up'}</Text>
              </Pressable>
              <Text style={styles.meta}>Bones for both of you at 7, 30 and 100 days.</Text>
            </View>
          ) : (
            <Text style={styles.sub}>That’s the most pairs at once. End one to start another.</Text>
          )}
        </ScrollView>
      )}
      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
        <View style={styles.modalWrap}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPicking(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <Text style={styles.pairTitle}>Pair up with</Text>
            <Text style={styles.meta}>Dots: the days each hit their goal, the last 7</Text>
            {friends === null ? (
              matches === null ? (
                <Text style={styles.sub}>Couldn’t load your friends. Try again.</Text>
              ) : (
                <ActivityIndicator color={green} />
              )
            ) : (
              <ScrollView contentContainerStyle={{ paddingBottom: 8 }}>
                {friends.filter((f) => !f.paired).length === 0 && <Text style={styles.sub}>Add a friend first, on Together → Friends.</Text>}
                {friends.some((f) => f.match) && <Text style={[styles.section, { color: ACT_ORANGE }]}>CLOSEST MATCHES</Text>}
                {friends.filter((f) => f.match).map(friendRow)}
                {friends.some((f) => f.match) && friends.some((f) => !f.match && !f.paired) && <Text style={styles.section}>EVERYONE ELSE</Text>}
                {friends.filter((f) => !f.match && !f.paired).map(friendRow)}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, gap: 6, paddingBottom: 8 },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    card: { borderRadius: 16, padding: 14, gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    pairTitle: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    meta: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    line: { fontSize: 14, lineHeight: 19, color: colors.text },
    ringsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    ringCol: { alignItems: 'center', gap: 4 },
    ringLabel: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    btnRow: { flexDirection: 'row', gap: 8 },
    solidBtn: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: ACT_ORANGE, paddingHorizontal: 12 },
    solidText: { fontSize: 14, fontFamily: font.headingSemibold, color: '#1d1405' },
    ghostBtn: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.divider, paddingHorizontal: 12 },
    ghostText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    footRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    endText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    pick: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.divider },
    goal: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.divider, gap: 2 },
    goalTitle: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
    sheet: { maxHeight: '75%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28, gap: 10 },
    friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, minHeight: 44 },
    section: { fontSize: 11, letterSpacing: 0.6, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), marginTop: 10, marginBottom: 2 },
    chip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
    chipText: { fontSize: 12, fontFamily: font.headingSemibold },
    dotRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  });
}
