import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChatCircleDotsIcon, MagnifyingGlassIcon, PlusIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { tabColor } from '../tabs/tabColors';
import type { RootStackParamList } from '../navigation/types';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import type { Friend } from '../friends/types';
import { ACT_ORANGE } from './FeedCards';
import { getSocialFriends, getSocialState, noteSocial, openDm, type SocialFriend } from './socialApi';

// All your friends (0433; Steve, Dec 2026: "when the list is long, Nothing
// makes me scroll down more. It stops at 'show all 211'"; Fr5 on the design
// canvas), from Friends' "All N ›": requests first, then everyone, the
// list scrolling to the end, with a search, chips (Moving today, In my
// games, New, A–Z) and a chat button on each. "+ Add friends" floats, so
// it's never hidden however long the list.

type Chip = 'moving' | 'games' | 'new' | 'az';
const RED = '#e5484d';
const NOW: Record<string, string> = { walk: 'Walking', run: 'Running', hike: 'Hiking', ride: 'Riding' };
const NEW_DAYS = 14;

const isNew = (f: SocialFriend) => !!f.friendedAt && Date.now() - new Date(f.friendedAt).getTime() < NEW_DAYS * 86400000;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function lineOf(f: SocialFriend): string {
  const parts: string[] = [];
  if (f.recording) parts.push(`● ${NOW[f.recording] ?? 'Moving'} now${f.since ? ` · since ${timeOf(f.since)}` : ''}`);
  else parts.push(f.total > 0 ? `${Math.round(f.total).toLocaleString('en-US')} today` : 'Not yet today');
  if (f.games > 0) parts.push(`${f.games} ${f.games === 1 ? 'game' : 'games'} with you`);
  return parts.join(' · ');
}

