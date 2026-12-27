import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { GameControllerIcon, HouseIcon, PawPrintIcon, SneakerMoveIcon, UsersThreeIcon } from 'phosphor-react-native';
import { getClubsBadge, onClubsBadgeChanged } from '../clubs/clubsApi';
import { joinableCount, loadJoinable, noteJoin, onJoinableChanged, peekJoinable } from '../games/joinable';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { tabColor } from '../tabs/tabColors';
import { setTabRect } from '../tabs/tabRects';
import type { MainTab } from '../navigation/types';
import { useUnreadChats } from '../together/chatBadge';
import { useCommunityNew, useGlobalNew } from '../games/communityNew';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';

const TABS: { id: MainTab; label: string; Icon: React.ComponentType<any> }[] = [
  { id: 'home', label: 'Today', Icon: HouseIcon },
  { id: 'move', label: 'Move', Icon: SneakerMoveIcon },
  { id: 'games', label: 'Games', Icon: GameControllerIcon },
  { id: 'together', label: 'Together', Icon: UsersThreeIcon },
  { id: 'hound', label: 'Hound', Icon: PawPrintIcon },
];

// The five tabs, at the bottom where a thumb reaches them (Steve, Dec 2026:
// "Build the recommended tab bar with layout E"; Nav1 on the design canvas):
// Today, Move (with Fast on its other side), Games, Together (Friends,
// Clubs, Community, Pack) and Hound. Each in the colour of what it's for
// (tabs/tabColors.ts), its icon filled and a dot under it when it's the one
// showing. Together carries the clubs badge (0185, 0306, 0407): new club
// challenges, community challenges and public clubs. Games carries what you
// could join (Dec 2026): invites and games in your clubs, and new community
// challenges (0434: they live in Games → Join). Together also counts
// unread chat messages (0433; Steve, Dec 2026: "When chats are present, we need
// an additional flag/count on the Together icon"), added to the clubs badge.
export function TabBar({ active, onSelect }: { active: MainTab; onSelect: (tab: MainTab) => void }) {
  const { user } = useAuth();
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // The Clubs badge: on focus, when the tab changes (opening Clubs and
  // a club clears it), and when the app comes back to the front.
  const [clubsNew, setClubsNew] = useState(0);
  const refreshClubs = useCallback(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getClubsBadge()
      .then(setClubsNew)
      .catch(() => {
        // No badge rather than a broken bar (also before 0185 is run).
      });
  }, [user?.id]);
  useFocusEffect(refreshClubs);
  useEffect(() => {
    refreshClubs();
  }, [active, refreshClubs]);

  // The Games count (Dec 2026, Inv2): invites and new games in your clubs you
  // could join, until each is joined or declined (games/joinable.ts). Read
  // with the clubs badge; any screen that answers one updates it at once.
  const [joinable, setJoinable] = useState(joinableCount(peekJoinable()));
  useEffect(() => onJoinableChanged((j) => setJoinable(joinableCount(j))), []);
  const refreshJoinable = useCallback(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    loadJoinable().catch(() => {});
  }, [user?.id]);
  useFocusEffect(refreshJoinable);
  useEffect(() => {
    refreshJoinable();
  }, [active, refreshJoinable]);
  // Opening Community challenges clears its new ones (0306).
  useEffect(() => onClubsBadgeChanged(refreshClubs), [refreshClubs]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        refreshClubs();
        refreshJoinable();
      }
    });
    return () => sub.remove();
  }, [refreshClubs, refreshJoinable]);

  // Unread chats (together/chatBadge.ts), kept fresh there.
  const chatsUnread = useUnreadChats();
  // New community challenges (0434): they live in Games → Join now.
  const communityNew = useCommunityNew();
  // New Globals you could join (0481), the same way.
  const globalNew = useGlobalNew();
  const gamesN = joinable + communityNew + globalNew;
  const togetherN = clubsNew + chatsUnread;

  // Where each tab is in the window, for the five tabs' What's new tour.
  const refs = useRef<Partial<Record<MainTab, View | null>>>({});
  const measure = (id: MainTab) =>
    refs.current[id]?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) setTabRect(id, { x, y, w, h });
    });
  // Again when the app comes back (a rotated or resized window).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && TABS.forEach((t) => measure(t.id)));
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tint = (id: MainTab) => (id === 'home' ? colors.accentActive : tabColor(id as Exclude<MainTab, 'home'>, mode));
  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <View style={styles.row}>
        {TABS.map(({ id, label, Icon }) => {
          const on = active === id;
          const c = tint(id);
          return (
            <Pressable
              key={id}
              ref={(el) => {
                refs.current[id] = el as unknown as View | null;
              }}
              onLayout={() => measure(id)}
              onPress={() => {
                if (id === 'games' && gamesN > 0 && active !== 'games') noteJoin('games', 'badge');
                onSelect(id);
              }}
              style={styles.item}
              accessibilityRole="tab"
              accessibilityLabel={
                id === 'together' && togetherN > 0 ? `${label}, ${chatsUnread > 0 ? `${chatsUnread} unread messages` : `${clubsNew} new`}` : id === 'games' && gamesN > 0 ? `${label}, ${gamesN} to join` : label
              }
              accessibilityState={{ selected: on }}
            >
              <View>
                <Icon size={23} color={on ? c : withAlpha(c, 0.75)} weight={on ? 'fill' : 'regular'} />
                {((id === 'together' && togetherN > 0) || (id === 'games' && gamesN > 0)) && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badgeText(id === 'games' ? gamesN : togetherN)}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, on && { fontFamily: font.headingSemibold, color: c }]} numberOfLines={1}>
                {label}
              </Text>
              <View style={[styles.dot, { backgroundColor: on ? c : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const badgeText = (n: number) => (n > 9 ? '9+' : String(n));

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    safe: {
      backgroundColor: withAlpha(colors.bg, 0.98),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    row: { flexDirection: 'row', paddingHorizontal: 6, paddingTop: 6, paddingBottom: 4 },
    item: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 4 },
    label: { fontFamily: font.body, fontSize: 11, color: withAlpha(colors.text, 0.6) },
    badge: { position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: '#e5484d', alignItems: 'center', justifyContent: 'center' },
    badgeText: { color: '#ffffff', fontSize: 10, fontFamily: font.headingSemibold },
    dot: { width: 4, height: 4, borderRadius: 2, marginTop: -1 },
  });
}
