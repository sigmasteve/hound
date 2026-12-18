import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckIcon, MagnifyingGlassIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { tabColor } from '../tabs/tabColors';
import { ACT_ORANGE } from '../games/JoinRows';
import { ClubBadge } from '../clubs/clubLook';
import type { ClubColor, ClubSport } from '../clubs/clubsApi';
import type { ChallengeKind } from '../challenges/types';
import {
  getMyBlocks,
  getSocialFriends,
  getSocialState,
  setBlocked,
  setChatPush,
  setShareRecordings,
  type ChatKind,
  type ChatTitle,
  type SocialFriend,
  type SocialPerson,
  type SocialState,
  getReadReceipts,
  setReadReceipts,
  type ReadReceipts,
} from './socialApi';

// Pieces shared by the chats inbox and a chat (0433): avatars for a person,
// a group and a club, the orange button that acts, the friend picker for a
// new chat or Add people, and Settings' Together rows.

// Together's blue, in this theme.
export function useTogetherBlue(): string {
  const { mode } = useTheme();
  return tabColor('together', mode);
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function PersonAvatar({ p, size = 40 }: { p: Pick<SocialPerson, 'initials' | 'iconId' | 'frameId' | 'backgroundId'>; size?: number }) {
  return (
    <Avatar
      initials={p.initials}
      tint={TINT_A}
      size={size}
      fontSize={Math.round(size * 0.36)}
      iconId={p.iconId}
      frameId={size >= 34 ? p.frameId : null}
      backgroundId={p.backgroundId}
    />
  );
}

// A one-on-one: the person; a group: two faces stacked; a club: its badge.
export function ChatAvatar({ chat, kind, size = 46 }: { chat: ChatTitle; kind: ChatKind; size?: number }) {
  const { colors } = useTheme();
  if (kind === 'club') {
    return (
      <ClubBadge
        sport={(chat.sport ?? 'mixed') as ClubSport}
        color={(chat.color ?? 'orange') as ClubColor}
        size={size}
        games={chat.games as ChallengeKind[]}
      />
    );
  }
  const [a, b] = chat.people;
  if (kind === 'dm' || !b) {
    return a ? <PersonAvatar p={a} size={size} /> : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: TINT_A }} />;
  }
  const small = Math.round(size * 0.72);
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', top: 0, left: 0 }}>
        <PersonAvatar p={a} size={small} />
      </View>
      <View style={{ position: 'absolute', right: 0, bottom: 0, borderRadius: small / 2 + 2, borderWidth: 2, borderColor: colors.bg }}>
        <PersonAvatar p={b} size={small - 4} />
      </View>
    </View>
  );
}

// The orange of every button that acts (Join, Send, New).
export function ActButton({
  label,
  onPress,
  icon,
  disabled,
  small,
  soft,
}: {
  label: string;
  onPress: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  small?: boolean;
  // Outlined, for a button that only opens something.
  soft?: boolean;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        actStyles.btn,
        small && actStyles.small,
        soft ? { borderWidth: 1.5, borderColor: ACT_ORANGE, backgroundColor: withAlpha(ACT_ORANGE, 0.1) } : { backgroundColor: ACT_ORANGE },
        pressed && { opacity: 0.8 },
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon}
      <Text style={[actStyles.label, small && { fontSize: 13 }, soft && { color: ACT_ORANGE }]}>{label}</Text>
    </Pressable>
  );
}

const actStyles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  small: { paddingHorizontal: 12, paddingVertical: 6 },
  label: { fontFamily: font.headingSemibold, fontSize: 14.5, color: '#fff' },
});

// A switch that shows when it's off (CLAUDE.md, "Switches show when
// they're off").
export function OnOffSwitch({ value, onChange, disabled, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  const { colors } = useTheme();
  const blue = useTogetherBlue();
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      accessibilityLabel={label}
      trackColor={{ true: blue, false: withAlpha(colors.text, 0.3) }}
      ios_backgroundColor={withAlpha(colors.text, 0.3)}
    />
  );
}

