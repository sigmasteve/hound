import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { CheckIcon, DeviceMobileIcon, HeartIcon, PawPrintIcon, WatchIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { syncAllChallenges } from '../challenges/appSync';
import { fmtDist } from '../units/distance';
import type { Challenge } from '../challenges/types';
import { daysIn, hasRecentWalk, hideFor, isHidden, isRunning, isWalksOnly, noteWalks, walksSince, WALKS_GRACE_DAYS } from './walksMissing';
import { WalkHelpSheet, type WalkHelpMode } from './WalkHelpSheet';

// NW1 and NW3: on a miles challenge that counts walks from workouts, when
// you're in it, it's past its first days, and no workout with miles has
// reached Hound in two weeks. A broken line from your watch to Health to
// Hound and two pictures to pick from, since Apple won't say which it is.
// Back from the Health app it syncs and shows what came in (the line joins)
// or that nothing did, with two ways on. No pop-up, no push; ✕ hides it for
// 3 days.

type State = { k: 'none' } | { k: 'ask' } | { k: 'checking' } | { k: 'found'; walks: number; miles: number } | { k: 'still' };

const seenThisRun = new Set<string>();

export function WalksMissingCard({ challenge, joined, userId, onChanged }: { challenge: Challenge; joined: boolean; userId?: string; onChanged?: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const [state, setState] = useState<State>({ k: 'none' });
  const [sheet, setSheet] = useState<WalkHelpMode | null>(null);
  const waiting = useRef(false);

  const eligible = !!userId && joined && isWalksOnly(challenge) && isRunning(challenge) && daysIn(challenge) >= WALKS_GRACE_DAYS;

  useEffect(() => {
    if (!eligible || !userId) return;
    let live = true;
    void (async () => {
      if (await isHidden(challenge.id)) return;
      const recent = await hasRecentWalk(userId);
      if (!live || recent !== false) return;
      setState({ k: 'ask' });
      if (!seenThisRun.has(challenge.id)) {
        seenThisRun.add(challenge.id);
        noteWalks('card', 'seen');
      }
    })();
    return () => {
      live = false;
    };
  }, [eligible, userId, challenge.id]);

  const lookAgain = useCallback(async () => {
    if (!userId) return;
    setState({ k: 'checking' });
    await syncAllChallenges(health, { force: true }).catch(() => {});
    const w = await walksSince(userId, new Date(challenge.startsAt));
    if (w && w.walks > 0) {
      noteWalks('card', 'found');
      setState({ k: 'found', walks: w.walks, miles: w.miles });
      onChanged?.();
    } else {
      noteWalks('card', 'still_none');
      setState({ k: 'still' });
    }
  }, [health, userId, challenge.startsAt, onChanged]);

  // Back from the Health app: look again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && waiting.current) {
        waiting.current = false;
        void lookAgain();
      }
    });
    return () => sub.remove();
  }, [lookAgain]);

  if (state.k === 'none') return null;

  const pick = (m: WalkHelpMode) => {
    noteWalks('card', m);
    if (m === 'phone') void hideFor(challenge.id, 'always');
    setSheet(m);
  };

  const askAgain = async () => {
    noteWalks('card', 'ask_again');
    await health.requestWorkoutAccess?.().catch(() => false);
    await lookAgain();
  };

  const good = state.k === 'found';
  return (
    <View style={[styles.card, { borderColor: good ? colors.green : state.k === 'still' ? '#e5484d' : colors.amber }]}>
      {state.k === 'ask' && (
        <View style={styles.head}>
          <Text style={styles.title}>Your walks aren’t reaching Hound</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hide for 3 days"
            hitSlop={12}
            onPress={() => {
              noteWalks('card', 'hide');
              void hideFor(challenge.id, 'days');
              setState({ k: 'none' });
            }}
          >
            <XIcon size={18} color={withAlpha(colors.text, 0.6)} />
          </Pressable>
        </View>
      )}
      <Bridge joined={good} styles={styles} colors={colors} />
      {state.k === 'ask' && (
        <>
          <Text style={styles.line}>Steps are coming in, but no walks. This one counts walks only.</Text>
          <View style={styles.choices}>
            <Choice icon={<WatchIcon size={28} color={colors.accent} />} title="I start a workout" sub="on a watch or an app" onPress={() => pick('watch')} styles={styles} />
            <Choice icon={<DeviceMobileIcon size={28} color={colors.accent} />} title="I just walk" sub="with my phone" onPress={() => pick('phone')} styles={styles} />
          </View>
        </>
      )}
      {state.k === 'checking' && (
        <View style={styles.head}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.line}>Looking for your walks…</Text>
        </View>
      )}
      {state.k === 'found' && (
        <>
          <View style={styles.found}>
            <Text style={[styles.big, { color: colors.green }]}>
              +{fmtDist(state.miles)}
            </Text>
            <Text style={styles.line}>
              from {state.walks} {state.walks === 1 ? 'walk' : 'walks'}
            </Text>
          </View>
          <Button
            label="Got it"
            small
            onPress={() => {
              void hideFor(challenge.id, 'always');
              setState({ k: 'none' });
            }}
          />
        </>
      )}
      {state.k === 'still' && (
        <>
          <Text style={styles.line}>Health still sends no walks.</Text>
          <View style={styles.choices}>
            <View style={{ flex: 1 }}>
              <Button label="Ask Apple again" small onPress={() => void askAgain()} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Record instead" small onPress={() => pick('phone')} />
            </View>
          </View>
        </>
      )}
      <WalkHelpSheet
        mode={sheet}
        onClose={() => setSheet(null)}
        onOpenedHealth={() => {
          waiting.current = true;
        }}
      />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// Watch → Health → Hound, broken (orange ✕) or joined (green ✓).
