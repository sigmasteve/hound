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
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowBendUpLeftIcon,
  ArrowLeftIcon,
  BellIcon,
  BellSlashIcon,
  CaretRightIcon,
  CopyIcon,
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
  TranslateIcon,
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
import { phoneLang, pickedLang, setReaderLang, noteTranslate, useChatTranslate } from './chatTranslate';
import { langName, nativeName, PICKABLE, uiWords } from './langDetect';
import { ActButton, ChatAvatar, firstName, FriendPickerSheet, PersonAvatar, useTogetherBlue } from './chatPieces';
import {
  addToGroup,
  deleteMessage,
  getChat,
  getReactors,
  getSocialState,
  leaveChat,
  noteSocial,
  react,
  REACTIONS,
  report,
  sendMessage,
  setBlocked,
  setChatMuted,
  undeleteMessage,
  type ChatMessage,
  type Reactors,
  type SeenPerson,
  type ChatThread,
  type MessageKind,
} from './socialApi';

// A chat (0433; Fr4 on the design canvas): text, cheers on any message, and
// Hound things you can act on: a walk or run with its route, a game with
// Join, a hound sticker, a nudge. Newest at the bottom; it reads again every
// 4 s while it's on screen and Hound is in front.
// Since 0435 (Rd1-Rd7): "Seen" under your messages (one-on-one: when they
// read it; a group or club: "Seen by 2 of 3", tap for who), tapbacks as the
// leaderboard's chips on the bubble's corner (tap to add or take back yours,
// hold for who; double-tap for a quick 👏), Reply and Copy in the hold menu,
// and Delete leaving a line with Undo.
// Since 0460 (Tr1-Tr5): Translate under a message that isn't in your language,
// shown in place with See original, and Always translate for a chat
// (chatTranslate.ts).

const PAGE = 40;
const POLL_MS = 4000;
const STICKERS = ['🐾', '🐶', '🦴', '🏃', '🔥', '🎉'];
const NUDGES = ['Walk later?', 'Run tomorrow?', 'You got this!'];
const DID: Record<string, string> = { walk: 'walked', run: 'ran', hike: 'hiked', ride: 'rode' };
const DOUBLE_TAP_MS = 300;
const UNDO_MS = 5000;

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