// ── Picking friends: a new chat (one is a one-on-one, more a group) or Add
// people to a group. ──

export function FriendPickerSheet({
  visible,
  title,
  max,
  exclude,
  forGroup,
  busy,
  error,
  onClose,
  onDone,
}: {
  visible: boolean;
  title: string;
  // The most that can be picked.
  max: number;
  exclude?: string[];
  // Add people: every pick joins the group, and there's no name to give.
  forGroup?: boolean;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onDone: (ids: string[], groupName: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makePickStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const [friends, setFriends] = useState<SocialFriend[] | null | undefined>(undefined);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) return;
    setPicked([]);
    setName('');
    setQ('');
    setFriends(undefined);
    getSocialFriends()
      .then(setFriends)
      .catch(() => setFriends(null));
  }, [visible]);

  const shown = useMemo(() => {
    const ex = new Set(exclude ?? []);
    const needle = q.trim().toLowerCase();
    return (friends ?? []).filter(
      (f) => !ex.has(f.id) && (!needle || f.name.toLowerCase().includes(needle) || (f.username ?? '').toLowerCase().includes(needle)),
    );
  }, [friends, q, exclude]);

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]));

  const group = forGroup || picked.length > 1;
  const doneLabel = forGroup
    ? picked.length
      ? `Add ${picked.length}`
      : 'Add'
    : picked.length > 1
      ? `Start a group of ${picked.length + 1}`
      : 'Message';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
              <XIcon size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 16, gap: 8 }}>
            <TextField
              label=""
              value={q}
              onChangeText={setQ}
              placeholder="Search your friends"
              autoCorrect={false}
              autoCapitalize="none"
              icon={<MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />}
            />
            {picked.length >= max && <Text style={styles.note}>That’s the most for a group.</Text>}
          </View>
          {friends === undefined ? (
            <ActivityIndicator color={blue} style={{ marginTop: 30 }} />
          ) : friends === null ? (
            <Text style={[styles.note, { padding: 16 }]}>Couldn’t load your friends. Check your connection and try again.</Text>
          ) : (
            <FlatList
              data={shown}
              keyExtractor={(f) => f.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 4 }}
              ListEmptyComponent={
                <Text style={styles.note}>{friends.length === 0 ? 'Add friends on Together → Friends, then message them here.' : 'No one by that name.'}</Text>
              }
              renderItem={({ item }) => {
                const on = picked.includes(item.id);
                return (
                  <Pressable
                    onPress={() => toggle(item.id)}
                    style={({ pressed }) => [styles.row, on && { backgroundColor: withAlpha(blue, 0.12) }, pressed && { opacity: 0.8 }]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <PersonAvatar p={item} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.username ? <Text style={styles.note}>@{item.username}</Text> : null}
                    </View>
                    <View style={[styles.box, on && { backgroundColor: blue, borderColor: blue }]}>
                      {on && <CheckIcon size={14} color="#fff" weight="bold" />}
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
          <View style={styles.foot}>
            {group && !forGroup && picked.length > 1 && (
              <TextField label="" value={name} onChangeText={setName} placeholder="Name the group (optional)" maxLength={60} />
            )}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <ActButton label={busy ? 'One moment…' : doneLabel} disabled={busy || picked.length === 0} onPress={() => onDone(picked, name.trim())} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function makePickStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    head: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 10 },
    title: { flex: 1, fontSize: 19, fontFamily: font.headingSemibold, color: colors.text },
    close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 12 },
    name: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    box: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.35), alignItems: 'center', justifyContent: 'center' },
    foot: { padding: 16, paddingTop: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    error: { fontSize: 13, color: colors.amber },
  });
}

// ── Settings ──