export function FriendsListScreen({ onBack }: { onBack: () => void }) {
  const { colors, text, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const blue = tabColor('together', mode);
  const [list, setList] = useState<SocialFriend[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Friend[]>([]);
  const [chatsOn, setChatsOn] = useState(true);
  const [q, setQ] = useState('');
  const [chip, setChip] = useState<Chip>('moving');
  const [opening, setOpening] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [social, friends] = await Promise.all([getSocialFriends(), supabaseFriendsProvider.listFriends().catch(() => [] as Friend[])]);
      setList(social);
      setRows(friends);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your friends.");
    }
  }, []);

  useEffect(() => {
    load();
    noteSocial('friends_list');
    getSocialState()
      .then((s) => setChatsOn(s.chatsOn))
      .catch(() => {});
  }, [load]);

  const requests = rows.filter((f) => f.status === 'pending' && !f.requestedByMe);
  const byUser = useMemo(() => new Map(rows.filter((f) => f.status === 'accepted').map((f) => [f.userId, f])), [rows]);

  const counts = useMemo(() => {
    const all = list ?? [];
    return {
      moving: all.filter((f) => f.recording || f.total > 0).length,
      games: all.filter((f) => f.games > 0).length,
      new: all.filter(isNew).length,
    };
  }, [list]);

  const shown = useMemo(() => {
    let all = [...(list ?? [])];
    const query = q.trim().toLowerCase().replace(/^@/, '');
    if (query) all = all.filter((f) => f.name.toLowerCase().includes(query) || (f.username ?? '').toLowerCase().includes(query));
    const az = (a: SocialFriend, b: SocialFriend) => a.name.localeCompare(b.name);
    switch (chip) {
      case 'moving':
        return all.sort((a, b) => (b.recording ? 1 : 0) - (a.recording ? 1 : 0) || b.total - a.total || az(a, b));
      case 'games':
        return all.filter((f) => f.games > 0).sort((a, b) => b.games - a.games || az(a, b));
      case 'new':
        return all.filter(isNew).sort((a, b) => (b.friendedAt ?? '').localeCompare(a.friendedAt ?? ''));
      case 'az':
        return all.sort(az);
    }
  }, [list, q, chip]);

  const openFriend = (f: SocialFriend) => {
    const row = byUser.get(f.id);
    if (!row) return;
    navigation.navigate('FriendDetail', {
      friendshipId: row.friendshipId,
      friendUserId: f.id,
      friendName: f.name,
      friendInitials: f.initials,
      friendFrameId: f.frameId,
      friendBackgroundId: f.backgroundId,
      friendIconId: f.iconId,
    });
  };

  const chat = async (f: SocialFriend) => {
    if (opening) return;
    setOpening(f.id);
    try {
      const chatId = await openDm(f.id);
      navigation.navigate('Chat', { chatId });
    } catch {
      // Stay here; the button can be tapped again.
    } finally {
      setOpening(null);
    }
  };

  const respond = async (friendshipId: string, action: 'accept' | 'remove') => {
    setBusyId(friendshipId);
    try {
      if (action === 'accept') await supabaseFriendsProvider.acceptFriendRequest(friendshipId);
      else await supabaseFriendsProvider.removeFriendship(friendshipId);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const CHIPS: { id: Chip; label: string; n?: number }[] = [
    { id: 'moving', label: 'Moving today', n: counts.moving },
    { id: 'games', label: 'In my games', n: counts.games },
    { id: 'new', label: 'New', n: counts.new },
    { id: 'az', label: 'A–Z' },
  ];

  const empty =
    list === null
      ? null
      : list.length === 0
        ? 'No friends yet. Tap Add friends to invite someone.'
        : q.trim()
          ? `No friends match “${q.trim()}”.`
          : chip === 'games'
            ? "None of your friends are in a game with you right now."
            : chip === 'new'
              ? `No new friends in the last ${NEW_DAYS} days.`
              : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Back" onBack={onBack} />
        <Text style={text.h4}>Your friends{list ? ` · ${list.length}` : ''}</Text>
        <TextField
          label=""
          value={q}
          onChangeText={setQ}
          placeholder={list && list.length > 0 ? `Search ${list.length} friends` : 'Search by name or @username'}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          icon={<MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
          {CHIPS.map((c) => {
            const on = chip === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setChip(c.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [styles.chip, on && { backgroundColor: withAlpha(blue, 0.16), borderColor: blue }, pressed && { opacity: 0.75 }]}
              >
                <Text style={[styles.chipText, on && { color: blue }]}>{c.label}</Text>
                {c.n != null && c.n > 0 && <Text style={[styles.chipCount, on && { color: blue }]}>{c.n}</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {error && list === null ? (
        <View style={styles.center}>
          <Text style={styles.note}>{error}</Text>
          <Button label="Try again" small onPress={load} />
        </View>
      ) : list === null ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(f) => f.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          ListHeaderComponent={
            requests.length > 0 ? (
              <View style={styles.requests}>
                <Text style={styles.label}>Requests · {requests.length}</Text>
                {requests.map((f) => (
                  <View key={f.friendshipId} style={styles.row}>
                    <Avatar initials={f.initials} tint={TINT_A} frameId={f.frameId} backgroundId={f.backgroundId} iconId={f.iconId} level={f.level} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>
                        {f.name}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {f.username ? `@${f.username} · ` : ''}wants to be friends
                      </Text>
                    </View>
                    <Button label="Accept" variant="primary" small disabled={busyId === f.friendshipId} onPress={() => respond(f.friendshipId, 'accept')} />
                    <Button label="Decline" variant="ghost" small disabled={busyId === f.friendshipId} onPress={() => respond(f.friendshipId, 'remove')} />
                  </View>
                ))}
              </View>
            ) : null
          }
          ListEmptyComponent={empty ? <Text style={[styles.note, { paddingVertical: 20 }]}>{empty}</Text> : null}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item: f }) => {
            const ring = f.recording ? RED : f.total > 0 ? colors.green : 'transparent';
            return (
              <Pressable
                onPress={() => openFriend(f)}
                disabled={!byUser.has(f.id)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`${f.name}. ${lineOf(f)}`}
              >
                <View style={[styles.ring, { borderColor: ring }]}>
                  <Avatar initials={f.initials} tint={TINT_N} size={40} fontSize={13} frameId={f.frameId} backgroundId={f.backgroundId} iconId={f.iconId} />
                  {f.recording && <View style={[styles.liveDot, { borderColor: colors.bg }]} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {f.name}
                  </Text>
                  <Text style={[styles.sub, f.recording && { color: RED }]} numberOfLines={1}>
                    {lineOf(f)}
                  </Text>
                </View>
                {chatsOn && (
                  <Pressable
                    onPress={() => chat(f)}
                    disabled={!!opening}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Chat with ${f.name}`}
                    style={({ pressed }) => [styles.chatBtn, { backgroundColor: withAlpha(blue, 0.12) }, pressed && { opacity: 0.7 }]}
                  >
                    {opening === f.id ? <ActivityIndicator size="small" color={blue} /> : <ChatCircleDotsIcon size={19} color={blue} weight="fill" />}
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      )}

      {/* Add friends floats over the list: the Friends side's invite bar. */}
      <Pressable
        onPress={() => navigation.popTo('Main', { tab: 'friends' })}
        accessibilityRole="button"
        accessibilityLabel="Add friends"
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
      >
        <PlusIcon size={16} color="#fff" weight="bold" />
        <Text style={styles.fabText}>Add friends</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingTop: 4, gap: 8 },
    chips: { gap: 8, paddingVertical: 4 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.divider },
    chipText: { fontSize: 13, fontFamily: font.heading, color: colors.text },
    chipCount: { fontSize: 12, color: withAlpha(colors.text, 0.55), fontVariant: ['tabular-nums'] },
    list: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 100 },
    requests: { gap: 4, marginBottom: 12, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
    label: { fontSize: 13, fontFamily: font.heading, color: withAlpha(colors.text, 0.65), paddingVertical: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6 },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider },
    ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
    liveDot: { position: 'absolute', top: 0, right: 0, width: 13, height: 13, borderRadius: 7, backgroundColor: RED, borderWidth: 2 },
    name: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    sub: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    chatBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    note: { fontSize: 13.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    center: { alignItems: 'center', gap: 12, padding: 32 },
    fab: {
      position: 'absolute',
      right: 16,
      bottom: 28,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 48,
      paddingHorizontal: 18,
      borderRadius: 24,
      backgroundColor: ACT_ORANGE,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 5,
    },
    fabText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
