import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, type LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { ArrowLeftIcon, CheckIcon, HeartbeatIcon, MinusIcon, PlusIcon, WarningCircleIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_HEART_RATE } from '../health/nativeBuild';
import { useBreathless } from '../breathless/useBreathless';
import { clockOf, DEFAULT_GOAL, pickMax, ZONE_SHARE } from '../breathless/breathless';
import { BREATHLESS_ORANGE } from '../home/BreathlessRow';

// Breathless minutes (0315; mock-up claude.ai/artifact/XGCRUATvoAsk5hiAYNgFq6):
// off, it's the turn-on page (does Hound see heart rate, your zone, your
// age if you'd rather); on, today's minutes against the goal, your heart
// rate through the day with the zone shaded, when the minutes came, the
// week, and how it's counted (the max from your watch or your age, the
// goal, Turn off).

export function BreathlessScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const b = useBreathless(health);
  const on = !!b.prefs?.enabled;
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <ArrowLeftIcon size={22} color={colors.accent} />
        </Pressable>
        <Text style={styles.title}>Breathless minutes</Text>
        <HomeButton />
      </View>
      {b.prefs === undefined ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : on ? (
        <Detail b={b} styles={styles} colors={colors} />
      ) : (
        <Setup b={b} styles={styles} colors={colors} onBack={onBack} />
      )}
    </SafeAreaView>
  );
}

type B = ReturnType<typeof useBreathless>;

