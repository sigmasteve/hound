import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getValleyUsage, type UsageThing, type ValleyUsage } from '../admin/valleyXpApi';
import { thingIcon } from './valleyThingIcons';

// Admin → Hound Game → What gets played (0512, mock VX1): over 7 or 30 days,
// what earned the most Valley XP and what was played most, side by side, top
// five and See all; tap a row for its other numbers. Then the day's cap and
// the days to Valley level 10. Totals only, test accounts left out.

const TOP = 5;

export function HoundGameUsageSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [days, setDays] = useState<7 | 30>(7);
  const [u, setU] = useState<ValleyUsage | null | undefined>(undefined);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    getValleyUsage(days)
      .then(setU)
      .catch(() => setU(null));
  }, [days]);
  useFocusEffect(load);

  if (u === undefined) return null;
  if (!u) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>What gets played</Text>
        <Text style={styles.note}>Not on this server yet (run 0512).</Text>
      </Card>
    );
  }

  const byXp = [...u.things].filter((t) => t.xp > 0).sort((a, b) => b.xp - a.xp);
  const byPlays = [...u.things].filter((t) => t.plays > 0).sort((a, b) => b.plays - a.plays);
  const n = all ? Math.max(byXp.length, byPlays.length) : TOP;
  const sel = open ? u.things.find((t) => t.id === open) : undefined;
  const since = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : null;

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={text.h4}>What gets played</Text>
      <View style={styles.row}>
        {([7, 30] as const).map((dd) => (
          <Pressable
            key={dd}
            onPress={() => setDays(dd)}
            accessibilityRole="button"
            accessibilityState={{ selected: days === dd }}
            style={[styles.chip, days === dd && { backgroundColor: colors.accent, borderColor: colors.accent }]}
          >
            <Text style={[styles.chipText, days === dd && { color: '#fff' }]}>{dd} days</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <Ranking
          title="⚡ Most XP"
          rows={byXp.slice(0, n)}
          value={(t) => short(t.xp)}
          size={(t) => t.xp / Math.max(1, byXp[0]?.xp ?? 1)}
          bar={colors.accent}
          onPick={setOpen}
          picked={open}
        />
        <Ranking
          title="🎮 Most played"
          rows={byPlays.slice(0, n)}
          value={(t) => `${short(t.plays)} · ${t.people}👤`}
          size={(t) => t.plays / Math.max(1, byPlays[0]?.plays ?? 1)}
          bar={colors.green}
          onPick={setOpen}
          picked={open}
        />
      </View>
      {Math.max(byXp.length, byPlays.length) > TOP && (
        <Pressable onPress={() => setAll((a) => !a)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>{all ? 'Top five ›' : `See all ${Math.max(byXp.length, byPlays.length)} ›`}</Text>
        </Pressable>
      )}
      {!byXp.length && !byPlays.length && <Text style={styles.note}>Nothing played in these days yet.</Text>}
      {sel && <Detail t={sel} days={u.days} />}
      <View style={styles.box}>
        <Text style={styles.boxTitle}>🎯 The day’s {u.cap.toLocaleString()}</Text>
        {u.big ? (
          <>
            <Line k="Hit the cap (people · days)" v={`${u.cappedPeople}`} />
            <Line k="Played on after the cap" v={`${u.playsAfterCap}`} />
          </>
        ) : (
          <Text style={styles.note}>Bigger Valley XP is off: the cap starts with it.</Text>
        )}
        <Line k="A usual day’s XP (people who earned some)" v={`${u.medianDayXp}`} />
        <Line
          k="🏁 Valley level 10"
          v={u.level10People ? `${u.level10People} · usually ${u.level10Days ?? '?'} days` : 'nobody yet'}
        />
      </View>
      <Text style={styles.note}>
        👀 Older game versions send only finished rounds: easier rounds, friend games, story parts and digs count from
        the game’s update{u.earnSince ? ` (first on ${since(u.earnSince)})` : ''}. XP by thing counts from
        {u.xpSince ? ` ${since(u.xpSince)}` : ' this update'}. Someone signed out isn’t counted until they sign in, and
        rounds left part way are never sent.
      </Text>
    </Card>
  );
}

function short(n: number) {
  return n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`;
}

function Ranking({
  title,
  rows,
  value,
  size,
  bar,
  onPick,
  picked,
}: {
  title: string;
  rows: UsageThing[];
  value: (t: UsageThing) => string;
  size: (t: UsageThing) => number;
  bar: string;
  onPick: (id: string | null) => void;
  picked: string | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.col}>
      <Text style={styles.colTitle}>{title}</Text>
      {rows.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => onPick(picked === t.id ? null : t.id)}
          accessibilityRole="button"
          accessibilityLabel={`${t.label}, ${value(t)}`}
          style={[styles.item, picked === t.id && { backgroundColor: withAlpha(colors.accent, 0.12) }]}
        >
          <Text style={styles.icon}>{thingIcon(t.id)}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>
              {t.label}
            </Text>
            <View style={[styles.bar, { width: `${Math.max(6, Math.round(size(t) * 100))}%`, backgroundColor: bar }]} />
          </View>
          <Text style={styles.val}>{value(t)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Detail({ t, days }: { t: UsageThing; days: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.box}>
      <Text style={styles.boxTitle}>
        {thingIcon(t.id)} {t.label}, {days} days
      </Text>
      <Line k="XP · people who earned it" v={`${t.xp.toLocaleString()} · ${t.xpPeople}`} />
      <Line k="Played · won · people" v={`${t.plays} · ${t.wins} · ${t.people}`} />
      <Line k="Free play · easier rounds" v={`${t.free} · ${t.easy}`} />
      <Line k="Played after the day was full" v={`${t.capped}`} />
    </View>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.line}>
      <Text style={styles.lineK}>{k}</Text>
      <Text style={styles.lineV}>{v}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    note: { fontSize: 12, color: withAlpha(colors.text, 0.6), lineHeight: 17 },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent, textAlign: 'right' },
    chip: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.2), borderRadius: 14, paddingHorizontal: 11, paddingVertical: 5 },
    chipText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    col: { flex: 1, gap: 4, padding: 8, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.04) },
    colTitle: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text, marginBottom: 2 },
    item: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingVertical: 3, paddingHorizontal: 2 },
    icon: { fontSize: 15, width: 20, textAlign: 'center' },
    name: { fontSize: 12, color: colors.text },
    bar: { height: 5, borderRadius: 3, marginTop: 2 },
    val: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    box: { gap: 2, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.04) },
    boxTitle: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text, marginBottom: 4 },
    line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 3 },
    lineK: { fontSize: 12.5, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    lineV: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'right' },
  });
}