// "2:14 PM", or "Tue 2:14 PM" on another day.
function seenTime(iso: string): string {
  const d = new Date(iso);
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${t}`;
}

// What a message says, in a line (the hold menu, a reply's quote).
function lineOf(m: ChatMessage): string {
  if (m.kind === 'sticker') return m.body ?? '🐾';
  if (m.kind === 'nudge') return `👋 ${m.body ?? 'a nudge'}`;
  if (m.kind === 'recording') return '🏃 a walk or run';
  if (m.kind === 'game') return `🎮 ${m.game?.name ?? m.body ?? 'a game'}`;
  return m.body ?? '';
}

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
  const tr = useChatTranslate(chatId, msgs);
  const words = uiWords(tr.lang);
  const [more, setMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [plus, setPlus] = useState<PlusPage | null>(null);
  const [held, setHeld] = useState<ChatMessage | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [seenFor, setSeenFor] = useState<ChatMessage | null>(null);
  const [reactorsFor, setReactorsFor] = useState<ChatMessage | null>(null);
  const [undo, setUndo] = useState<ChatMessage | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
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
      const m = await sendMessage(chatId, kind, body ?? null, ref ?? null, replyTo?.id ?? null);
      setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      if (kind === 'text') setDraft('');
      if (replyTo) {
        noteSocial('reply');
        setReplyTo(null);
      }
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

  // Delete for everyone: it stays as a line, with Undo for a few seconds.
  const remove = (m: ChatMessage) =>
    deleteMessage(m.id)
      .then(() => {
        replace({ ...m, body: null, reactions: {}, myReaction: null, reply: null, deleted: m.mine ? 'own' : 'removed', deletedByMe: true });
        if (undoTimer.current) clearTimeout(undoTimer.current);
        setUndo(m);
        undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
      })
      .catch((e) => Alert.alert('Couldn’t delete it', e instanceof Error ? e.message : 'Try again.'));

  const undoDelete = () => {
    const m = undo;
    if (!m) return;
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    noteSocial('undo');
    undeleteMessage(m.id)
      .then(replace)
      .catch((e) => Alert.alert('Couldn’t bring it back', e instanceof Error ? e.message : 'Try again.'));
  };

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  // Double-tap a message for a quick 👏.
  const tapMessage = (m: ChatMessage) => {
    const now = Date.now();
    const last = lastTap.current;
    if (last && last.id === m.id && now - last.t < DOUBLE_TAP_MS) {
      lastTap.current = null;
      if (m.myReaction !== '👏') {
        noteSocial('double_tap');
        toggleReaction(m, '👏');
      }
      return;
    }
    lastTap.current = { id: m.id, t: now };
  };

  const copy = (m: ChatMessage) => {
    const t = lineOf(m);
    if (t) Clipboard.setStringAsync(t).catch(() => {});
  };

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
    if (tr.on) {
      items.push({
        label: tr.auto ? 'Always translate: on' : 'Always translate: off',
        sub: tr.auto
          ? `Messages in other languages show in ${langName(tr.lang, 'en')}. Tap to turn off.`
          : `Show messages in other languages in ${langName(tr.lang, 'en')} as they arrive`,
        icon: <TranslateIcon size={20} color={colors.text} />,
        onPress: () => tr.setAuto(!tr.auto),
      });
      items.push({
        label: `Translate into: ${langName(tr.lang, 'en')}`,
        sub: pickedLang() ? 'Your pick, for every chat' : 'Your phone’s language',
        icon: <TranslateIcon size={20} color={colors.text} />,
        onPress: () => setLangOpen(true),
      });
    }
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

  // "Seen" (0435): one-on-one, under the last message of yours they've read;
  // a group or club, under your latest message, how many have.
  const seen = thread?.seen ?? null;
  const seenLine = useMemo(() => {
    if (!thread || !seen?.on || seen.total === 0) return null;
    const mine = msgs.filter((m) => m.mine && !m.deleted);
    if (mine.length === 0) return null;
    if (thread.kind === 'dm') {
      const p = seen.people[0];
      if (!p?.readAt) return null;
      const target = [...mine].reverse().find((m) => ms(m.at) <= ms(p.readAt));
      return target ? { id: target.id, readers: [p] as SeenPerson[], label: `Seen ${seenTime(p.readAt)}`, tap: false } : null;
    }
    const last = mine[mine.length - 1];
    const readers = seen.people.filter((p) => p.readAt && ms(p.readAt) >= ms(last.at));
    if (readers.length === 0) return null;
    const label = readers.length >= seen.total ? 'Seen by everyone' : `Seen by ${readers.length} of ${seen.total}`;
    return { id: last.id, readers, label, tap: true };
  }, [thread, seen, msgs]);

  // A message's words as you see them: translated, unless you asked for the original.
  const shownBody = (m: ChatMessage): string | null => {
    const t = tr.shown[m.id];
    return t?.status === 'done' && !t.original ? t.text : m.body;
  };

  const renderMessage = (m: ChatMessage, showWho: boolean) => {
    const mine = m.mine;
    const who = many && !mine;
    if (m.deleted) {
      const label =
        m.deleted === 'own'
          ? mine
            ? 'You deleted a message'
            : 'Message deleted'
          : thread?.kind === 'club'
            ? 'Removed by an organizer'
            : 'Message removed';
      return (
        <View style={[styles.msgRow, mine ? { justifyContent: 'flex-end' } : null, showWho ? { marginTop: 10 } : null]}>
          {who && <View style={{ width: 30 }}>{showWho && <PersonAvatar p={m.user} size={28} />}</View>}
          <View style={styles.gone}>
            <ProhibitIcon size={13} color={withAlpha(colors.text, 0.45)} />
            <Text style={styles.goneText}>{label}</Text>
          </View>
        </View>
      );
    }
    const reactions = Object.entries(m.reactions).filter(([, n]) => n > 0);
    let body: React.ReactNode;
    if (m.kind === 'sticker') {
      body = <Text style={styles.sticker}>{m.body ?? '🐾'}</Text>;
    } else if (m.kind === 'nudge') {
      body = (
        <View style={[styles.nudge, { borderColor: blue, backgroundColor: withAlpha(blue, mine ? 0.18 : 0.08) }]}>
          <Text style={styles.nudgeText}>👋 {shownBody(m) ?? 'Walk later?'}</Text>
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
      const t = tr.shown[m.id];
      const translated = t?.status === 'done' && !t.original;
      body = (
        <View
          style={[
            styles.bubble,
            mine ? { backgroundColor: blue, borderBottomRightRadius: 6 } : [styles.theirs, { borderBottomLeftRadius: 6 }],
            translated && { backgroundColor: withAlpha(colors.accent, 0.14) },
          ]}
        >
          <Text style={[styles.msgText, mine && { color: '#fff' }]} selectable>
            {shownBody(m)}
          </Text>
        </View>
      );
    }
    // Translate (0460): under someone else's message in another language.
    const from = tr.candidates.get(m.id);
    const tShown = tr.shown[m.id];
    const translateLine =
      !from || mine ? null : tShown?.status === 'loading' ? (
        <View style={styles.trRow}>
          <ActivityIndicator size="small" color={withAlpha(colors.text, 0.5)} />
          <Text style={styles.trNote}>{words.working}</Text>
        </View>
      ) : tShown?.status === 'done' ? (
        <View style={styles.trRow}>
          <Text style={styles.trNote}>
            {tShown.original ? langName(tShown.from ?? from, tr.lang) : `${words.translated} ${langName(tShown.from ?? from, tr.lang)}`} ·
          </Text>
          <Pressable onPress={() => tr.toggleOriginal(m)} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.trLink, { color: colors.accent }]}>{tShown.original ? words.translate : words.original}</Text>
          </Pressable>
        </View>
      ) : tr.limitHit && tShown?.status === 'failed' ? (
        <Text style={[styles.trNote, { marginLeft: 4, marginBottom: 8 }]}>That’s today’s translations. More tomorrow.</Text>
      ) : (
        <Pressable onPress={() => tr.tap(m)} hitSlop={8} style={styles.trRow} accessibilityRole="button" accessibilityLabel={words.translate}>
          <TranslateIcon size={14} color={colors.accent} weight="bold" />
          <Text style={[styles.trLink, { color: colors.accent }]}>{words.translate}</Text>
        </Pressable>
      );
    return (
      <View style={[styles.msgRow, mine ? { justifyContent: 'flex-end' } : null, showWho ? { marginTop: 10 } : null]}>
        {who && <View style={{ width: 30 }}>{showWho && <PersonAvatar p={m.user} size={28} />}</View>}
        <View style={[styles.msgCol, mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
          {who && showWho && <Text style={styles.who}>{firstName(m.user.name)}</Text>}
          <Pressable
            onPress={() => tapMessage(m)}
            onLongPress={() => setHeld(m)}
            delayLongPress={300}
            accessibilityHint="Double-tap to cheer, hold for more"
          >
            {m.reply && (
              <View style={[styles.quote, { borderLeftColor: blue }, mine ? { alignSelf: 'flex-end' } : null]}>
                <Text style={[styles.quoteName, { color: blue }]} numberOfLines={1}>
                  {m.reply.mine ? 'You' : m.reply.name}
                </Text>
                <Text style={styles.quoteText} numberOfLines={2}>
                  {m.reply.deleted ? 'Deleted message' : (m.reply.text ?? '…')}
                </Text>
              </View>
            )}
            {body}
          </Pressable>
          {translateLine}
          {reactions.length > 0 && (
            // The leaderboard's chips (PersonActions), on the bubble's corner.
            <View style={[styles.reactions, mine ? { justifyContent: 'flex-end', marginRight: 6 } : { marginLeft: 6 }]}>
              {reactions.map(([e, n]) => {
                const me = m.myReaction === e;
                return (
                  <Pressable
                    key={e}
                    onPress={() => toggleReaction(m, e)}
                    onLongPress={() => {
                      noteSocial('reactors_open');
                      setReactorsFor(m);
                    }}
                    delayLongPress={300}
                    style={[styles.chip, me && { borderColor: withAlpha(colors.accent, 0.6), backgroundColor: withAlpha(colors.accent, 0.14) }]}
                    accessibilityRole="button"
                    accessibilityLabel={me ? `Take back ${e}, ${n}` : `${e} ${n}, tap to add yours`}
                    accessibilityHint="Hold to see who"
                  >
                    <Text style={styles.chipEmoji}>{e}</Text>
                    <Text style={[styles.chipCount, me && { color: colors.accentActive }]}>{n}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {seenLine && seenLine.id === m.id && (
            <Pressable
              disabled={!seenLine.tap}
              onPress={() => {
                noteSocial('seen_open');
                setSeenFor(m);
              }}
              hitSlop={6}
              style={styles.seenRow}
              accessibilityRole={seenLine.tap ? 'button' : 'text'}
              accessibilityLabel={seenLine.label}
            >
              <View style={{ flexDirection: 'row', marginRight: 2 }}>
                {seenLine.readers.slice(0, 3).map((p, i) => (
                  <View key={p.id} style={{ marginLeft: i ? -5 : 0 }}>
                    <PersonAvatar p={p} size={16} />
                  </View>
                ))}
              </View>
              <Text style={[styles.seenText, seenLine.tap && { color: blue, fontFamily: font.heading }]}>
                {seenLine.label}
                {seenLine.tap ? ' ›' : ''}
              </Text>
            </Pressable>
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
        {tr.offer && thread && (
          // After your second Translate in a chat (Tr3): once, for this chat.
          <View style={styles.trOffer}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TranslateIcon size={18} color={colors.accent} weight="bold" />
              <Text style={styles.trOfferText}>
                {thread.kind === 'dm'
                  ? `Show ${firstName(thread.name)}’s messages in ${langName(tr.lang, 'en')}?`
                  : `Show messages in other languages in ${langName(tr.lang, 'en')}?`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button label="Always translate" small onPress={() => tr.answerOffer(true)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Not now" small variant="secondary" onPress={() => tr.answerOffer(false)} />
              </View>
            </View>
          </View>
        )}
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
            {replyTo && !blocked ? (
              <View style={[styles.replyBar, { borderLeftColor: blue }]}>
                <ArrowBendUpLeftIcon size={15} color={blue} weight="bold" />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.quoteName, { color: blue }]} numberOfLines={1}>
                    Replying to {replyTo.mine ? 'yourself' : firstName(replyTo.user.name)}
                  </Text>
                  <Text style={styles.quoteText} numberOfLines={1}>
                    {lineOf(replyTo)}
                  </Text>
                </View>
                <Pressable onPress={() => setReplyTo(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Don’t reply">
                  <XIcon size={16} color={withAlpha(colors.text, 0.6)} />
                </Pressable>
              </View>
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

      {undo && (
        <View style={[styles.toast, { bottom: Math.max(insets.bottom, 8) + 64 }]}>
          <Text style={styles.toastText}>Message deleted</Text>
          <Pressable onPress={undoDelete} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.toastUndo, { color: colors.accentActive }]}>Undo</Text>
          </Pressable>
        </View>
      )}

      {held && (
        // Hold a message (Rd6, Rd7): the tapback bar over it, then Reply,
        // Copy, Report (theirs) and Delete for everyone (yours, or anyone's
        // for a club's organizers).
        <Modal transparent animationType="fade" visible onRequestClose={() => setHeld(null)}>
          <Pressable style={styles.dim} onPress={() => setHeld(null)} accessibilityRole="button" accessibilityLabel="Close">
            <View style={[styles.heldWrap, held.mine ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
              <View style={styles.reactBar}>
                {REACTIONS.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => {
                      const m = held;
                      setHeld(null);
                      toggleReaction(m, e);
                    }}
                    style={[styles.reactBtn, held.myReaction === e && { backgroundColor: withAlpha(colors.accent, 0.25) }]}
                    accessibilityRole="button"
                    accessibilityLabel={held.myReaction === e ? `Take back ${e}` : `React ${e}`}
                  >
                    <Text style={{ fontSize: 24 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={[styles.heldBubble, held.mine ? { backgroundColor: blue } : null]}>
                <Text style={[styles.msgText, held.mine && { color: '#fff' }]} numberOfLines={4}>
                  {lineOf(held)}
                </Text>
              </View>
              <View style={styles.heldCard}>
                <Pressable
                  style={styles.heldItem}
                  onPress={() => {
                    const m = held;
                    setHeld(null);
                    setReplyTo(m);
                  }}
                  accessibilityRole="button"
                >
                  <ArrowBendUpLeftIcon size={19} color={colors.text} />
                  <Text style={styles.heldText}>Reply</Text>
                </Pressable>
                {!!lineOf(held) && (held.kind === 'text' || held.kind === 'nudge') && (
                  <Pressable
                    style={styles.heldItem}
                    onPress={() => {
                      const m = held;
                      setHeld(null);
                      copy(m);
                    }}
                    accessibilityRole="button"
                  >
                    <CopyIcon size={19} color={colors.text} />
                    <Text style={styles.heldText}>Copy</Text>
                  </Pressable>
                )}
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
                    <Text style={[styles.heldText, { color: colors.amber }]}>Delete for everyone</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </Pressable>
        </Modal>
      )}

      {seenFor && thread?.seen && (
        <SeenSheet
          m={seenFor}
          people={thread.seen.people}
          total={thread.seen.total}
          canNudge={thread.kind === 'group'}
          onNudge={(names) => {
            noteSocial('seen_nudge');
            setSeenFor(null);
            send('nudge', `${names}, see this?`);
          }}
          onClose={() => setSeenFor(null)}
        />
      )}

      {reactorsFor && <ReactorsSheet m={reactorsFor} onClose={() => setReactorsFor(null)} />}

      {langOpen && <LangSheet current={tr.lang} onClose={() => setLangOpen(false)} />}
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

// Who's seen your message (Rd3): who read it and when, who hasn't yet, and a
// Nudge for them in a group.
// Translate into (0460): the phone's language, or one you pick, for every
// chat on this phone.
function LangSheet({ current, onClose }: { current: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const phone = phoneLang();
  const pick = (l: string | null) => {
    noteTranslate('lang_pick');
    setReaderLang(l);
    onClose();
  };
  const row = (label: string, on: boolean, l: string | null) => (
    <Pressable key={l ?? 'phone'} onPress={() => pick(l)} style={({ pressed }) => [styles.langRow, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.langText, on && { color: colors.accent }]}>{label}</Text>
      {on && <Text style={[styles.langText, { color: colors.accent }]}>✓</Text>}
    </Pressable>
  );
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.langDim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={styles.langCard} onPress={() => {}}>
          <Text style={styles.langTitle}>Translate into</Text>
          <Text style={styles.faint}>Messages in other languages, in every chat on this phone.</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {row(`Your phone’s language · ${langName(phone, 'en')}`, !pickedLang(), null)}
            {PICKABLE.filter((l) => l !== phone).map((l) =>
              row(`${langName(l, 'en')}${nativeName(l) !== langName(l, 'en') ? ` · ${nativeName(l)}` : ''}`, pickedLang() === l, l),
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SeenSheet({
  m,
  people,
  total,
  canNudge,
  onNudge,
  onClose,
}: {
  m: ChatMessage;
  people: SeenPerson[];
  total: number;
  canNudge: boolean;
  onNudge: (names: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const insets = useSafeAreaInsets();
  const at = ms(m.at);
  const yes = people.filter((p) => p.readAt && ms(p.readAt) >= at);
  const no = people.filter((p) => !(p.readAt && ms(p.readAt) >= at));
  const shownNo = no.slice(0, 30);
  const row = (p: SeenPerson, right: string) => (
    <View key={p.id} style={styles.personRow}>
      <PersonAvatar p={p} size={32} />
      <Text style={[styles.optionText, { flex: 1 }]} numberOfLines={1}>
        {p.name}
      </Text>
      <Text style={styles.faint}>{right}</Text>
    </View>
  );
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.sheetDim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]} onPress={() => {}}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {lineOf(m)}
            </Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 4 }}>
            <Text style={[styles.sectionLabel, { color: blue }]}>Seen · {yes.length}</Text>
            {yes.length === 0 ? <Text style={styles.faint}>No one yet.</Text> : yes.map((p) => row(p, seenTime(p.readAt as string)))}
            {no.length > 0 && <Text style={[styles.sectionLabel, { marginTop: 10 }]}>Not yet · {total - yes.length}</Text>}
            {shownNo.map((p) => row(p, '—'))}
            {no.length > shownNo.length && <Text style={styles.faint}>and {no.length - shownNo.length} more</Text>}
            {canNudge && no.length > 0 && (
              <View style={{ flexDirection: 'row', marginTop: 8 }}>
                <ActButton
                  label={`👋 Nudge ${no.length === 1 ? firstName(no[0].name) : 'them'}`}
                  small
                  soft
                  onPress={() =>
                    onNudge(
                      no
                        .slice(0, 3)
                        .map((p) => firstName(p.name))
                        .join(', '),
                    )
                  }
                />
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// Who reacted (hold a chip): each emoji and its people.
function ReactorsSheet({ m, onClose }: { m: ChatMessage; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blue = useTogetherBlue();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Reactors[] | null | undefined>(undefined);
  useEffect(() => {
    getReactors(m.id)
      .then(setList)
      .catch(() => setList(null));
  }, [m.id]);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.sheetDim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]} onPress={() => {}}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Reactions</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={18} color={colors.text} weight="bold" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 4 }}>
            {list === undefined ? (
              <ActivityIndicator color={blue} style={{ marginVertical: 20 }} />
            ) : list === null ? (
              <Text style={styles.faint}>Couldn’t load them. Try again.</Text>
            ) : (
              list.map((r) => (
                <View key={r.emoji} style={{ gap: 2, marginBottom: 6 }}>
                  <Text style={styles.sectionLabel}>
                    {r.emoji} · {r.people.length}
                  </Text>
                  {r.people.map((p) => (
                    <View key={p.id} style={styles.personRow}>
                      <PersonAvatar p={p} size={30} />
                      <Text style={[styles.optionText, { flex: 1 }]} numberOfLines={1}>
                        {p.me ? 'You' : p.name}
                      </Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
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
    reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -9 },
    // PersonActions' chips (the leaderboard's tapbacks).
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.12),
      backgroundColor: colors.bg,
    },
    chipEmoji: { fontSize: 13 },
    chipCount: { fontSize: 12, fontFamily: font.heading, color: withAlpha(colors.text, 0.7) },
    langDim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.45)', justifyContent: 'center', padding: 28 },
    langCard: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 8 },
    langTitle: { fontSize: 16.5, fontFamily: font.headingSemibold, color: colors.text },
    langRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    langText: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    // Tight under its own bubble and clear of the next, so it reads as that message's.
    trRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: -1, marginBottom: 8, marginLeft: 4 },
    trNote: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    trLink: { fontSize: 12.5, fontFamily: font.headingSemibold },
    trOffer: { marginHorizontal: 12, marginTop: 8, padding: 12, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.surface },
    trOfferText: { flex: 1, fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    seenRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 2, marginRight: 4 },
    seenText: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    gone: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.divider,
    },
    goneText: { fontSize: 13, fontStyle: 'italic', color: withAlpha(colors.text, 0.55) },
    quote: { borderLeftWidth: 3, paddingLeft: 8, paddingVertical: 2, marginBottom: 4, maxWidth: 260 },
    quoteName: { fontSize: 12, fontFamily: font.heading },
    quoteText: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderLeftWidth: 3, paddingLeft: 8, paddingVertical: 4, marginBottom: 6, marginHorizontal: 4 },
    toast: {
      position: 'absolute',
      left: 16,
      right: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.divider,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    toastText: { flex: 1, fontSize: 14, color: colors.text },
    toastUndo: { fontSize: 14, fontFamily: font.headingSemibold },
    heldWrap: { gap: 8 },
    reactBar: {
      flexDirection: 'row',
      gap: 2,
      paddingHorizontal: 6,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: colors.surface,
    },
    heldBubble: { maxWidth: '85%', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.surface },
    personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    sectionLabel: { fontSize: 12.5, fontFamily: font.heading, color: withAlpha(colors.text, 0.6), marginTop: 4 },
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
