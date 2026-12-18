import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeftIcon,
  BellIcon,
  BellSlashIcon,
  CaretRightIcon,
  DotsThreeIcon,
  FlagIcon,
  GameControllerIcon,
  HandWavingIcon,
  PaperPlaneRightIcon,
  PawPrintIcon,
  PersonSimpleRunIcon,
  PlusIcon,
  ProhibitIcon,
  SignOutIcon,
  TrashIcon,
  UserPlusIcon,
  UsersThreeIcon,
  XIcon,
} from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { HomeButton } from '../components/HomeButton';
import { HoldMenu, type HoldItem } from '../home/HoldMenu';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { RootStackParamList } from '../navigation/types';
import { RouteMap } from '../record/RouteMap';
import { RECORDING_NAME, recordingDay } from '../record/RecordingCard';
import { getPastRecordings, type Recording } from '../record/recordApi';
import { supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import type { Challenge } from '../challenges/types';
import { kindIcon } from '../data/challengeIcons';
import { fmtDist, paceText as unitPace } from '../units/distance';
import { ACT_ORANGE } from '../games/JoinRows';
import { refreshUnreadChats } from './chatBadge';
import { ActButton, ChatAvatar, firstName, FriendPickerSheet, PersonAvatar, useTogetherBlue } from './chatPieces';
import {
  addToGroup,
  deleteMessage,
  getChat,
  getSocialState,
  leaveChat,
  noteSocial,
  react,
  REACTIONS,
  report,
  sendMessage,
  setBlocked,
  setChatMuted,
  type ChatMessage,
  type ChatThread,
  type MessageKind,
} from './socialApi';

// A chat (0433; Fr4 on the design canvas): text, cheers on any message, and
// Hound things you can act on: a walk or run with its route, a game with
// Join, a hound sticker, a nudge. Newest at the bottom; it reads again every
// 4 s while it's on screen and Hound is in front.

const PAGE = 40;
const POLL_MS = 4000;
const STICKERS = ['🐾', '🐶', '🦴', '🏃', '🔥', '🎉'];
const NUDGES = ['Walk later?', 'Run tomorrow?', 'You got this!'];
const DID: Record<string, string> = { walk: 'walked', run: 'ran', hike: 'hiked', ride: 'rode' };

type Row = { type: 'day'; key: string; label: string } | { type: 'msg'; key: string; m: ChatMessage; showWho: boolean };
type PlusPage = 'menu' | 'recording' | 'game' | 'sticker' | 'nudge';

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function ChatScreen({ chatId, onBack }: { chatId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();

  const [thread, setThread] = useState<ChatThread | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Oldest first.
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [more, setMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [plus, setPlus] = useState<PlusPage | null>(null);
  const [held, setHeld] = useState<ChatMessage | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [maxGroup, setMaxGroup] = useState(20);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [kbUp, setKbUp] = useState(false);

  // The newest messages replace what's shown from the oldest of them on
  // (so deletions and new reactions show), and older ones already loaded stay.
  const merge = useCallback((fresh: ChatMessage[]) => {
    setMsgs((prev) => {
      const oldest = fresh[0]?.at;
      const keep = oldest ? prev.filter((m) => new Date(m.at).getTime() < new Date(oldest).getTime()) : [];
      return [...keep, ...fresh];
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const t = await getChat(chatId);
      setThread(t);
      setLoadError(null);
      merge(t.messages);
      return t;
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Couldn’t load this chat.');
      return null;
    }
  }, [chatId, merge]);

  useEffect(() => {
    noteSocial('chat');
    load().then((t) => {
      if (t) setMore(t.messages.length >= PAGE);
      refreshUnreadChats(true);
    });
    getSocialState()
      .then((s) => setMaxGroup(s.maxGroup))
      .catch(() => {});
    return () => {
      refreshUnreadChats(true);
    };
  }, [load]);

  // Leaving for another screen counts as leaving too.
  useFocusEffect(
    useCallback(
      () => () => {
        refreshUnreadChats(true);
      },
      [],
    ),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbUp(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbUp(false));
    return () => {
      sub.remove();
      show.remove();
      hide.remove();
    };
  }, []);

  // Read again every 4 s while it's on screen and Hound is in front.
  useEffect(() => {
    if (!focused || !active) return;
    let on = true;
    const t = setInterval(() => {
      if (on) load();
    }, POLL_MS);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [focused, active, load]);

  const loadEarlier = async () => {
    if (loadingEarlier || msgs.length === 0) return;
    setLoadingEarlier(true);
    try {
      const t = await getChat(chatId, msgs[0].at);
      setMsgs((prev) => {
        const have = new Set(prev.map((m) => m.id));
        return [...t.messages.filter((m) => !have.has(m.id)), ...prev];
      });
      setMore(t.messages.length >= PAGE);
    } catch {
      // Stays as it is; Load earlier can be tapped again.
    } finally {
      setLoadingEarlier(false);
    }
  };

  const send = async (kind: MessageKind, body?: string | null, ref?: string | null) => {
    if (sending) return;
    setSending(true);
    setSendError(null);
    try {
      const m = await sendMessage(chatId, kind, body ?? null, ref ?? null);
      setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      if (kind === 'text') setDraft('');
      setPlus(null);
    } catch (e) {
      setSendError(e instanceof Error ? e.message : 'Couldn’t send that.');
    } finally {
      setSending(false);
    }
  };

  const sendText = () => {
    const t = draft.trim();
    if (t) send('text', t);
  };

  const replace = (m: ChatMessage) => setMsgs((prev) => prev.map((x) => (x.id === m.id ? m : x)));

  const toggleReaction = (m: ChatMessage, emoji: string) =>
    react(m.id, m.myReaction === emoji ? null : emoji)
      .then(replace)
      .catch((e) => setSendError(e instanceof Error ? e.message : 'Couldn’t react to that.'));

  const remove = (m: ChatMessage) =>
    Alert.alert('Delete this message?', m.mine ? 'It goes for everyone in the chat.' : 'It goes for everyone in the club’s chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          deleteMessage(m.id)
            .then(() => setMsgs((prev) => prev.filter((x) => x.id !== m.id)))
            .catch((e) => Alert.alert('Couldn’t delete it', e instanceof Error ? e.message : 'Try again.')),
      },
    ]);

  const reportIt = (m: ChatMessage) => {
    const go = (reason: string) =>
      report('message', m.id, reason)
        .then(() => Alert.alert('Thanks for telling us', 'Hound will look at it.'))
        .catch((e) => Alert.alert('Couldn’t report it', e instanceof Error ? e.message : 'Try again.'));
    Alert.alert('Report this message?', 'What’s wrong with it?', [
      { text: 'It’s mean or bullying', onPress: () => go('mean') },
      { text: 'It’s spam', onPress: () => go('spam') },
      { text: 'Something else', onPress: () => go('other') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const run = (fn: () => Promise<unknown>, after?: () => void) =>
    fn()
      .then(() => {
        if (after) after();
        else load();
      })
      .catch((e) => Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.'));

  const other = thread?.kind === 'dm' ? thread.people[0] : null;

  const menuItems = (): HoldItem[] => {
    if (!thread) return [];
    const items: HoldItem[] = [
      {
        label: thread.muted ? 'Unmute' : 'Mute',
        sub: thread.muted ? 'Pushes for this chat again' : 'No pushes for this chat',
        icon: thread.muted ? <BellIcon size={20} color={colors.text} /> : <BellSlashIcon size={20} color={colors.text} />,
        onPress: () => run(() => setChatMuted(chatId, !thread.muted)),
      },
    ];
    if (thread.kind === 'club' && thread.clubId) {
      const clubId = thread.clubId;
      items.push({ label: 'Open the club', icon: <UsersThreeIcon size={20} color={colors.text} />, onPress: () => navigation.navigate('Club', { clubId }) });
    }
    if (thread.kind === 'group') {
      items.push({ label: 'Add people', sub: 'Your friends', icon: <UserPlusIcon size={20} color={colors.text} />, onPress: () => setAddOpen(true) });
      items.push({
        label: 'Leave the group',
        icon: <SignOutIcon size={20} color={colors.amber} />,
        tint: colors.amber,
        onPress: () =>
          Alert.alert(`Leave ${thread.name}?`, 'You won’t get its messages any more. Someone in it can add you again.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => run(() => leaveChat(chatId), onBack) },
          ]),
      });
    }
    if (other) {
      items.push(
        thread.blocked
          ? { label: `Unblock ${firstName(other.name)}`, icon: <ProhibitIcon size={20} color={colors.text} />, onPress: () => run(() => setBlocked(other.id, false)) }
          : {
              label: `Block ${firstName(other.name)}`,
              sub: 'They can’t message you, and you won’t see theirs',
              icon: <ProhibitIcon size={20} color={colors.amber} />,
              tint: colors.amber,
              onPress: () =>
                Alert.alert(`Block ${other.name}?`, 'They can’t message you, and you won’t see their messages or walks. Unblock any time in Settings.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Block', style: 'destructive', onPress: () => run(() => setBlocked(other.id, true)) },
                ]),
            },
      );
    }
    return items;
  };

  const subline = !thread
    ? ''
    : thread.kind === 'dm'
      ? other?.username
        ? `@${other.username}`
        : ''
      : thread.kind === 'club'
        ? `Club chat · ${thread.count} ${thread.count === 1 ? 'member' : 'members'}`
        : `You, ${thread.people.map((p) => firstName(p.name)).join(', ')}${thread.count > thread.people.length + 1 ? ', …' : ''} · ${thread.count}`;

  // Newest first for the inverted list, a day's label after (above) its
  // first message.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const now = new Date();
    let lastDay = '';
    let lastUser = '';
    for (const m of msgs) {
      const k = dayKey(m.at);
      if (k !== lastDay) {
        out.push({ type: 'day', key: `day-${k}`, label: recordingDay(m.at, now) });
        lastDay = k;
        lastUser = '';
      }
      out.push({ type: 'msg', key: m.id, m, showWho: m.user.id !== lastUser });
      lastUser = m.user.id;
    }
    return out.reverse();
  }, [msgs]);

  const many = thread?.kind !== 'dm';

  const renderMessage = (m: ChatMessage, showWho: boolean) => {
    const mine = m.mine;
    const who = many && !mine;
    const reactions = Object.entries(m.reactions).filter(([, n]) => n > 0);
    let body: React.ReactNode;
    if (m.kind === 'sticker') {
      body = <Text style={styles.sticker}>{m.body ?? '🐾'}</Text>;
    } else if (m.kind === 'nudge') {
      body = (
        <View style={[styles.nudge, { borderColor: blue, backgroundColor: withAlpha(blue, mine ? 0.18 : 0.08) }]}>
          <Text style={styles.nudgeText}>👋 {m.body ?? 'Walk later?'}</Text>
        </View>
      );
    } else if (m.kind === 'recording') {
      const r = m.recording;
      body = r ? (
        <Pressable onPress={() => navigation.navigate('SocialRecording', { sessionId: r.sessionId })} style={({ pressed }) => [styles.share, pressed && { opacity: 0.85 }]} accessibilityRole="button">
          <RouteMap points={r.points.map(([lat, lng]) => ({ lat, lng }))} height={110} drawing />
          <View style={styles.shareFoot}>
            <PersonSimpleRunIcon size={16} color={blue} weight="bold" />
            <Text style={styles.shareText} numberOfLines={2}>
              {mine ? 'You' : firstName(r.user.name)} {DID[r.activity] ?? 'went'} {fmtDist(r.distanceMi)}
              {r.minutes ? ` · ${unitPace(r.minutes, r.distanceMi) ?? ''}` : ''}
            </Text>
            <CaretRightIcon size={14} color={withAlpha(colors.text, 0.5)} />
          </View>
        </Pressable>
      ) : (
        <View style={[styles.bubble, styles.theirs]}>
          <Text style={styles.faint}>🏃 A walk or run you can’t see</Text>
        </View>
      );
    } else if (m.kind === 'game') {
      const g = m.game;
      if (g) {
        const Icon = kindIcon(g.kind as any);
        const ends = g.endsAt ? new Date(g.endsAt) : null;
        const days = ends ? Math.ceil((ends.getTime() - Date.now()) / 86400000) : null;
        const when = days == null ? '' : days <= 0 ? 'Ended' : days === 1 ? 'Ends today' : `${days} days left`;
        body = (
          <View style={styles.share}>
            <View style={styles.gameHead}>
              <View style={[styles.gameIcon, { backgroundColor: withAlpha(blue, 0.15) }]}>
                <Icon size={22} color={blue} weight="fill" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.gameName} numberOfLines={2}>
                  {g.name}
                </Text>
                <Text style={styles.faint}>{[when, `${g.players} in`].filter(Boolean).join(' · ')}</Text>
              </View>
            </View>
            <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
              {g.joined ? (
                <ActButton label="Open" small soft onPress={() => navigation.navigate('ChallengeDetail', { challengeId: g.id })} />
              ) : days != null && days <= 0 ? null : (
                <ActButton label="Join" small onPress={() => navigation.navigate('ChallengeDetail', { challengeId: g.id })} />
              )}
            </View>
          </View>
        );
      } else {
        body = (
          <View style={[styles.bubble, styles.theirs]}>
            <Text style={styles.faint}>🎮 {m.body ?? 'A game'}</Text>
          </View>
        );
      }
    } else {
      body = (
        <View style={[styles.bubble, mine ? { backgroundColor: blue, borderBottomRightRadius: 6 } : [styles.theirs, { borderBottomLeftRadius: 6 }]]}>
          <Text style={[styles.msgText, mine && { color: '#fff' }]} selectable>
            {m.body}
          </Text>
        </View>
      );
    }
    return (
      <View style={[styles.msgRow, mine ? { justifyContent: 'flex-end' } : null, showWho ? { marginTop: 10 } : null]}>
        {who && <View style={{ width: 30 }}>{showWho && <PersonAvatar p={m.user} size={28} />}</View>}
        <View style={[styles.msgCol, mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
          {who && showWho && <Text style={styles.who}>{firstName(m.user.name)}</Text>}
          <Pressable onLongPress={() => setHeld(m)} delayLongPress={300} accessibilityHint="Hold to react">
            {body}
          </Pressable>
          {reactions.length > 0 && (
            <View style={[styles.reactions, mine ? { justifyContent: 'flex-end' } : null]}>
              {reactions.map(([e, n]) => (
                <Pressable
                  key={e}
                  onPress={() => toggleReaction(m, e)}
                  style={[styles.reaction, m.myReaction === e && { borderColor: blue, backgroundColor: withAlpha(blue, 0.15) }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${e} ${n}`}
                >
                  <Text style={styles.reactionText}>
                    {e} {n}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    );
  };

  const blocked = thread?.kind === 'dm' && thread.blocked;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.head}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.headBtn}>
          <ArrowLeftIcon size={20} color={colors.text} weight="bold" />
        </Pressable>
        {thread && <ChatAvatar chat={thread} kind={thread.kind} size={38} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {thread?.name ?? ' '}
          </Text>
          {subline ? (
            <Text style={styles.subline} numberOfLines={1}>
              {subline}
            </Text>
          ) : null}
        </View>
        {thread && (
          <Pressable onPress={() => setMenuOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="More" style={styles.headBtn}>
            <DotsThreeIcon size={22} color={colors.text} weight="bold" />
          </Pressable>
        )}
        <HomeButton size={36} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!thread && loadError ? (
          <View style={{ flex: 1, padding: 24, gap: 12 }}>
            <Text style={styles.faint}>{loadError}</Text>
            <Button label="Try again" small onPress={load} />
          </View>
        ) : !thread ? (
          <ActivityIndicator color={blue} style={{ flex: 1 }} />
        ) : rows.length === 0 ? (
          <Pressable style={styles.emptyWrap} onPress={Keyboard.dismiss}>
            <Text style={styles.empty}>
              {thread.kind === 'club' ? 'Say hi to the club.' : thread.kind === 'dm' ? `Say hi to ${firstName(thread.name)}.` : 'Say hi to the group.'}
            </Text>
          </Pressable>
        ) : (
          <FlatList
            data={rows}
            inverted
            keyExtractor={(r) => r.key}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10 }}
            renderItem={({ item }) =>
              item.type === 'day' ? (
                <Text style={styles.day}>{item.label}</Text>
              ) : (
                renderMessage(item.m, item.showWho)
              )
            }
            ListFooterComponent={
              more ? (
                <View style={{ alignItems: 'center', paddingVertical: 10 }}>
                  {loadingEarlier ? <ActivityIndicator color={blue} /> : <Button label="Load earlier" small variant="secondary" onPress={loadEarlier} />}
                </View>
              ) : null
            }
          />
        )}

        {thread && (
          <View style={[styles.composerWrap, { paddingBottom: kbUp ? 8 : Math.max(insets.bottom, 8) }]}>
            {sendError ? (
              <Pressable onPress={() => setSendError(null)} style={styles.errorRow} accessibilityRole="button" accessibilityLabel="Dismiss">
                <Text style={styles.error}>{sendError}</Text>
                <XIcon size={13} color={colors.amber} />
              </Pressable>
            ) : null}
            {blocked ? (
              <View style={styles.blockedRow}>
                <Text style={[styles.faint, { flex: 1 }]}>You blocked them.</Text>
                <Button label="Unblock" small variant="secondary" onPress={() => other && run(() => setBlocked(other.id, false))} />
              </View>
            ) : (
              <View style={styles.composer}>
                <Pressable
                  onPress={() => setPlus('menu')}
                  style={[styles.plus, { backgroundColor: withAlpha(blue, 0.15) }]}
                  accessibilityRole="button"
                  accessibilityLabel="Share a walk, a game, a sticker or a nudge"
                >
                  <PlusIcon size={20} color={blue} weight="bold" />
                </Pressable>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Message"
                  placeholderTextColor={withAlpha(colors.text, 0.4)}
                  multiline
                  maxLength={1000}
                  maxFontSizeMultiplier={1.3}
                  style={styles.input}
                />
                <Pressable
                  onPress={sendText}
                  disabled={sending || !draft.trim()}
                  style={[styles.send, { backgroundColor: ACT_ORANGE }, (sending || !draft.trim()) && { opacity: 0.4 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                >
                  {sending ? <ActivityIndicator color="#fff" size="small" /> : <PaperPlaneRightIcon size={18} color="#fff" weight="fill" />}
                </Pressable>
              </View>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {plus && <PlusSheet page={plus} setPage={setPlus} sending={sending} onSend={send} />}

      {held && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setHeld(null)}>
          <Pressable style={styles.dim} onPress={() => setHeld(null)} accessibilityRole="button" accessibilityLabel="Close">
            <Pressable style={styles.heldCard} onPress={() => {}}>
              <View style={styles.reactRow}>
                {REACTIONS.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => {
                      const m = held;
                      setHeld(null);
                      toggleReaction(m, e);
                    }}
                    style={[styles.reactBtn, held.myReaction === e && { backgroundColor: withAlpha(blue, 0.2) }]}
                    accessibilityRole="button"
                    accessibilityLabel={`React ${e}`}
                  >
                    <Text style={{ fontSize: 26 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
              {!held.mine && (
                <Pressable
                  style={styles.heldItem}
                  onPress={() => {
                    const m = held;
                    setHeld(null);
                    reportIt(m);
                  }}
                  accessibilityRole="button"
                >
                  <FlagIcon size={19} color={colors.amber} />
                  <Text style={[styles.heldText, { color: colors.amber }]}>Report</Text>
                </Pressable>
              )}
              {(held.mine || thread?.canModerate) && (
                <Pressable
                  style={styles.heldItem}
                  onPress={() => {
                    const m = held;
                    setHeld(null);
                    remove(m);
                  }}
                  accessibilityRole="button"
                >
                  <TrashIcon size={19} color={colors.amber} />
                  <Text style={[styles.heldText, { color: colors.amber }]}>Delete</Text>
                </Pressable>
              )}
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {menuOpen && thread && (
        <HoldMenu icon={<ChatAvatar chat={thread} kind={thread.kind} size={40} />} title={thread.name} sub={subline || undefined} items={menuItems()} onClose={() => setMenuOpen(false)} />
      )}

      <FriendPickerSheet
        visible={addOpen}
        title="Add people"
        forGroup
        max={Math.max(1, maxGroup - (thread?.count ?? 1))}
        exclude={thread?.people.map((p) => p.id)}
        busy={adding}
        error={addError}
        onClose={() => {
          setAddOpen(false);
          setAddError(null);
        }}
        onDone={async (ids) => {
          setAdding(true);
          setAddError(null);
          try {
            await addToGroup(chatId, ids);
            setAddOpen(false);
            load();
          } catch (e) {
            setAddError(e instanceof Error ? e.message : 'Couldn’t add them.');
          } finally {
            setAdding(false);
          }
        }}
      />
    </SafeAreaView>
  );
}

// The "+" menu: share a walk or run, invite to a game, a sticker, a nudge.
function PlusSheet({
  page,
  setPage,
  sending,
  onSend,
}: {
  page: PlusPage;
  setPage: (p: PlusPage | null) => void;
  sending: boolean;
  onSend: (kind: MessageKind, body?: string | null, ref?: string | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const insets = useSafeAreaInsets();
  const [recs, setRecs] = useState<Recording[] | null | undefined>(undefined);
  const [games, setGames] = useState<Challenge[] | null | undefined>(undefined);
  const asked = useRef({ recs: false, games: false });

  useEffect(() => {
    if (page === 'recording' && !asked.current.recs) {
      asked.current.recs = true;
      getPastRecordings(null, 20).then((r) => setRecs(r ? r.filter((x) => x.points.length > 1) : null));
    }
    if (page === 'game' && !asked.current.games) {
      asked.current.games = true;
      supabaseChallengesProvider
        .listMyChallenges()
        .then((cs) => setGames(cs.filter((c) => new Date(c.endsAt).getTime() > Date.now())))
        .catch(() => setGames(null));
    }
  }, [page]);

  const title =
    page === 'menu' ? 'Share' : page === 'recording' ? 'Share a walk or run' : page === 'game' ? 'Invite to a game' : page === 'sticker' ? 'Send a hound sticker' : 'Nudge';

  const option = (label: string, icon: React.ReactNode, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} style={({ pressed }) => [styles.option, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]} accessibilityRole="button">
      <View style={[styles.optionIcon, { backgroundColor: withAlpha(blue, 0.15) }]}>{icon}</View>
      <Text style={styles.optionText}>{label}</Text>
      <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
    </Pressable>
  );

  const loading = <ActivityIndicator color={blue} style={{ marginVertical: 24 }} />;

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => setPage(null)}>
      <Pressable style={styles.sheetDim} onPress={() => setPage(null)} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]} onPress={() => {}}>
          <View style={styles.sheetHead}>
            {page !== 'menu' && (
              <Pressable onPress={() => setPage('menu')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
                <ArrowLeftIcon size={18} color={colors.text} weight="bold" />
              </Pressable>
            )}
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable onPress={() => setPage(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 4 }}>
            {page === 'menu' && [
              option('Share a walk or run', <PersonSimpleRunIcon size={20} color={blue} weight="bold" />, () => setPage('recording')),
              option('Invite to a game', <GameControllerIcon size={20} color={blue} weight="bold" />, () => setPage('game')),
              option('Send a hound sticker', <PawPrintIcon size={20} color={blue} weight="fill" />, () => setPage('sticker')),
              option('Nudge', <HandWavingIcon size={20} color={blue} weight="bold" />, () => setPage('nudge')),
            ]}
            {page === 'recording' &&
              (recs === undefined ? (
                loading
              ) : recs === null ? (
                <Text style={styles.faint}>Couldn’t load your walks. Try again.</Text>
              ) : recs.length === 0 ? (
                <Text style={styles.faint}>Nothing recorded yet. Record a walk or run in Move, then share it here.</Text>
              ) : (
                recs.map((r) => (
                  <Pressable
                    key={r.id}
                    disabled={sending}
                    onPress={() => onSend('recording', null, r.id)}
                    style={({ pressed }) => [styles.pickRow, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]}
                    accessibilityRole="button"
                  >
                    <View style={{ width: 70 }}>
                      <RouteMap points={r.points} height={46} drawing />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optionText}>
                        {RECORDING_NAME[r.kind]} · {fmtDist(r.distanceMi)}
                      </Text>
                      <Text style={styles.faint}>
                        {recordingDay(r.startedAt)}
                        {r.minutes ? ` · ${unitPace(r.minutes, r.distanceMi) ?? `${Math.round(r.minutes)} min`}` : ''}
                      </Text>
                    </View>
                  </Pressable>
                ))
              ))}
            {page === 'game' &&
              (games === undefined ? (
                loading
              ) : games === null ? (
                <Text style={styles.faint}>Couldn’t load your games. Try again.</Text>
              ) : games.length === 0 ? (
                <Text style={styles.faint}>You’re not in a game right now. Start one on Games, then invite them here.</Text>
              ) : (
                games.map((c) => {
                  const Icon = kindIcon(c.kind);
                  return (
                    <Pressable
                      key={c.id}
                      disabled={sending}
                      onPress={() => onSend('game', null, c.id)}
                      style={({ pressed }) => [styles.pickRow, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]}
                      accessibilityRole="button"
                    >
                      <View style={[styles.optionIcon, { backgroundColor: withAlpha(blue, 0.15) }]}>
                        <Icon size={20} color={blue} weight="fill" />
                      </View>
                      <Text style={[styles.optionText, { flex: 1 }]} numberOfLines={2}>
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })
              ))}
            {page === 'sticker' && (
              <View style={styles.stickers}>
                {STICKERS.map((s) => (
                  <Pressable
                    key={s}
                    disabled={sending}
                    onPress={() => onSend('sticker', s)}
                    style={({ pressed }) => [styles.stickerBtn, { backgroundColor: withAlpha(blue, pressed ? 0.25 : 0.1) }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Send ${s}`}
                  >
                    <Text style={{ fontSize: 40 }}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {page === 'nudge' &&
              NUDGES.map((n) => (
                <Pressable
                  key={n}
                  disabled={sending}
                  onPress={() => onSend('nudge', n)}
                  style={({ pressed }) => [styles.nudgePick, { borderColor: blue }, pressed && { backgroundColor: withAlpha(blue, 0.12) }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.nudgeText}>👋 {n}</Text>
                </Pressable>
              ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    headBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 16.5, fontFamily: font.headingSemibold, color: colors.text },
    subline: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    day: { alignSelf: 'center', fontSize: 12, color: withAlpha(colors.text, 0.5), marginVertical: 10, fontFamily: font.heading },
    msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 3 },
    msgCol: { maxWidth: '80%', gap: 3 },
    who: { fontSize: 12, color: withAlpha(colors.text, 0.6), marginLeft: 4 },
    bubble: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18 },
    theirs: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
    msgText: { fontSize: 15.5, lineHeight: 21, color: colors.text },
    sticker: { fontSize: 52, lineHeight: 62 },
    nudge: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
    nudgeText: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    share: { width: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
    shareFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
    shareText: { flex: 1, fontSize: 13.5, fontFamily: font.heading, color: colors.text },
    gameHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
    gameIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    gameName: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    faint: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    reaction: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.divider,
      backgroundColor: colors.surface,
    },
    reactionText: { fontSize: 12.5, color: colors.text },
    emptyWrap: { flex: 1, padding: 30, alignItems: 'center', justifyContent: 'center' },
    empty: { fontSize: 14.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    composerWrap: { paddingHorizontal: 10, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, backgroundColor: colors.bg },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    plus: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    input: {
      flex: 1,
      minHeight: 40,
      maxHeight: 120,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.divider,
      color: colors.text,
      fontSize: 15.5,
      fontFamily: font.body,
    },
    send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6, paddingBottom: 6 },
    error: { flex: 1, fontSize: 13, color: colors.amber },
    blockedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 6 },
    dim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.45)', justifyContent: 'center', padding: 24 },
    heldCard: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden' },
    reactRow: { flexDirection: 'row', justifyContent: 'space-around', padding: 12 },
    reactBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
    heldItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 50,
      paddingHorizontal: 18,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.12),
    },
    heldText: { fontSize: 15.5, fontFamily: font.headingSemibold },
    sheetDim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 14, paddingTop: 14, gap: 10 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
    sheetTitle: { flex: 1, fontSize: 17, fontFamily: font.headingSemibold, color: colors.text },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12 },
    optionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    optionText: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 12 },
    stickers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', paddingVertical: 6 },
    stickerBtn: { width: 76, height: 76, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    nudgePick: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11, alignSelf: 'flex-start' },
  });
}