// Settings' Together card: sharing your walks and runs with friends, and the
// people you've blocked.
export function TogetherPrivacySettings() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const [state, setState] = useState<SocialState | null>(null);
  const [blocks, setBlocks] = useState<SocialPerson[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [receipts, setReceipts] = useState<ReadReceipts | null>(null);

  useEffect(() => {
    getSocialState()
      .then(setState)
      .catch(() => {});
    getReadReceipts()
      .then(setReceipts)
      .catch(() => {});
    getMyBlocks()
      .then(setBlocks)
      .catch(() => setBlocks([]));
  }, []);

  if (!state) return null;

  const share = async (on: boolean | null) => {
    setSaving(true);
    try {
      setState(await setShareRecordings(on));
    } catch (e) {
      Alert.alert('Couldn’t save that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  // Read receipts (0435): both ways, so off means you see none either.
  const seen = async (on: boolean | null) => {
    setSaving(true);
    try {
      setReceipts(await setReadReceipts(on));
    } catch (e) {
      Alert.alert('Couldn’t save that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const unblock = (p: SocialPerson) =>
    setBlocked(p.id, false)
      .then(() => setBlocks((b) => (b ?? []).filter((x) => x.id !== p.id)))
      .catch((e) => Alert.alert('Couldn’t unblock', e instanceof Error ? e.message : 'Try again.'));

  return (
    <Card style={{ gap: 14 }} elevated={false}>
      <Text style={text.h4}>Together</Text>
      <View style={styles.row}>
        <Text style={styles.label}>Share my walks and runs with friends</Text>
        <OnOffSwitch label="Share my walks and runs with friends" value={state.shareRecordings} disabled={saving} onChange={(v) => share(v)} />
      </View>
      <Text style={styles.note}>
        Your friends see your routes, without the start and finish near home. Hound’s default is {state.shareDefault ? 'on' : 'off'}.
      </Text>
      {state.shareMine !== null && (
        <Pressable onPress={() => share(null)} disabled={saving} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.link, { color: blue }]}>Use Hound’s default</Text>
        </Pressable>
      )}
      {receipts && (
        <>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Send read receipts</Text>
            <OnOffSwitch label="Send read receipts" value={receipts.on} disabled={saving} onChange={(v) => seen(v)} />
          </View>
          <Text style={styles.note}>
            Friends see “Seen” when you’ve read their messages. Turn it off and they won’t, and you won’t see theirs. Hound’s default is{' '}
            {receipts.default ? 'on' : 'off'}.
          </Text>
          {receipts.mine !== null && (
            <Pressable onPress={() => seen(null)} disabled={saving} hitSlop={6} accessibilityRole="button">
              <Text style={[styles.link, { color: blue }]}>Use Hound’s default</Text>
            </Pressable>
          )}
        </>
      )}
      <View style={styles.divider} />
      <Text style={styles.label}>Blocked people</Text>
      {blocks === null ? (
        <ActivityIndicator color={blue} />
      ) : blocks.length === 0 ? (
        <Text style={styles.note}>No one. Block someone from a chat’s ⋯ menu.</Text>
      ) : (
        blocks.map((p) => (
          <View key={p.id} style={styles.blockRow}>
            <PersonAvatar p={p} size={32} />
            <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>
              {p.name}
            </Text>
            <Button label="Unblock" small variant="secondary" onPress={() => unblock(p)} />
          </View>
        ))
      )}
    </Card>
  );
}

// Notifications' "Chat messages" switch.
export function ChatPushSwitch() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeSettingsStyles(colors), [colors]);
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    getSocialState()
      .then((s) => setOn(s.chatPush))
      .catch(() => {});
  }, []);
  if (on === null) return null;
  const change = async (v: boolean) => {
    setOn(v);
    setSaving(true);
    try {
      await setChatPush(v);
    } catch {
      setOn(!v);
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>Chat messages</Text>
        <Text style={styles.note}>A push when a friend, group or club messages you</Text>
      </View>
      <OnOffSwitch label="Chat messages" value={on} disabled={saving} onChange={change} />
    </View>
  );
}

function makeSettingsStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
    label: { flexShrink: 1, fontSize: 14.5, fontFamily: font.heading, color: colors.text },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    link: { fontSize: 13.5, fontFamily: font.headingSemibold },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider },
    blockRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  });
}
