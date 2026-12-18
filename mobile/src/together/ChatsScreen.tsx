import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BellIcon, BellSlashIcon, ChatsCircleIcon, MagnifyingGlassIcon, NotePencilIcon, ProhibitIcon, SignOutIcon, UsersThreeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { BackRow } from '../components/HomeButton';
import { HoldMenu, type HoldItem } from '../home/HoldMenu';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { RootStackParamList } from '../navigation/types';
import { refreshUnreadChats } from './chatBadge';
import { ActButton, ChatAvatar, FriendPickerSheet, useTogetherBlue } from './chatPieces';
import {
  agoText,
  createGroup,
  getChats,
  getSocialState,
  leaveChat,
  noteSocial,
  openDm,
  setBlocked,
  setChatMuted,
  type ChatRow,
  type SocialState,
} from './socialApi';

// Chats (0433; Fr3 on the design canvas): one-on-one with a friend, groups
// you make, and each of your clubs' chats. Hold a chat for Mute, Leave or
// Block; New starts one.

export function ChatsScreen({ startNew, onBack }: { startNew?: boolean; onBack: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [rows, setRows] = useState<ChatRow[] | null | undefined>(undefined);
  const [state, setState] = useState<SocialState | null>(null);
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(!!startNew);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [held, setHeld] = useState<ChatRow | null>(null);

  const load = useCallback(async () => {
    const [r, s] = await Promise.allSettled([getChats(), getSocialState()]);
    if (s.status === 'fulfilled') setState(s.value);
    setRows(r.status === 'fulfilled' ? r.value : (prev) => (prev === undefined ? null : prev));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      refreshUnreadChats(true);
    }, [load]),
  );
  useEffect(() => noteSocial('chats'), []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !needle || r.name.toLowerCase().includes(needle));
  }, [rows, q]);

  const openChat = (chatId: string) => navigation.navigate('Chat', { chatId });

  const start = async (ids: string[], name: string) => {
    setCreating(true);
    setCreateError(null);
    try {
      const chatId = ids.length === 1 ? await openDm(ids[0]) : await createGroup(name, ids);
      setNewOpen(false);
      openChat(chatId);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Couldn’t start that chat.');
    } finally {
      setCreating(false);
    }
  };

  const act = (fn: () => Promise<unknown>) =>
    fn()
      .then(load)
      .catch((e) => Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.'));

  const holdItems = (c: ChatRow): HoldItem[] => {
    const items: HoldItem[] = [
      {
        label: c.muted ? 'Unmute' : 'Mute',
        sub: c.muted ? 'Pushes for this chat again' : 'No pushes for this chat',
        icon: c.muted ? <BellIcon size={20} color={colors.text} /> : <BellSlashIcon size={20} color={colors.text} />,
        onPress: () => act(() => setChatMuted(c.id, !c.muted)),
      },
    ];
    if (c.kind === 'group') {
      items.push({
        label: 'Leave the group',
        icon: <SignOutIcon size={20} color={colors.amber} />,
        tint: colors.amber,
        onPress: () =>
          Alert.alert(`Leave ${c.name}?`, 'You won’t get its messages any more. Someone in it can add you again.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => act(() => leaveChat(c.id)) },
          ]),
      });
    }
    if (c.kind === 'dm' && c.people[0] && !c.blocked) {
      const p = c.people[0];
      items.push({
        label: `Block ${p.name.split(' ')[0]}`,
        sub: 'They can’t message you, and you won’t see theirs',
        icon: <ProhibitIcon size={20} color={colors.amber} />,
        tint: colors.amber,
        onPress: () =>
          Alert.alert(`Block ${p.name}?`, 'They can’t message you, and you won’t see their messages or walks. Unblock any time in Settings.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Block', style: 'destructive', onPress: () => act(() => setBlocked(p.id, true)) },
          ]),
      });
    }
    return items;
  };

  const off = state && !state.chatsOn;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Back" onBack={onBack} />
        <View style={styles.titleRow}>
          <Text style={[text.h2, { flex: 1, fontSize: 26 }]}>Chats</Text>
          {!off && <ActButton label="New" small icon={<NotePencilIcon size={15} color="#fff" weight="bold" />} onPress={() => setNewOpen(true)} />}
        </View>
        {!off && (rows?.length ?? 0) > 0 && (
          <TextField
            label=""
            value={q}
            onChangeText={setQ}
            placeholder="Search chats"
            autoCorrect={false}
            icon={<MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />}
          />
        )}
      </View>
      {off ? (
        <View style={styles.empty}>
          <ChatsCircleIcon size={44} color={withAlpha(colors.text, 0.4)} />
          <Text style={styles.emptyText}>Chats are off right now.</Text>
        </View>
      ) : rows === undefined ? (
        <ActivityIndicator color={blue} style={{ marginTop: 40 }} />
      ) : rows === null ? (
        <Text style={[styles.sub, { padding: 16 }]}>Couldn’t load your chats. Check your connection and try again.</Text>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}
          ListEmptyComponent={
            rows.length === 0 ? (
              <View style={styles.empty}>
                <UsersThreeIcon size={44} color={blue} weight="duotone" />
                <Text style={styles.emptyText}>Message a friend, start a group, or chat in your club.</Text>
                <ActButton label="New" onPress={() => setNewOpen(true)} />
              </View>
            ) : (
              <Text style={[styles.sub, { padding: 12 }]}>No chat by that name.</Text>
            )
          }
          renderItem={({ item }) => {
            const last = item.last
              ? item.last.mine
                ? `You: ${item.last.text}`
                : item.kind === 'dm'
                  ? item.last.text
                  : `${item.last.by}: ${item.last.text}`
              : item.kind === 'club'
                ? 'Club chat'
                : 'Say hi';
            return (
              <Pressable
                onPress={() => openChat(item.id)}
                onLongPress={() => setHeld(item)}
                delayLongPress={350}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]}
                accessibilityRole="button"
                accessibilityHint="Hold for Mute and more"
              >
                <ChatAvatar chat={item} kind={item.kind} size={48} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.line}>
                    <Text style={[styles.name, item.unread > 0 && { fontFamily: font.headingSemibold }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.muted && <BellSlashIcon size={14} color={withAlpha(colors.text, 0.5)} />}
                    <Text style={styles.time}>{agoText(item.last?.at ?? item.lastAt)}</Text>
                  </View>
                  <View style={styles.line}>
                    <Text style={[styles.last, item.unread > 0 && { color: colors.text }]} numberOfLines={1}>
                      {item.blocked ? 'Blocked' : last}
                    </Text>
                    {item.unread > 0 && (
                      <View style={[styles.count, { backgroundColor: blue }]}>
                        <Text style={styles.countText}>{item.unread > 99 ? '99+' : item.unread}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}
      <FriendPickerSheet
        visible={newOpen}
        title="New chat"
        max={Math.max(1, (state?.maxGroup ?? 20) - 1)}
        busy={creating}
        error={createError}
        onClose={() => {
          setNewOpen(false);
          setCreateError(null);
        }}
        onDone={start}
      />
      {held && (
        <HoldMenu
          icon={<ChatAvatar chat={held} kind={held.kind} size={42} />}
          title={held.name}
          sub={held.kind === 'club' ? 'Club chat' : held.kind === 'group' ? `Group · ${held.count}` : undefined}
          items={holdItems(held)}
          onClose={() => setHeld(null)}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    sub: { fontSize: 13.5, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 14 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { flex: 1, fontSize: 15.5, fontFamily: font.heading, color: colors.text },
    time: { fontSize: 12, color: withAlpha(colors.text, 0.5) },
    last: { flex: 1, fontSize: 13.5, color: withAlpha(colors.text, 0.6) },
    count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
    countText: { fontSize: 11.5, fontFamily: font.headingSemibold, color: '#fff' },
    empty: { alignItems: 'center', gap: 14, paddingTop: 50, paddingHorizontal: 30 },
    emptyText: { fontSize: 15, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
  });
}