export function Bridge({ joined, styles, colors }: { joined: boolean; styles: Styles; colors: Palette }) {
  const tint = joined ? colors.green : colors.amber;
  return (
    <View style={styles.bridge} accessibilityLabel={joined ? 'Your walks reach Hound' : 'Your walks stop before Hound'}>
      <Node icon={<WatchIcon size={24} color={colors.text} />} label="Watch or app" styles={styles} />
      <Node icon={<HeartIcon size={24} color="#ff6b81" weight="fill" />} label="Health" styles={styles} />
      <View style={[styles.link, { borderColor: tint, borderStyle: joined ? 'solid' : 'dashed' }]}>
        <View style={[styles.linkDot, { backgroundColor: tint }]}>
          {joined ? <CheckIcon size={12} color={colors.bg} weight="bold" /> : <XIcon size={12} color={colors.bg} weight="bold" />}
        </View>
      </View>
      <Node icon={<PawPrintIcon size={24} color={colors.accent} weight="fill" />} label="Hound" styles={styles} />
    </View>
  );
}

function Node({ icon, label, styles }: { icon: React.ReactNode; label: string; styles: Styles }) {
  return (
    <View style={styles.node}>
      <View style={styles.nodeBox}>{icon}</View>
      <Text style={styles.nodeLabel}>{label}</Text>
    </View>
  );
}

function Choice({ icon, title, sub, onPress, styles }: { icon: React.ReactNode; title: string; sub: string; onPress: () => void; styles: Styles }) {
  return (
    <Pressable style={styles.choice} accessibilityRole="button" accessibilityLabel={`${title}, ${sub}`} onPress={onPress}>
      <View style={styles.choiceIcon}>{icon}</View>
      <Text style={styles.choiceTitle}>{title}</Text>
      <Text style={styles.choiceSub}>{sub}</Text>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { backgroundColor: colors.surface, borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 12 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { flex: 1, fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    line: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    choices: { flexDirection: 'row', gap: 10 },
    choice: { flex: 1, borderWidth: 1.5, borderColor: colors.divider, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center', gap: 6 },
    choiceIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: withAlpha(colors.accent, 0.15), alignItems: 'center', justifyContent: 'center' },
    choiceTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, textAlign: 'center' },
    choiceSub: { fontSize: 11.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    bridge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    node: { width: 70, alignItems: 'center', gap: 5 },
    nodeBox: { width: 50, height: 50, borderRadius: 15, backgroundColor: withAlpha(colors.text, 0.08), alignItems: 'center', justifyContent: 'center' },
    nodeLabel: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    link: { flex: 1, height: 0, borderTopWidth: 3, alignItems: 'center', marginBottom: 18 },
    linkDot: { position: 'absolute', top: -13, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    found: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    big: { fontFamily: font.headingSemibold, fontSize: 28 },
  });
}
