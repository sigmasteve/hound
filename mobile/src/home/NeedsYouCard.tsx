import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BellRingingIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ActRow } from '../games/JoinRows';
import { noteJoin } from '../games/joinable';
import { sectionCard, sectionColor } from './sections';

// Needs you, back as its own card on Today (Dec 2026; Steve: "It looks like
// 'Needs you' get embedded or hidden under 'Your games' ... folks may not open
// that up"; Inv1 on the design canvas). Above Your day, always open, only while
// something waits on you: invites, games in your clubs, friend requests, a pack
// fast or Move together. Each row has its one button; holding it offers the
// other answer (Decline, Not now). Its ✕ only hides the row from Today, on this
// phone (Steve, Dec 2026: "The Today screen is all about quick actions, so hide
// if X is clicked. The join tab is intentional, so decline if X is clicked"):
// the invite stays in Games → Join, its count on the Games tab, and the ✕ there
// declines. Two show at a time ("only show 2 at a time, and as they click Join
// or 'x', the other ones can come up"), with See all for the rest. Not now
// hides the whole card till tomorrow on this phone.

export interface NeedsRow {
  key: string;
  icon: React.ReactNode;
  title: string;
  sub?: string | null;
  label: string;
  quiet?: boolean;
  busy?: boolean;
  onPress: () => void;
  onHold?: () => void;
}

// Rows shown before See all.
const SHOWN = 2;

const notNowKey = (uid: string) => `hound.today.needsNotNow.${uid}`;
const today = () => new Date().toDateString();

// Hidden today by Not now? null until read (so it doesn't flash).
export function useNeedsNotNow(userId: string | null | undefined): { hidden: boolean | null; notNow: () => void } {
  const [day, setDay] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!userId) return;
    AsyncStorage.getItem(notNowKey(userId))
      .then((v) => setDay(v))
      .catch(() => setDay(null));
  }, [userId]);
  return {
    hidden: day === undefined ? null : day === today(),
    notNow: () => {
      if (!userId) return;
      setDay(today());
      AsyncStorage.setItem(notNowKey(userId), today()).catch(() => {});
      noteJoin('today', 'not_now');
    },
  };
}

const hiddenKey = (uid: string) => `hound.today.needsHidden.${uid}`;

// Rows hidden from Today by their ✕, by key, kept on this phone. A key that's
// gone (joined, declined elsewhere, ended) drops off the list as the next one
// is hidden. null until read.
export function useNeedsHidden(userId: string | null | undefined): {
  hidden: Set<string> | null;
  hide: (key: string, present: string[]) => void;
} {
  const [hidden, setHidden] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!userId) return;
    AsyncStorage.getItem(hiddenKey(userId))
      .then((v) => setHidden(new Set(v ? (JSON.parse(v) as string[]) : [])))
      .catch(() => setHidden(new Set()));
  }, [userId]);
  return {
    hidden,
    hide: (key, present) => {
      if (!userId) return;
      const now = new Set(present);
      const next = new Set([...(hidden ?? [])].filter((k) => now.has(k)));
      next.add(key);
      setHidden(next);
      AsyncStorage.setItem(hiddenKey(userId), JSON.stringify([...next])).catch(() => {});
      noteJoin('today', 'not_now');
    },
  };
}

export function NeedsYouCard({
  rows,
  onNotNow,
  onHide,
}: {
  rows: NeedsRow[];
  onNotNow: () => void;
  // The ✕ on a row: hide it from Today (never a decline).
  onHide: (key: string) => void;
}) {
  const { colors, mode } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const seen = rows.length > 0;
  useEffect(() => {
    if (seen) noteJoin('today', 'seen');
  }, [seen]);
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  // Games' purple (Steve, Dec 2026: "Needs you for Games, should follow the
  // color scheme for games"); the Join buttons keep the orange that acts.
  const tint = sectionColor('games', mode);
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <View style={[s.card, sectionCard('games', colors, mode)]}>
      <View style={s.head}>
        <View style={[s.chip, { backgroundColor: withAlpha(tint, 0.18) }]}>
          <BellRingingIcon size={13} color={tint} weight="fill" />
        </View>
        <Text style={[s.kicker, { color: tint }]}>NEEDS YOU · {rows.length}</Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={onNotNow} hitSlop={10} accessibilityRole="button" accessibilityLabel="Not now: hide this till tomorrow">
          <Text style={s.notNow}>Not now</Text>
        </Pressable>
      </View>
      {shown.map((r, i) => (
        <ActRow
          key={r.key}
          first={i === 0}
          icon={r.icon}
          title={r.title}
          sub={r.sub}
          label={r.label}
          quiet={r.quiet}
          busy={r.busy}
          onPress={r.onPress}
          onHold={r.onHold}
          onDismiss={() => onHide(r.key)}
          dismissLabel="Hide from Today"
        />
      ))}
      {rows.length > SHOWN && (
        <Pressable onPress={() => setAll((a) => !a)} hitSlop={6} accessibilityRole="button">
          <Text style={s.more}>{all ? 'Show less' : `+${rows.length - SHOWN} more · See all`}</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 2 },
    chip: { width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    kicker: { fontSize: 12, letterSpacing: 0.8, fontFamily: font.heading },
    notNow: { fontSize: 12.5, color: withAlpha(colors.text, 0.55), fontFamily: font.body },
    more: { fontSize: 13, color: withAlpha(colors.text, 0.7), fontFamily: font.headingSemibold, paddingVertical: 6 },
  });
}
