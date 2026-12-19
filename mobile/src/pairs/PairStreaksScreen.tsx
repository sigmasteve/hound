import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import { ChatCircleIcon, CheckIcon, FireIcon, PersonSimpleWalkIcon, PlusIcon, SnowflakeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import { getSocialFriends, type SocialFriend } from '../together/socialApi';
import {
  endPair,
  firstName,
  fmt,
  getPairs,
  goalLine,
  invitePair,
  pairLine,
  pct,
  respondPair,
  type Pair,
  type PairGoal,
  type PairState,
} from './pairsApi';

// Pair streaks (0439; Back1-Back2 on the design canvas): your pairs, each
// with both of you as rings and the streak, "Sam's done. Your turn" when it's
// on you, and a freeze a week each; the ones you've been asked into; and
// Start one: a friend and a goal you both hit each day (each your own Move
// goal, one number, or a fast on plan).

const GOALS: { kind: PairGoal; number?: number; label: string; sub: string }[] = [
  { kind: 'own', label: 'Both hit our own Move goal', sub: 'Fair for different levels: each your own daily goal.' },
  { kind: 'number', number: 5000, label: 'Both reach 5,000 Move points', sub: 'One number for both of you.' },
  { kind: 'number', number: 10000, label: 'Both reach 10,000 Move points', sub: 'One number for both of you.' },
  { kind: 'fast', label: 'Both finish a fast on plan', sub: 'A fasting pair: each finishes their fast.' },
];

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
  const [picking, setPicking] = useState(false);
  const [friend, setFriend] = useState<{ id: string; name: string } | null>(null);
  const [goal, setGoal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [friends, setFriends] = useState<SocialFriend[] | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await getPairs());
    } catch {
      setState((s) => (s === undefined ? null : s));
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  React.useEffect(() => {
    getSocialFriends()
      .then(setFriends)
      .catch(() => setFriends([]));
  }, []);
  // Opened from a friend: start with them picked.
  React.useEffect(() => {
    if (!friendId || friend || !friends) return;
    const f = friends.find((x) => x.id === friendId);
    if (f) setFriend({ id: f.id, name: f.name });
  }, [friendId, friend, friends]);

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
      const g = GOALS[goal];
      await invitePair(friend.id, g.kind, g.number);
      Alert.alert('Asked!', `${firstName(friend.name)} gets a push. Your streak starts the day they say yes.`);
      setFriend(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t ask.');
    } finally {
      setBusy(false);
    }
  };

  const pairCard = (p: Pair) => {
    const fn = firstName(p.friend.name);
    const turn = p.status === 'active' && p.them.done && !p.me.done;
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
              <Text style={styles.ringLabel}>{p.me.done ? 'Done' : p.goalKind === 'fast' ? 'Not yet' : `${fmt(p.me.total)}`}</Text>
            </View>
            <Text style={[styles.line, { flex: 1 }]}>{pairLine(p)}</Text>
            <View style={styles.ringCol}>
              <PairRing initials={p.friend.initials} frac={pct(p.them) / 100} done={p.them.done} color={green} />
              <Text style={styles.ringLabel}>{p.them.done ? 'Done' : p.goalKind === 'fast' ? 'Not yet' : `${fmt(p.them.total)}`}</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.line}>{pairLine(p)}</Text>
        )}
        {p.status === 'active' && (
          <View style={styles.btnRow}>
            {!p.me.done && p.goalKind !== 'fast' && (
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
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40, gap: 12 }}>
          {state.invites.map((p) => (
            <View key={p.id} style={[styles.card, { borderColor: withAlpha(ACT_ORANGE, 0.6), backgroundColor: withAlpha(ACT_ORANGE, 0.08) }]}>
              <Text style={styles.pairTitle}>{p.friend.name} wants a pair streak with you</Text>
              <Text style={styles.meta}>{goalLine(p)}, every day. One freeze a week each.</Text>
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
          {!state.enabled ? (
            <Text style={styles.sub}>Pair streaks are paused right now.</Text>
          ) : live < state.maxPairs ? (
            <View style={styles.card}>
              <Text style={styles.pairTitle}>{live ? 'Start another' : 'Start a pair streak'}</Text>
              <Pressable onPress={() => setPicking(true)} style={styles.pick} accessibilityRole="button">
                <PlusIcon size={16} color={colors.text} />
                <Text style={styles.line}>{friend ? `With ${friend.name}` : 'Pick a friend'}</Text>
              </Pressable>
              {GOALS.map((g, i) => (
                <Pressable
                  key={g.label}
                  onPress={() => setGoal(i)}
                  style={[styles.goal, goal === i && { borderColor: ACT_ORANGE, backgroundColor: withAlpha(ACT_ORANGE, 0.1) }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: goal === i }}
                >
                  <Text style={styles.goalTitle}>{g.label}</Text>
                  <Text style={styles.meta}>{g.sub}</Text>
                </Pressable>
              ))}
              {err && <Text style={{ color: colors.amber, fontSize: 13 }}>{err}</Text>}
              <Pressable onPress={ask} disabled={busy} style={[styles.solidBtn, { alignSelf: 'stretch' }, busy && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.solidText}>{friend ? `Ask ${firstName(friend.name)} to pair up` : 'Ask a friend to pair up'}</Text>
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
            {friends === null ? (
              <ActivityIndicator color={green} />
            ) : (
              <FlatList
                data={friends.filter((f) => !(state ? [...state.pairs, ...state.invites].map((p) => p.friend.id) : []).includes(f.id))}
                keyExtractor={(f) => f.id}
                ListEmptyComponent={<Text style={styles.sub}>Add a friend first, on Together → Friends.</Text>}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => {
                      setFriend({ id: item.id, name: item.name });
                      setPicking(false);
                    }}
                    style={styles.friendRow}
                    accessibilityRole="button"
                  >
                    <PairRing initials={item.name.slice(0, 1).toUpperCase()} frac={0} done={false} color={green} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.goalTitle}>{item.name}</Text>
                      <Text style={styles.meta}>{item.total > 0 ? `${fmt(item.total)} Move points today` : 'Not moving yet today'}</Text>
                    </View>
                  </Pressable>
                )}
              />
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
    friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  });
}
