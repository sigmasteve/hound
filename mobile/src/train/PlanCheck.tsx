import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { distanceUnit } from '../units/distance';
import { distText, easeWeek } from './plan';
import { askCheckin, checkinOf, noteRaceCheck, type CheckItem, type Checkin, type Fix, type FixId, type PlanCheck } from './planCheck';
import { easeWeekOnServer, getRaceState, type RaceState } from './trainApi';

// Your hound checks your race plan (0410; AiPlan1-4 on
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Red is highlighted, never a
// stop: Start still works ("Start my plan anyway").

const RED = '#e5585e';
const DISCLAIMER = 'Your hound’s AI sees only your plan’s numbers, never your name. Not medical advice: listen to your body.';

function levelColors(level: CheckItem['level'], colors: Palette) {
  const c = level === 'red' ? RED : level === 'amber' ? colors.amber : colors.green;
  return { c, bg: withAlpha(c, level === 'red' ? 0.18 : 0.15), icon: level === 'red' ? '⛔' : level === 'amber' ? '⚠' : '✓' };
}

function HoundHead({ title, sub, styles }: { title: string; sub: string; styles: Styles }) {
  return (
    <View style={styles.head}>
      <View style={styles.face}>
        <Text style={{ fontSize: 20 }}>🐕</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.headTitle}>{title}</Text>
        <Text style={styles.small}>{sub}</Text>
      </View>
    </View>
  );
}

