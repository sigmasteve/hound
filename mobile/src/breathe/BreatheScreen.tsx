import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeftIcon, CheckSquareIcon, LockSimpleIcon, SquareIcon, WarningCircleIcon } from 'phosphor-react-native';
import { HomeButton } from '../components/HomeButton';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CALM, CARDIO, fmtHold, levelName, type BreathTrack } from './patterns';
import { getBreathState, setNoseCue, tickBreathSafety, type BreathState } from './breatheApi';
import { BREATHE_TEAL } from './patterns';

// Breathe's levels (C4 Calm, C7 Cardio on the design canvas) and the safety
// sheet before the Cardio track's holds (C9): once, and again at levels 4
// and 5, with an 18+ tick. Anyone who told Fasting they're under 16 gets
// Nose only on Cardio.

export function BreatheScreen({
  initialTrack,
  onBack,
  onStart,
  onRecord,
}: {
  initialTrack?: BreathTrack;
  onBack: () => void;
  onStart: (track: BreathTrack, level: number) => void;
  onRecord: () => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [track, setTrack] = useState<BreathTrack>(initialTrack ?? 'calm');
  const [s, setS] = useState<BreathState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [safetyFor, setSafetyFor] = useState<2 | 4 | 5 | null>(null);
  const [want, setWant] = useState(2);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const teal = BREATHE_TEAL;

  const load = useCallback(() => {
    getBreathState()
      .then((x) => {
        setS(x);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load Breathe.'));
  }, []);
  useFocusEffect(load);

  const lvl = (t: BreathTrack, n: number) => s?.levels.find((x) => x.track === t && x.level === n);

  const tap = (n: number) => {
    if (!s) return;
    const st = lvl(track, n);
    if (track === 'cardio' && n === 1) {
      setNoseCue(true).then(onRecord);
      return;
    }
    if (!st || st.locked === 'locked' || st.locked === 'under16') return;
    if (st.locked === 'safety') {
      setTicked(false);
      setWant(n);
      setSafetyFor(n >= 4 ? (n as 4 | 5) : 2);
      return;
    }
    onStart(track, n);
  };

  const agree = async () => {
    if (!safetyFor) return;
    setBusy(true);
    try {
      await tickBreathSafety(safetyFor);
      setSafetyFor(null);
      load();
      onStart('cardio', want);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
    } finally {
      setBusy(false);
    }
  };

  if (safetyFor) {
    const rules = [
      'Sit or lie down for every hold, except Walking holds',
      'Never in or near water, in a bath, or while driving',
      'Never breathe fast or deep before a hold',
      'Stop if you feel dizzy, tingly or unwell',
      'Check with a doctor first if you’re pregnant, or have a heart or lung condition, high blood pressure, or have had seizures or fainting',
    ];
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Pressable onPress={() => setSafetyFor(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
            <ArrowLeftIcon size={20} color={colors.accentActive} />
          </Pressable>
          <Text style={[text.h4, { flex: 1, textAlign: 'center' }]}>Before you start</Text>
          <View style={{ width: 20 }} />
          <HomeButton />
        </View>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={[styles.card, { borderColor: withAlpha(colors.amber, 0.45), backgroundColor: withAlpha(colors.amber, 0.08) }]}>
            <Text style={styles.h}>{safetyFor === 2 ? 'Breath holds, safely' : `${levelName('cardio', safetyFor)}: longer holds`}</Text>
            <Text style={styles.body0}>Holding your breath can make you dizzy, and long holds can make you pass out.</Text>
            {rules.map((r) => (
              <View key={r} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <WarningCircleIcon size={18} color={colors.amber} weight="fill" style={{ marginTop: 1 }} />
                <Text style={[styles.body0, { flex: 1 }]}>{r}</Text>
              </View>
            ))}
          </View>
          <Pressable
            onPress={() => setTicked((t) => !t)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
          >
            {ticked ? <CheckSquareIcon size={26} color={teal} weight="fill" /> : <SquareIcon size={26} color={withAlpha(colors.text, 0.5)} />}
            <Text style={[styles.body0, { flex: 1 }]}>I’m 18 or over and I’ve read this</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>
        <View style={styles.pinned}>
          <Button label={busy ? 'Saving…' : safetyFor === 2 ? 'Start the Cardio track' : `Start ${levelName('cardio', safetyFor)}`} variant="primary" block disabled={!ticked || busy} onPress={agree} />
        </View>
      </SafeAreaView>
    );
  }

  const list = track === 'calm' ? CALM.map((c) => ({ level: c.level, name: c.name, how: c.how, mins: `${c.lengths[0]}-${c.lengths[c.lengths.length - 1]} min` })) : CARDIO.map((c) => ({ level: c.level, name: c.name, how: c.how, mins: c.level === 1 ? 'on Record' : `${c.minutes} min` }));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <ArrowLeftIcon size={20} color={colors.accentActive} />
        </Pressable>
        <Text style={[text.h4, { flex: 1, textAlign: 'center' }]}>Breathe</Text>
        <View style={{ width: 20 }} />
        <HomeButton />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.seg}>
          {(['calm', 'cardio'] as const).map((t) => (
            <Pressable key={t} style={[styles.segBtn, track === t && { backgroundColor: teal }]} onPress={() => setTrack(t)} accessibilityRole="button" accessibilityState={{ selected: track === t }}>
              <Text style={[styles.segText, track === t && { color: '#0d1a19' }]}>{t === 'calm' ? 'Calm' : 'Cardio'}</Text>
            </Pressable>
          ))}
        </View>
        {!s && !error && <ActivityIndicator color={teal} style={{ marginTop: 30 }} />}
        {error && <Text style={styles.error}>{error}</Text>}
        {s && (
          <>
            {s.calmMinWeek > 0 && <Text style={styles.small}>{s.calmMinWeek} calm minutes this week</Text>}
            <View>
              {list.map((x) => {
                const st = lvl(track, x.level);
                const before = x.level > 1 ? list[x.level - 2].name : '';
                const kid = track === 'cardio' && x.level >= 2 && s.under16;
                const locked = kid || st?.locked === 'locked';
                return (
                  <Pressable key={x.level} style={styles.row} onPress={() => tap(x.level)} disabled={locked} accessibilityRole="button" accessibilityState={{ disabled: locked }}>
                    <View style={[styles.num, { backgroundColor: withAlpha(teal, 0.16) }]}>
                      <Text style={[styles.numText, { color: teal }]}>{x.level}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.strong, locked && { opacity: 0.55 }]}>{x.name}</Text>
                      <Text style={styles.small}>
                        {x.how} · {x.mins}
                        {st?.bestHold != null ? ` · best ${fmtHold(st.bestHold)}` : ''}
                      </Text>
                    </View>
                    {kid ? (
                      <Text style={styles.small}>18 and over</Text>
                    ) : locked ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 104 }}>
                        <LockSimpleIcon size={13} color={withAlpha(colors.text, 0.5)} />
                        <Text style={styles.small}>
                          after {s.unlockAfter} {before}
                        </Text>
                      </View>
                    ) : st && st.done > 0 ? (
                      <Text style={[styles.small, { color: colors.green, fontFamily: font.headingSemibold }]}>✓ {st.done}×</Text>
                    ) : (
                      <View style={styles.startPill}>
                        <Text style={styles.startText}>Start</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
            {track === 'calm' ? (
              <View style={[styles.card, { borderColor: withAlpha(colors.amber, 0.4) }]}>
                <Text style={[styles.strong, { color: colors.amber }]}>Not in Hound: fast breathing before long holds</Text>
                <Text style={styles.small}>
                  That kind can make people faint, and it has drowned swimmers. Every session: sitting or lying down, never in water or driving.
                  {s.under16 ? ' For you, holds are 4 s at most, and Wind down has none.' : ''}
                </Text>
              </View>
            ) : (
              <View style={[styles.card, { borderColor: withAlpha(teal, 0.4) }]}>
                <Text style={[styles.strong, { color: teal }]}>What it trains</Text>
                <Text style={styles.small}>
                  Comfort with air hunger, and breathing through your nose on hard efforts. Every hold comes after easy breathing, never fast breathing. Your best hold is yours alone: no board, no Bones a second.
                  {s.under16 ? ' Holds are for 18 and over: Nose only is yours.' : ''}
                </Text>
              </View>
            )}
            <Text style={styles.small}>
              The day’s first session{s.firstBones > 0 ? ` pays ${s.firstBones} Bones and` : ''} keeps your Hound streak. Breathing isn’t Move points.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
    scroll: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
    seg: { flexDirection: 'row', borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.07), padding: 3 },
    segBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
    segText: { fontSize: 14, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    num: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    numText: { fontSize: 15, fontFamily: font.headingSemibold },
    strong: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    h: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    body0: { fontSize: 14.5, color: colors.text, lineHeight: 20 },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6), lineHeight: 17 },
    error: { fontSize: 13, color: colors.amber, textAlign: 'center' },
    card: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
    startPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99, backgroundColor: '#f0883e' },
    startText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: '#1b1206' },
    pinned: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  });
}
