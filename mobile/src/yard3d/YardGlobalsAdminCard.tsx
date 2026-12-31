import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CaretDownIcon, CaretUpIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { PROP_NAMES, TODAY_SLOTS, adminSetYardGlobal, adminYardGlobals, propFor, type YardGlobalAdmin, type YardGlobalsOverview, type YardProp } from './yardGlobals';

// Global challenges On Today (0448) on Admin. Publish → Challenges → On Today:
// two slots (Steve, Dec 31 2026: "one or two things max"; TS1), a switch on
// each running or coming Global, its prop (Auto, by the game's kind, or one
// picked) and which slot it's in. Turning one on with both slots full asks
// which to replace. Overview → Games has the numbers: who saw it, tapped it, joined from it,
// and who's in one they never opened (added straight in and not found yet).

export function yardGlobalsSummary(o: YardGlobalsOverview): string {
  const on = o.globals.filter((g) => g.on).length;
  return `${on} on Today · ${o.week.seen.toLocaleString()} saw one this week · ${o.week.joined} joined from it`;
}

const PROPS: (YardProp | null)[] = [null, 'globe', 'green', 'cart', 'sign'];

export function YardGlobalsAdminCard({ editable, onLoaded }: { editable?: boolean; onLoaded?: (o: YardGlobalsOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<YardGlobalsOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const take = (x: YardGlobalsOverview) => {
    setO(x);
    setErr(null);
    loaded.current?.(x);
  };
  const load = useCallback(async () => {
    try {
      take(await adminYardGlobals());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const set = async (g: YardGlobalAdmin, on: boolean, prop: YardProp | null, order?: number) => {
    setBusy(g.id);
    try {
      take(await adminSetYardGlobal(g.id, on, prop, order));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_yard_globals') ? 'Run 0448 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const live = (g: YardGlobalAdmin) => new Date(g.endsAt).getTime() > Date.now();
  const onList = o.globals.filter((g) => g.on && live(g)).sort((a, b) => a.order - b.order);
  // Swap a featured one with its neighbour in the order.
  const move = async (i: number, d: -1 | 1) => {
    const a = onList[i];
    const b = onList[i + d];
    if (!a || !b) return;
    setBusy(a.id);
    try {
      await adminSetYardGlobal(a.id, true, a.prop, b.order);
      take(await adminSetYardGlobal(b.id, true, b.prop, a.order));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  // Turn one on: into the next empty slot, or, with both full, in place of the
  // one picked (it takes that slot's place in the order).
  const turnOn = (g: YardGlobalAdmin) => {
    if (onList.length < TODAY_SLOTS) return set(g, true, g.prop);
    const replace = async (old: YardGlobalAdmin) => {
      setBusy(g.id);
      try {
        await adminSetYardGlobal(old.id, false, old.prop);
        take(await adminSetYardGlobal(g.id, true, g.prop, old.order));
      } catch (e) {
        Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
      } finally {
        setBusy(null);
      }
    };
    Alert.alert('Both slots are full', `Put “${g.name}” in place of:`, [
      ...onList.slice(0, TODAY_SLOTS).map((old, i) => ({ text: `Slot ${i + 1}: ${old.name}`, onPress: () => void replace(old) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  if (editable) {
    const rest = o.globals.filter((g) => live(g) && !g.on);
    return (
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={styles.h}>On Today</Text>
        <Text style={styles.sub}>
          Two slots. Slot 1 is offered first, in Try this and as the prop on the yard’s driveway, then slot 2 to anyone already in slot 1. Nothing
          else is ever added. Globals left off show only in the Games tab’s red count. Anyone already in a Global keeps it in Your games either way.
        </Text>
        {[...onList, ...rest].map((g) => {
          const i = onList.indexOf(g);
          const auto = propFor(g.kind, g.worldTour, null);
          return (
            <View key={g.id} style={[styles.global, g.on && { borderColor: withAlpha('#7a5cc7', 0.5) }]}>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.label} numberOfLines={1}>
                    {g.name}
                  </Text>
                  {g.on && i >= 0 ? (
                    <Text style={[styles.slot, i >= TODAY_SLOTS && { color: colors.amber }]}>
                      {i < TODAY_SLOTS ? `SLOT ${i + 1}` : 'NOT SHOWN: ONLY 2 SLOTS, TURN ONE OFF'}
                    </Text>
                  ) : null}
                  <Text style={styles.sub}>
                    {g.players.toLocaleString()} players{new Date(g.startsAt).getTime() > Date.now() ? ' · not started' : ''}
                  </Text>
                </View>
                {g.on && i >= 0 ? (
                  <View style={styles.arrows}>
                    <Pressable onPress={() => move(i, -1)} disabled={i === 0 || !!busy} hitSlop={6} accessibilityLabel="Earlier in the order">
                      <CaretUpIcon size={18} color={withAlpha(colors.text, i === 0 ? 0.2 : 0.7)} />
                    </Pressable>
                    <Pressable onPress={() => move(i, 1)} disabled={i === onList.length - 1 || !!busy} hitSlop={6} accessibilityLabel="Later in the order">
                      <CaretDownIcon size={18} color={withAlpha(colors.text, i === onList.length - 1 ? 0.2 : 0.7)} />
                    </Pressable>
                  </View>
                ) : null}
                <Switch
                  value={g.on}
                  disabled={busy === g.id}
                  onValueChange={(v) => (v ? turnOn(g) : set(g, false, g.prop))}
                  trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
                  ios_backgroundColor={withAlpha(colors.text, 0.3)}
                />
              </View>
              {g.on ? (
                <View style={styles.chips}>
                  {PROPS.map((p) => {
                    const sel = g.prop === p;
                    return (
                      <Pressable
                        key={p ?? 'auto'}
                        onPress={() => !sel && set(g, true, p)}
                        disabled={!!busy}
                        style={[styles.chip, sel && { backgroundColor: '#7a5cc7', borderColor: '#7a5cc7' }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={[styles.chipText, sel && { color: '#fff' }]}>{p ? PROP_NAMES[p] : `Auto · ${PROP_NAMES[auto]}`}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
        {o.globals.filter(live).length === 0 ? <Text style={styles.sub}>No Globals running or coming up.</Text> : null}
        <Text style={styles.sub}>{yardGlobalsSummary(o)}</Text>
      </View>
    );
  }

  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const shown = o.globals.filter((g) => g.on || g.seen > 0);
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.sub}>Switches and props on Publish → Challenges → On Today.</Text>
      <Text style={styles.h}>This week</Text>
      <View style={styles.stats}>
        {stat(o.week.seen, 'saw one')}
        {stat(o.week.tapped, 'tapped it')}
        {stat(o.week.joined, 'joined from it')}
      </View>
      {shown.length === 0 ? <Text style={styles.sub}>Nothing in the yard yet.</Text> : null}
      {shown.map((g) => (
        <View key={g.id} style={styles.global}>
          <Text style={styles.label} numberOfLines={1}>
            {g.name}
            {g.on && live(g) ? '' : ' (out of the yard)'}
          </Text>
          <Text style={styles.sub}>
            {PROP_NAMES[g.prop ?? propFor(g.kind, g.worldTour, null)]} · {g.players} players · {g.seen} saw it · {g.tapped} tapped · {g.joined} joined from it
          </Text>
          <Text style={styles.sub}>
            {g.unopened} in it and never opened it{g.unopened ? ' (they see “You’re in!”)' : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, padding: 14, gap: 12 },
    err: { color: colors.amber, fontSize: 13 },
    h: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    label: { fontSize: 14, color: colors.text, fontFamily: font.headingSemibold },
    slot: { fontSize: 10.5, letterSpacing: 0.8, color: '#7a5cc7', fontFamily: font.headingSemibold },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    arrows: { gap: 2 },
    global: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1) },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.2) },
    chipText: { fontSize: 12.5, color: colors.text },
  });
}
