import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';
import { rowToSummary, type AdminUserRow, type AdminUserSummary } from '../admin/adminApi';

// Admin → Overview → Status → Return rates (0509): of the people who joined
// on a day, how many opened Hound again exactly 1, 7 and 30 days later, on
// their own calendar day. Admin only. The big three are the last 90 days'
// joiners; then each join week (or day), and a tap lists who joined and which
// of the three days they came back.

type Rate = { back: number; of: number };
type Group = { from: string; to: string; joined: number; d1: Rate; d7: Rate; d30: Rate | null };
export interface ReturnRates {
  since: string | null;
  recent: { joined: number; d1: Rate; d7: Rate; d30: Rate };
  all: { joined: number; d1: Rate; d7: Rate; d30: Rate };
  weeks: Group[];
  days: Group[];
}
type Person = AdminUserSummary & { joinedOn: string; d1: boolean | null; d7: boolean | null; d30: boolean | null; lastOpen: string | null };

const rate = (r: any): Rate => ({ back: Number(r?.back ?? 0), of: Number(r?.of ?? 0) });

function parse(d: any): ReturnRates {
  const part = (p: any) => ({ joined: Number(p?.joined ?? 0), d1: rate(p?.d1), d7: rate(p?.d7), d30: rate(p?.d30) });
  return {
    since: d?.since ?? null,
    recent: part(d?.recent),
    all: part(d?.all),
    weeks: ((d?.weeks ?? []) as any[]).map((w) => ({ from: w.from, to: w.to, joined: Number(w.joined ?? 0), d1: rate(w.d1), d7: rate(w.d7), d30: rate(w.d30) })),
    days: ((d?.days ?? []) as any[]).map((w) => ({ from: w.day, to: w.day, joined: Number(w.joined ?? 0), d1: rate(w.d1), d7: rate(w.d7), d30: null })),
  };
}

const pctOf = (r: Rate) => (r.of > 0 ? Math.round((r.back / r.of) * 100) : null);

export function returnRatesSummary(o: ReturnRates): string {
  const p = (r: Rate) => (pctOf(r) == null ? '–' : `${pctOf(r)}%`);
  return `Day 1 ${p(o.recent.d1)} · Day 7 ${p(o.recent.d7)} · Day 30 ${p(o.recent.d30)}`;
}