function Setup({ b, styles, colors, onBack }: { b: B; styles: Styles; colors: Palette; onBack: () => void }) {
  const health = useHealthProvider();
  const [maxes, setMaxes] = useState<number[] | null>(null);
  const [age, setAge] = useState(b.prefs?.age ? String(b.prefs.age) : '');
  const [busy, setBusy] = useState(false);
  const canRead = HAS_HEART_RATE && !!health.getHeartRateSamples;
  useEffect(() => {
    if (!canRead || !health.getHeartRateDayMax) {
      setMaxes([]);
      return;
    }
    health.getHeartRateDayMax(90).then(setMaxes).catch(() => setMaxes([]));
  }, [health, canRead]);
  const ageN = Number(age) >= 13 && Number(age) <= 100 ? Number(age) : null;
  const m = pickMax(maxes && maxes.length >= 4 ? 'watch' : 'age', ageN, maxes ?? []);
  const found = (maxes?.length ?? 0) > 0;

  const start = async () => {
    setBusy(true);
    try {
      if (health.requestHeartRateAccess) await health.requestHeartRateAccess();
      await b.update(true, { goal: DEFAULT_GOAL, maxMode: m.from === 'age' ? 'age' : 'watch', ...(ageN ? { age: ageN } : {}) });
    } catch (e) {
      Alert.alert("Couldn't turn it on", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <HeartbeatIcon size={34} color={BREATHLESS_ORANGE} weight="bold" />
          </View>
          <Text style={styles.heroTitle}>10 breathless minutes a day</Text>
          <Text style={styles.heroText}>Minutes hard enough that talking gets tough. Hound counts them from your watch&rsquo;s heart rate, all day.</Text>
        </View>
        <View style={styles.card}>
          <View style={styles.statusRow}>
            {maxes === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : found ? (
              <CheckIcon size={20} color={colors.green} weight="bold" />
            ) : (
              <WarningCircleIcon size={20} color={colors.amber} weight="bold" />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>{maxes === null ? 'Looking for heart rate…' : found ? 'Heart rate found' : 'No heart rate yet'}</Text>
              <Text style={styles.small}>
                {!HAS_HEART_RATE
                  ? 'On Android it comes with the next app update.'
                  : found
                    ? Platform.OS === 'ios'
                      ? 'From your watch, through Apple Health'
                      : 'From your watch, through Health Connect'
                    : 'It needs a watch that writes heart rate to Health: Apple Watch, WHOOP, Garmin…'}
              </Text>
            </View>
          </View>
          <View style={styles.statusRow}>
            <HeartbeatIcon size={20} color={colors.accentActive} />
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>Your zone: {m.zone} bpm and up</Text>
              <Text style={styles.small}>
                {Math.round(ZONE_SHARE * 100)}% of {m.max}
                {m.from === 'watch' ? ', from your watch’s highest days in 90 days' : m.from === 'age' ? ', from your age' : ' (a middling max until your watch has more)'}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.statusTitle}>Or set it from your age</Text>
          <TextInput
            value={age}
            onChangeText={(t) => setAge(t.replace(/[^0-9]/g, '').slice(0, 3))}
            keyboardType="number-pad"
            placeholder="Your age"
            placeholderTextColor={withAlpha(colors.text, 0.4)}
            style={styles.input}
            accessibilityLabel="Your age"
          />
          <Text style={styles.small}>Your max is 220 minus your age. Your watch&rsquo;s own number is usually closer, so it&rsquo;s used once there&rsquo;s enough.</Text>
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Pressable onPress={start} disabled={busy || !HAS_HEART_RATE} style={[styles.button, (busy || !HAS_HEART_RATE) && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>{busy ? 'Turning on…' : 'Start counting: 10 a day'}</Text>
        </Pressable>
        <Pressable onPress={onBack} style={styles.ghost} accessibilityRole="button">
          <Text style={styles.ghostText}>Not now</Text>
        </Pressable>
      </View>
    </>
  );
}

function Detail({ b, styles, colors }: { b: B; styles: Styles; colors: Palette }) {
  const prefs = b.prefs!;
  const goal = prefs.goal;
  const today = b.today;
  const minutes = today?.minutes ?? 0;
  const left = Math.max(0, goal - minutes);
  const [w, setW] = useState(0);
  const [age, setAge] = useState(prefs.age ? String(prefs.age) : '');
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));

  // The week: the last 7 days, today live.
  const week = useMemo(() => {
    const out: { key: string; label: string; minutes: number; isToday: boolean }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const found = b.days.find((x) => x.day === key);
      out.push({ key, label: i === 0 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' }), minutes: i === 0 ? minutes : found?.minutes ?? 0, isToday: i === 0 });
    }
    return out;
  }, [b.days, minutes]);
  const weekTotal = week.reduce((a, d) => a + d.minutes, 0);
  const atGoal = week.filter((d) => d.minutes >= goal).length;

  const setGoal = (g: number) => b.update(null, { goal: Math.max(1, Math.min(120, g)) }).catch(() => {});
  const setMode = (mode: 'watch' | 'age') => {
    const a = Number(age);
    if (mode === 'age' && !(a >= 13 && a <= 100)) {
      Alert.alert('Your age first', 'Put your age in to use it for your max.');
      return;
    }
    b.update(null, { maxMode: mode, ...(mode === 'age' ? { age: a } : {}) }).catch(() => {});
  };
  const turnOff = () =>
    Alert.alert('Stop counting breathless minutes?', 'It comes off Today. You can turn it back on from Goals.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Turn off', style: 'destructive', onPress: () => b.update(false).catch(() => {}) },
    ]);

  // The chart: today's readings, a point a minute at most.
  const chart = useMemo(() => {
    const s = today?.samples ?? [];
    if (s.length === 0 || w === 0) return null;
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const t0 = dayStart.getTime();
    const from = Math.max(0, Math.floor((s[0].at - t0) / 3_600_000)) * 3_600_000;
    const to = Math.max(from + 3_600_000 * 2, Date.now() - t0);
    const byMin = new Map<number, number>();
    for (const x of s) {
      const m = Math.floor((x.at - t0) / 60_000);
      byMin.set(m, Math.max(byMin.get(m) ?? 0, x.bpm));
    }
    const H = 150;
    const top = Math.max(b.max?.max ?? 180, ...byMin.values()) + 5;
    const lo = Math.min(50, ...byMin.values()) - 5;
    const X = (ms: number) => ((ms - from) / (to - from)) * w;
    const Y = (bpm: number) => H - 18 - ((bpm - lo) / (top - lo)) * (H - 24);
    const pts = [...byMin.entries()].sort((a, c) => a[0] - c[0]).map(([m, v]) => `${X(m * 60_000).toFixed(1)},${Y(v).toFixed(1)}`);
    const ticks: { x: number; label: string }[] = [];
    for (let hh = Math.ceil(from / 3_600_000); hh * 3_600_000 <= to; hh += Math.max(1, Math.round((to - from) / 3_600_000 / 4))) {
      ticks.push({ x: X(hh * 3_600_000), label: clockOf(hh * 60).replace(':00', '') });
    }
    const zoneY = Y(b.max?.zone ?? 999);
    return { H, pts: pts.join(' '), zoneY, ticks, stretches: (today?.stretches ?? []).map((st) => ({ x: X(st.start * 60_000), w: Math.max(2, X((st.start + st.min) * 60_000) - X(st.start * 60_000)) })) };
  }, [today, w, b.max]);

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.card, styles.heroRow]}>
        <Ring pct={Math.min(100, (minutes / goal) * 100)} big={String(minutes)} small={`of ${goal} min`} done={minutes >= goal} colors={colors} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.statusTitle}>{minutes >= goal ? 'Goal hit today' : `${left} more to go today`}</Text>
          <Text style={styles.small}>A brisk hill, a few flights of stairs or a hard interval gets you there.</Text>
          {b.max && <Text style={styles.pill}>Your zone: {b.max.zone} bpm and up</Text>}
        </View>
      </View>

      <View style={styles.card} onLayout={onLayout}>
        <Text style={styles.statusTitle}>Your heart rate today</Text>
        {!today ? (
          <ActivityIndicator color={colors.accent} />
        ) : !chart ? (
          <Text style={styles.small}>No heart rate yet today. It shows once your watch has synced to Health.</Text>
        ) : (
          <Svg width={w - 28} height={chart.H}>
            <Rect x={0} y={0} width={w} height={Math.max(0, chart.zoneY)} fill={withAlpha(BREATHLESS_ORANGE, 0.1)} />
            <Line x1={0} y1={chart.zoneY} x2={w} y2={chart.zoneY} stroke={BREATHLESS_ORANGE} strokeWidth={1} strokeDasharray="4 4" />
            {chart.stretches.map((st, i) => (
              <Rect key={i} x={st.x} y={0} width={st.w} height={Math.max(0, chart.zoneY)} fill={withAlpha(BREATHLESS_ORANGE, 0.3)} />
            ))}
            <Polyline points={chart.pts} fill="none" stroke="#c43c3c" strokeWidth={1.6} strokeLinejoin="round" />
            {chart.ticks.map((t) => (
              <SvgText key={t.label + t.x} x={t.x} y={chart.H - 3} fontSize={10} fill={withAlpha(colors.text, 0.55)}>
                {t.label}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>

      {today && today.stretches.length > 0 && (
        <View style={styles.card}>
          {today.stretches.map((st, i) => (
            <View key={i} style={[styles.whenRow, i > 0 && styles.whenLine]}>
              <Text style={styles.whenTime}>{clockOf(st.start)}</Text>
              <Text style={styles.whenWhat}>In your zone</Text>
              <Text style={styles.whenMin}>{st.min} min</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.spread}>
          <Text style={styles.statusTitle}>This week</Text>
          <Text style={styles.small}>
            {weekTotal} min · {atGoal} {atGoal === 1 ? 'day' : 'days'} at {goal}
          </Text>
        </View>
        <View style={styles.week}>
          {week.map((d) => {
            const hmax = Math.max(goal * 1.4, ...week.map((x) => x.minutes));
            return (
              <View key={d.key} style={styles.weekCol}>
                <View style={styles.weekBarBox}>
                  <View style={[styles.goalLine, { bottom: `${(goal / hmax) * 100}%` }]} />
                  <View
                    style={[
                      styles.weekBar,
                      { height: `${Math.max(2, (d.minutes / hmax) * 100)}%`, backgroundColor: d.minutes >= goal ? BREATHLESS_ORANGE : withAlpha(BREATHLESS_ORANGE, 0.35) },
                    ]}
                  />
                </View>
                <Text style={[styles.weekLabel, d.isToday && { fontFamily: font.headingSemibold, color: colors.text }]}>{d.label}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.statusTitle}>How it&rsquo;s counted</Text>
        <Text style={styles.small}>
          A minute counts when your heart rate is {Math.round(ZONE_SHARE * 100)}% of your max or more: about a 6 or 7 out of 10, where talking gets hard. Workouts or not, all day.
        </Text>
        <View style={styles.seg}>
          {(['watch', 'age'] as const).map((mode) => {
            const sel = prefs.maxMode === mode;
            return (
              <Pressable key={mode} onPress={() => setMode(mode)} style={[styles.segBtn, sel && styles.segOn]} accessibilityRole="radio" accessibilityState={{ checked: sel }}>
                <Text style={[styles.segText, sel && styles.segTextOn]}>
                  {mode === 'watch' ? `Max from your watch${b.max?.from === 'watch' ? `: ${b.max.max}` : ''}` : `From your age${prefs.maxMode === 'age' && b.max ? `: ${b.max.max}` : ''}`}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={age}
          onChangeText={(t) => setAge(t.replace(/[^0-9]/g, '').slice(0, 3))}
          onEndEditing={() => prefs.maxMode === 'age' && Number(age) >= 13 && Number(age) <= 100 && b.update(null, { age: Number(age) }).catch(() => {})}
          keyboardType="number-pad"
          placeholder="Your age"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          style={styles.input}
          accessibilityLabel="Your age"
        />
        <View style={styles.spread}>
          <Text style={styles.statusTitle}>Daily goal</Text>
          <View style={styles.stepper}>
            <Pressable onPress={() => setGoal(goal - 1)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="One minute less">
              <MinusIcon size={16} color={colors.accentActive} weight="bold" />
            </Pressable>
            <Text style={styles.stepValue}>{goal} min</Text>
            <Pressable onPress={() => setGoal(goal + 1)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="One minute more">
              <PlusIcon size={16} color={colors.accentActive} weight="bold" />
            </Pressable>
          </View>
        </View>
        <Pressable onPress={turnOff} style={styles.ghost} accessibilityRole="button">
          <Text style={[styles.ghostText, { color: colors.amber }]}>Turn off breathless minutes</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Ring({ pct, big, small, done, colors }: { pct: number; big: string; small: string; done: boolean; colors: Palette }) {
  const S = 104;
  const R = 44;
  const C = 2 * Math.PI * R;
  return (
    <Svg width={S} height={S}>
      <Circle cx={S / 2} cy={S / 2} r={R} stroke={withAlpha(colors.text, 0.1)} strokeWidth={10} fill="none" />
      {pct > 0 && (
        <Circle
          cx={S / 2}
          cy={S / 2}
          r={R}
          stroke={done ? colors.green : BREATHLESS_ORANGE}
          strokeWidth={10}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(C * pct) / 100} ${C}`}
          transform={`rotate(-90 ${S / 2} ${S / 2})`}
        />
      )}
      <SvgText x={S / 2} y={S / 2 + 4} textAnchor="middle" fontSize={26} fontWeight="800" fill={colors.text}>
        {big}
      </SvgText>
      <SvgText x={S / 2} y={S / 2 + 20} textAnchor="middle" fontSize={11} fill={withAlpha(colors.text, 0.6)}>
        {small}
      </SvgText>
    </Svg>
  );
}

type Styles = ReturnType<typeof makeStyles>;
// Orange text that reads on either look: deeper on Light, brighter on Dark.
function orangeText(colors: Palette): string {
  const hex = colors.bg.replace('#', '');
  const lum = hex.length >= 6 ? (parseInt(hex.slice(0, 2), 16) * 0.3 + parseInt(hex.slice(2, 4), 16) * 0.59 + parseInt(hex.slice(4, 6), 16) * 0.11) / 255 : 1;
  return lum < 0.5 ? '#f0895c' : '#b8481a';
}
function makeStyles(colors: Palette) {
  const orange = orangeText(colors);
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 6 },
    title: { flex: 1, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    scroll: { padding: 14, gap: 12, paddingBottom: 40 },
    card: { backgroundColor: colors.surface, borderRadius: 18, padding: 14, gap: 10 },
    heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    hero: { alignItems: 'center', gap: 10, paddingVertical: 8 },
    heroIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(BREATHLESS_ORANGE, 0.12) },
    heroTitle: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text, textAlign: 'center' },
    heroText: { fontSize: 15, color: withAlpha(colors.text, 0.65), textAlign: 'center', lineHeight: 21 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
    statusTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    pill: { alignSelf: 'flex-start', overflow: 'hidden', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 10, backgroundColor: withAlpha(BREATHLESS_ORANGE, 0.12), color: orange, fontSize: 12.5, fontFamily: font.headingSemibold },
    input: { minHeight: 46, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.15), borderRadius: 12, paddingHorizontal: 14, fontSize: 15, color: colors.text },
    whenRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
    whenLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    whenTime: { width: 72, fontSize: 13, color: withAlpha(colors.text, 0.6) },
    whenWhat: { flex: 1, fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    whenMin: { fontSize: 14, fontFamily: font.headingSemibold, color: orange },
    spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    week: { flexDirection: 'row', gap: 8, height: 110 },
    weekCol: { flex: 1, alignItems: 'center', gap: 4 },
    weekBarBox: { flex: 1, alignSelf: 'stretch', justifyContent: 'flex-end' },
    weekBar: { borderRadius: 5, alignSelf: 'stretch' },
    goalLine: { position: 'absolute', left: -4, right: -4, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: BREATHLESS_ORANGE },
    weekLabel: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    seg: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 13, color: colors.text, textAlign: 'center' },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.accent, 0.12) },
    stepValue: { minWidth: 60, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    bottom: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, gap: 4 },
    button: { minHeight: 54, borderRadius: 16, backgroundColor: BREATHLESS_ORANGE, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
    ghost: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    ghostText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.accentActive },
  });
}
