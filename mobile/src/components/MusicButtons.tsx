import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { MusicNoteIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { font, withAlpha } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Your music (Mu1-Mu3 on the design canvas; Steve, Dec 2026: "can we connect
// or play spotify or apple music while the countdown is on"): two buttons that
// open Spotify or Apple Music, the app itself if it's on the phone, else the
// web, so you can start a playlist and come back. Nothing is linked to an
// account; Hound's timers keep time from when they started and its sounds mix
// with other apps, so the music and the clock run together. Each tap is
// counted for Admin (note_music).

export type MusicApp = 'spotify' | 'apple';
export type MusicPlace = 'stretch' | 'breathe' | 'still';

const OPEN: Record<MusicApp, { app: string; web: string }> = {
  spotify: { app: 'spotify:', web: 'https://open.spotify.com' },
  apple: { app: Platform.OS === 'ios' ? 'music://' : 'https://music.apple.com', web: 'https://music.apple.com' },
};

export async function openMusic(app: MusicApp, place: MusicPlace): Promise<void> {
  supabase?.rpc('note_music', { p_app: app, p_place: place }).then(
    () => {},
    () => {},
  );
  try {
    await Linking.openURL(OPEN[app].app);
  } catch {
    Linking.openURL(OPEN[app].web).catch(() => {});
  }
}

export function MusicButtons({
  place,
  onOpen,
  border,
  bg,
  ink,
  label,
}: {
  place: MusicPlace;
  // Before it opens: Be still picks Quiet.
  onOpen?: (app: MusicApp) => void;
  border: string;
  bg: string;
  ink: string;
  label: string;
}) {
  const one = (app: MusicApp, name: string, dot: string) => (
    <Pressable
      key={app}
      style={[styles.btn, { borderColor: border, backgroundColor: bg }]}
      onPress={() => {
        onOpen?.(app);
        openMusic(app, place);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}`}
    >
      <View style={[styles.dot, { backgroundColor: dot, borderRadius: app === 'spotify' ? 10 : 6 }]}>
        <MusicNoteIcon size={12} color={app === 'spotify' ? '#000' : '#fff'} weight="fill" />
      </View>
      <Text style={[styles.name, { color: ink }]}>{name}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 6, width: '100%' }}>
      <Text style={[styles.label, { color: withAlpha(ink, 0.6) }]}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {one('spotify', 'Spotify', '#1ed760')}
        {one('apple', 'Apple Music', '#fa2d48')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, letterSpacing: 1, fontFamily: font.headingSemibold },
  btn: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dot: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontFamily: font.headingSemibold },
});