// Before you start: checking, then the flags with their fixes.
export function PlanCheckCard({
  check,
  checking,
  stale,
  houndName,
  fixes,
  onFix,
}: {
  check: PlanCheck | null;
  checking: boolean;
  stale: boolean;
  houndName: string | null;
  fixes: Fix[];
  onFix: (f: Fix) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const who = houndName || 'Your hound';
  if (checking) {
    return (
      <View style={styles.card} accessibilityLiveRegion="polite">
        <HoundHead title={`${who} is checking your plan…`} sub="A couple of seconds" styles={styles} />
        <View style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </View>
    );
  }
  if (!check) return null;
  const byId = new Map(fixes.map((f) => [f.id, f]));
  const good = check.verdict === 'good';
  return (
    <View style={[styles.card, stale && { opacity: 0.55 }]}>
      <HoundHead
        title={good ? 'Looks right for you' : `${who} checked your plan`}
        sub={stale ? 'You changed it: Start checks it again' : good ? `${who} checked your plan` : 'Looked at your numbers, like a coach would'}
        styles={styles}
      />
      {check.items.map((it, i) => {
        const lc = levelColors(it.level, colors);
        const its = it.fixes.map((f) => byId.get(f as FixId)).filter(Boolean) as Fix[];
        return (
          <View key={i} style={[styles.item, { backgroundColor: lc.bg }, it.level === 'red' && { borderWidth: 1.5, borderColor: RED }]}>
            <View style={styles.itemRow}>
              <Text style={[styles.icon, { color: lc.c }]}>{lc.icon}</Text>
              <Text style={styles.itemTitle}>{it.title}</Text>
            </View>
            <Text style={styles.why}>{it.why}</Text>
            {its.length > 0 && !stale && (
              <View style={styles.fixRow}>
                {its.map((f, j) => (
                  <Pressable
                    key={f.id}
                    onPress={() => onFix(f)}
                    style={[styles.fix, j === 0 ? { backgroundColor: it.level === 'red' ? colors.accent : colors.amber } : { borderWidth: 1.5, borderColor: colors.accent }]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.fixText, { color: j === 0 ? '#fff' : colors.accentActive }]}>{f.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
      <Text style={styles.tiny}>{DISCLAIMER}</Text>
    </View>
  );
}

// The Monday check-in: what this week's plan says (from race_plan_state),
// asked once when it's due.
export function useCheckin(state: RaceState | null): Checkin | null {
  const asked = useRef<string | null>(null);
  const [fresh, setFresh] = useState<Checkin | null>(null);
  const due = !!state?.plan && state.plan.status === 'active' && !!state.checkin?.due;
  const key = state?.plan ? `${state.plan.id}:${state.checkin?.week ?? ''}` : null;
  useEffect(() => {
    if (!due || !key || asked.current === key) return;
    asked.current = key;
    askCheckin().then((c) => {
      if (c) setFresh(c);
      getRaceState().catch(() => {});
    });
  }, [due, key]);
  return checkinOf(state?.checkin) ?? fresh;
}

export function checkinWaiting(c: Checkin | null): boolean {
  return !!c && !c.acted;
}

export function CheckinCard({ checkin, state, houndName }: { checkin: Checkin; state: RaceState; houndName: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const unit = distanceUnit();
  const plan = state.plan!;
  const thisWeek = (state.workouts ?? []).filter((w) => w.week === checkin.week);
  const lastLongest = Math.max(0, ...(state.workouts ?? []).filter((w) => w.week === checkin.week - 1 && w.done).map((w) => w.done_mi ?? w.miles));
  const eased = useMemo(
    () =>
      easeWeek(thisWeek, {
        distance: plan.distance,
        race_mi: plan.race_mi,
        style: plan.style,
        level: plan.level,
        easy_pace_s: plan.easy_pace_s,
        goal_pace_s: plan.goal_pace_s,
        unit,
        lastLongestDoneMi: lastLongest,
      }),
    [JSON.stringify(thisWeek), lastLongest], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Acted on before (or Keep / Got it just now): gone; just eased: says so.
  if ((checkin.acted && done !== 'ease') || done === 'keep' || done === 'seen') return null;
  const light = checkin.tone === 'light';
  const lc = levelColors(light ? 'amber' : 'green', colors);
  const canEase = light && checkin.result.ease && eased.length > 0 && !done;
  const before = new Map(thisWeek.map((w) => [w.id, w]));
  const ease = async () => {
    setBusy(true);
    try {
      await easeWeekOnServer(checkin.id, eased);
      setDone('ease');
    } catch (e) {
      Alert.alert('Couldn’t ease it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const close = (what: 'keep' | 'seen') => {
    noteRaceCheck(checkin.id, what);
    setDone(what);
  };
  return (
    <View style={styles.card}>
      <HoundHead title="Monday check-in" sub={`${houndName || 'Your hound'} looked at last week`} styles={styles} />
      <View style={[styles.item, { backgroundColor: lc.bg }]}>
        <View style={styles.itemRow}>
          <Text style={[styles.icon, { color: lc.c }]}>{light ? '⚠' : '💪'}</Text>
          <Text style={styles.itemTitle}>{checkin.result.title}</Text>
        </View>
        <Text style={styles.why}>{checkin.result.why}</Text>
        {done === 'ease' ? (
          <Text style={[styles.why, { fontFamily: font.headingSemibold }]}>Eased: this week’s runs are lighter. Race day stays the same.</Text>
        ) : canEase ? (
          <>
            <Text style={styles.why}>
              <Text style={{ fontFamily: font.headingSemibold }}>Ease this week: </Text>
              {eased.map((e) => `${e.title} (was ${distText(before.get(e.id)?.miles ?? e.miles, unit)})`).join(', ')}. Race day stays.
            </Text>
            <View style={styles.fixRow}>
              <Pressable onPress={ease} disabled={busy} style={[styles.fix, { backgroundColor: colors.amber }, busy && { opacity: 0.5 }]} accessibilityRole="button">
                <Text style={[styles.fixText, { color: '#fff' }]}>{busy ? 'Easing…' : 'Ease this week'}</Text>
              </Pressable>
              <Pressable onPress={() => close('keep')} style={[styles.fix, { borderWidth: 1.5, borderColor: colors.accent }]} accessibilityRole="button">
                <Text style={[styles.fixText, { color: colors.accentActive }]}>Keep the plan</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <View style={styles.fixRow}>
            <Pressable onPress={() => close(light ? 'keep' : 'seen')} style={[styles.fix, { borderWidth: 1.5, borderColor: colors.accent }]} accessibilityRole="button">
              <Text style={[styles.fixText, { color: colors.accentActive }]}>Got it</Text>
            </Pressable>
          </View>
        )}
      </View>
      <Text style={styles.tiny}>{DISCLAIMER}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, padding: 12, gap: 8, backgroundColor: colors.surface },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    face: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.amber, 0.25) },
    headTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6), lineHeight: 17 },
    tiny: { fontSize: 11, color: withAlpha(colors.text, 0.55), lineHeight: 15 },
    loading: { height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    item: { borderRadius: 12, padding: 10, gap: 4 },
    itemRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
    icon: { fontSize: 13, lineHeight: 19, width: 16 },
    itemTitle: { flex: 1, fontFamily: font.headingSemibold, fontSize: 14, lineHeight: 19, color: colors.text },
    why: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.78), paddingLeft: 22 },
    fixRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 22, marginTop: 4 },
    fix: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center' },
    fixText: { fontFamily: font.headingSemibold, fontSize: 13.5 },
  });
}