function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ReturnRatesAdminCard({
  onLoaded,
  onOpenUser,
}: {
  onLoaded?: (o: ReturnRates) => void;
  onOpenUser?: (u: AdminUserSummary) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<ReturnRates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [by, setBy] = useState<'weeks' | 'days'>('weeks');
  const [picked, setPicked] = useState<Group | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    if (!supabase) return;
    Promise.resolve(supabase.rpc('admin_return_rates'))
      .then(({ data: d, error: e }) => {
        if (e) throw new Error(/admin_return_rates/.test(e.message) ? 'Run 0509_return_rates.sql first.' : e.message);
        const o = parse(d);
        setData(o);
        setError(null);
        loaded.current?.(o);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load the return rates.'));
  }, []);
  useFocusEffect(load);

  const pick = (g: Group) => {
    if (picked?.from === g.from && picked?.to === g.to) {
      setPicked(null);
      return;
    }
    setPicked(g);
    setPeople(null);
    setPeopleError(null);
    if (!supabase) return;
    Promise.resolve(supabase.rpc('admin_return_people', { p_from: g.from, p_to: g.to }))
      .then(({ data: d, error: e }) => {
        if (e) throw new Error(e.message);
        setPeople(
          ((d ?? []) as any[]).map((r) => ({
            ...rowToSummary(r as AdminUserRow),
            joinedOn: r.joined_on,
            d1: r.d1 ?? null,
            d7: r.d7 ?? null,
            d30: r.d30 ?? null,
            lastOpen: r.last_open ?? null,
          })),
        );
      })
      .catch((e) => setPeopleError(e instanceof Error ? e.message : 'Couldn’t load who joined.'));
  };

  // A share as a bar: filled for who came back, faint for the rest, nothing
  // while no one's day has come yet.
  const bar = (r: Rate | null, color: string) => {
    const p = r ? pctOf(r) : null;
    return (
      <View style={styles.cell}>
        <Text style={[styles.cellPct, p == null && { color: withAlpha(colors.text, 0.35) }]}>{p == null ? '–' : `${p}%`}</Text>
        <View style={styles.track}>{p != null && <View style={[styles.fill, { width: `${Math.max(p, 2)}%`, backgroundColor: color }]} />}</View>
        {r && r.of > 0 ? <Text style={styles.cellSub}>{r.back}/{r.of}</Text> : null}
      </View>
    );
  };

  const dot = (v: boolean | null, label: string) => (
    <View style={styles.dotWrap} accessibilityLabel={`${label}: ${v == null ? 'not yet' : v ? 'came back' : 'didn’t'}`}>
      <View
        style={[
          styles.dot,
          v == null
            ? { borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.25) }
            : { backgroundColor: v ? colors.green : withAlpha(colors.text, 0.18) },
        ]}
      />
      <Text style={styles.dotLabel}>{label}</Text>
    </View>
  );

  const DAY_COLORS = [colors.accent, colors.green, colors.amber];

  return (
    <Card style={{ gap: 14 }} elevated={false}>
      <Text style={text.h4}>Return rates</Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.bigRow}>
            {(
              [
                ['Day 1', data.recent.d1],
                ['Day 7', data.recent.d7],
                ['Day 30', data.recent.d30],
              ] as const
            ).map(([label, r], i) => {
              const p = pctOf(r);
              return (
                <View key={label} style={styles.big}>
                  <Text style={[styles.bigPct, { color: p == null ? withAlpha(colors.text, 0.35) : DAY_COLORS[i] }]}>
                    {p == null ? '–' : `${p}%`}
                  </Text>
                  <Text style={styles.bigLabel}>{label}</Text>
                  <Text style={styles.cellSub}>{r.of > 0 ? `${r.back} of ${r.of}` : 'not yet'}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.footNote}>
            People who joined in the last 90 days ({data.recent.joined}) and opened Hound again exactly that many days later.
            All time: Day 1 {pctOf(data.all.d1) ?? '–'}% · Day 7 {pctOf(data.all.d7) ?? '–'}% · Day 30 {pctOf(data.all.d30) ?? '–'}%.
          </Text>

          <View style={styles.chips}>
            {(['weeks', 'days'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => {
                  setBy(k);
                  setPicked(null);
                }}
                style={[styles.chip, by === k && { backgroundColor: withAlpha(colors.accent, 0.18), borderColor: colors.accent }]}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, by === k && { color: colors.accent }]}>{k === 'weeks' ? 'By join week' : 'By join day'}</Text>
              </Pressable>
            ))}
          </View>

          <View>
            <View style={[styles.row, { borderTopWidth: 0, paddingBottom: 4 }]}>
              <Text style={[styles.when, styles.head]}>Joined</Text>
              <Text style={[styles.cell, styles.head]}>Day 1</Text>
              <Text style={[styles.cell, styles.head]}>Day 7</Text>
              {by === 'weeks' && <Text style={[styles.cell, styles.head]}>Day 30</Text>}
            </View>
            {(by === 'weeks' ? data.weeks : data.days).map((g) => {
              const open = picked?.from === g.from && picked?.to === g.to;
              return (
                <View key={g.from}>
                  <Pressable
                    onPress={() => g.joined > 0 && pick(g)}
                    style={({ pressed }) => [styles.row, open && { backgroundColor: withAlpha(colors.accent, 0.08) }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                  >
                    <View style={styles.when}>
                      <Text style={styles.whenText}>{by === 'weeks' ? `Week of ${shortDay(g.from)}` : shortDay(g.from)}</Text>
                      <Text style={styles.cellSub}>{g.joined} joined</Text>
                    </View>
                    {bar(g.d1, DAY_COLORS[0])}
                    {bar(g.d7, DAY_COLORS[1])}
                    {by === 'weeks' && bar(g.d30, DAY_COLORS[2])}
                  </Pressable>
                  {open ? (
                    <View style={styles.people}>
                      {peopleError ? (
                        <Text style={styles.loadError}>{peopleError}</Text>
                      ) : !people ? (
                        <ActivityIndicator color={colors.accent} />
                      ) : (
                        people.map((p) => (
                          <Pressable
                            key={p.id}
                            onPress={() => onOpenUser?.(p)}
                            style={({ pressed }) => [styles.person, pressed && { opacity: 0.7 }]}
                            accessibilityRole="button"
                          >
                            <Avatar initials={p.displayInitials} tint={TINT_A} size={28} fontSize={10} frameId={p.frameId} backgroundId={p.backgroundId} iconId={p.iconId} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.whenText} numberOfLines={1}>
                                {p.displayName}
                              </Text>
                              <Text style={styles.cellSub}>
                                Joined {shortDay(p.joinedOn)}
                                {p.lastOpen ? ` · last open ${shortDay(p.lastOpen)}` : ''}
                              </Text>
                            </View>
                            {dot(p.d1, '1')}
                            {dot(p.d7, '7')}
                            {dot(p.d30, '30')}
                          </Pressable>
                        ))
                      )}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          <Text style={styles.footNote}>
            Each person’s own calendar day. A day counts once it’s over: someone who joined yesterday has no Day 1 yet. Test
            accounts, the default friend and accounts made in the hound game are left out. Tap a row for who.
            {data.since ? ` Every open is counted from ${shortDay(data.since)}; before that only the daily bonus marks one, so older weeks may read low.` : ''}
          </Text>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    bigRow: { flexDirection: 'row', gap: 8 },
    big: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    bigPct: { fontFamily: font.heading, fontSize: 28 },
    bigLabel: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    chips: { flexDirection: 'row', gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    chipText: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    head: { fontFamily: font.headingSemibold, fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    when: { width: 104 },
    whenText: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    cell: { flex: 1, minWidth: 0 },
    cellPct: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    cellSub: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    track: { height: 5, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden', marginVertical: 2 },
    fill: { height: 5, borderRadius: 3 },
    people: { paddingLeft: 8, paddingBottom: 6, gap: 2 },
    person: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
    dotWrap: { alignItems: 'center', width: 22 },
    dot: { width: 12, height: 12, borderRadius: 6 },
    dotLabel: { fontSize: 9.5, color: withAlpha(colors.text, 0.5) },
  });
}
