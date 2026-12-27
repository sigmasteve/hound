import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LightbulbIcon, QuestionIcon, XIcon } from 'phosphor-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Text } from './Text';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// "How to play" for a game (0336; Steve's sister, Dec 2026: "it would be
// good to describe how to play for some of the games"). The card shows once:
// closing it (Got it or ✕), or playing on past it (Steve, Dec 2026: a player
// tapped Play with the card up and it came back before every dunk, since she
// never closed it), is kept on the phone against the guide's version, so it
// stays away until the guide changes (bump `version` when the game does) and
// then shows once more. The ? button opens it any time. Seen, closed and
// opened again are counted for Admin (note_howto); playing past it isn't a
// close, so Admin's closed count stays the people who tapped it.

export interface HowToGuide {
  // The game: 'fetch_trail', ... (the key for the phone and Admin).
  id: string;
  // Bump when the game changes, so everyone sees the guide again once.
  version: number;
  title?: string;
  steps: { icon: React.ReactNode; text: string }[];
}

const key = (id: string) => `hound.howto.${id}`;

// Each open guide's way to stop showing for the rest of the visit, for the card
// to call when the game moves on with it still up.
const passers = new Map<string, () => void>();

// Seen long enough to count as seen: a card that flashes past (a re-render, a
// quick back) doesn't.
const SEEN_MS = 1500;

function note(game: string, action: 'shown' | 'closed' | 'reopened', version: number) {
  if (!supabase) return;
  supabase.rpc('note_howto', { p_game: game, p_action: action, p_version: version }).then(
    () => {},
    () => {},
  );
}

// Whether the guide is showing, and how to close or reopen it.
export function useHowToPlay(guide: HowToGuide) {
  // null until the phone has answered, so the card never flashes.
  const [open, setOpen] = useState<boolean | null>(null);
  const shownOnce = useRef(false);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key(guide.id))
      .then((v) => live && setOpen(v !== String(guide.version)))
      .catch(() => live && setOpen(true));
    return () => {
      live = false;
    };
  }, [guide.id, guide.version]);
  useEffect(() => {
    if (open && !shownOnce.current) {
      shownOnce.current = true;
      note(guide.id, 'shown', guide.version);
    }
  }, [open, guide.id, guide.version]);
  const close = useCallback(() => {
    setOpen(false);
    AsyncStorage.setItem(key(guide.id), String(guide.version)).catch(() => {});
    note(guide.id, 'closed', guide.version);
  }, [guide.id, guide.version]);
  const reopen = useCallback(() => {
    setOpen(true);
    note(guide.id, 'reopened', guide.version);
  }, [guide.id, guide.version]);
  // Played on past it: it's been seen, so it doesn't come back this visit (the
  // card itself keeps it on the phone).
  useEffect(() => {
    const pass = () => setOpen(false);
    passers.set(guide.id, pass);
    return () => {
      if (passers.get(guide.id) === pass) passers.delete(guide.id);
    };
  }, [guide.id]);
  return { open: open === true, close, reopen };
}

// The card, laid over the game's view.
export function HowToPlayCard({ guide, onClose }: { guide: HowToGuide; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Gone without Got it or ✕ (the game started, or the screen closed) after
  // being up a moment: seen, so it isn't shown again until the guide changes.
  const closedRef = useRef(false);
  useEffect(() => {
    const since = Date.now();
    return () => {
      if (closedRef.current || Date.now() - since < SEEN_MS) return;
      AsyncStorage.setItem(key(guide.id), String(guide.version)).catch(() => {});
      passers.get(guide.id)?.();
    };
  }, [guide.id, guide.version]);
  const close = () => {
    closedRef.current = true;
    onClose();
  };
  // Ideas for Hound (0438): an idea for this game, straight from its guide.
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const gameName = (guide.title ?? '').replace(/^How to play\s*/i, '').trim() || undefined;
  const idea = () => {
    close();
    supabase && Promise.resolve(supabase.rpc('note_idea', { p_action: 'howto_bulb' })).catch(() => {});
    nav.navigate('Ideas', { suggest: true, topic: 'game', game: gameName });
  };
  return (
    <View style={styles.wrap} accessibilityViewIsModal>
      <View style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.title}>{guide.title ?? 'How to play'}</Text>
          <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close how to play">
            <XIcon size={20} color={withAlpha(colors.text, 0.7)} />
          </Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 7 }} showsVerticalScrollIndicator={false}>
          {guide.steps.map((s, i) => (
            <View key={i} style={styles.step}>
              <View style={styles.icon}>{s.icon}</View>
              <Text style={styles.text}>{s.text}</Text>
            </View>
          ))}
        </ScrollView>
        <Button label="Got it" variant="primary" block onPress={close} />
        <Text style={styles.foot}>The ? brings this back any time.</Text>
        <Pressable onPress={idea} hitSlop={8} style={styles.idea} accessibilityRole="button" accessibilityLabel="Suggest an idea for this game">
          <LightbulbIcon size={14} color={colors.accentActive} weight="fill" />
          <Text style={[styles.foot, { color: colors.accentActive }]}>Got an idea for this game?</Text>
        </Pressable>
      </View>
    </View>
  );
}

// The round ? that opens it again.
export function HowToPlayButton({ onPress, style }: { onPress: () => void; style?: object }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={[{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,20,32,0.6)' }, style]}
      accessibilityRole="button"
      accessibilityLabel="How to play"
    >
      <QuestionIcon size={22} color="#f2f1f8" weight="bold" />
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    wrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 10, justifyContent: 'center', backgroundColor: 'rgba(10,12,20,0.35)' },
    card: { maxHeight: '100%', gap: 9, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1) },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    icon: { width: 26, alignItems: 'center', paddingTop: 1 },
    text: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.text },
    foot: { fontSize: 12, textAlign: 'center', color: withAlpha(colors.text, 0.6) },
    idea: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  });
}

// Admin: per game, who saw the card, closed it and opened it again
// (admin_howto_overview, 0336). Empty before 0336 has run.
export interface HowToStats {
  shown: number;
  closed: number;
  reopened: number;
  reopens: number;
  shown7d: number;
}
export async function getHowToStats(): Promise<Record<string, HowToStats>> {
  if (!supabase) return {};
  const { data, error } = await supabase.rpc('admin_howto_overview');
  if (error || !data) return {};
  const out: Record<string, HowToStats> = {};
  for (const [k, v] of Object.entries(data as Record<string, any>)) {
    out[k] = { shown: Number(v.shown ?? 0), closed: Number(v.closed ?? 0), reopened: Number(v.reopened ?? 0), reopens: Number(v.reopens ?? 0), shown7d: Number(v.shown_7d ?? 0) };
  }
  return out;
}
export function howToLine(s: HowToStats | undefined): string {
  if (!s) return 'No one yet';
  return `${s.shown} saw it (${s.shown7d} this week) · ${s.closed} closed it · ${s.reopened} opened it again${s.reopens > s.reopened ? ` (${s.reopens} times)` : ''}`;
}

// One line on a game's Admin card: who saw its How to play, closed it and
// opened it again.
export function HowToPlayAdminLine({ game }: { game: string }) {
  const { colors } = useTheme();
  const [s, setS] = useState<HowToStats | undefined | null>(null);
  useEffect(() => {
    let live = true;
    getHowToStats().then((h) => live && setS(h[game]));
    return () => {
      live = false;
    };
  }, [game]);
  if (s === null) return null;
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontSize: 13, color: withAlpha(colors.text, 0.65) }}>How to play card</Text>
      <Text style={{ fontSize: 14, color: colors.text }}>{howToLine(s)}</Text>
    </View>
  );
}
