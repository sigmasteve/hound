import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { HeartIcon, LightbulbIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import {
  getIdeasBoard,
  noteIdea,
  similarIdeas,
  STATUS_LABEL,
  STATUS_ORDER,
  submitIdea,
  TOPICS,
  topicLabel,
  voteIdea,
  type BoardTab,
  type Idea,
  type IdeasBoard,
  type IdeaTopic,
} from './ideasApi';

// Ideas for Hound (0438; Id1-Id3 on the design canvas). The board: most
// wanted first, one heart per idea, a label on each. Suggest is one box and a
// chip, with look-alikes under it so people heart one instead of adding a
// copy. Tap an idea for its label as a track, Steve's reply and who wants it.

export function useStatusColor() {
  const { colors, mode } = useTheme();
  return (s: string) =>
    s === 'shipped' ? sectionColor('day', mode)
    : s === 'building' ? ACT_ORANGE
    : s === 'planned' ? sectionColor('games', mode)
    : s === 'thinking' ? (mode === 'light' ? '#2f74c0' : '#5aa9ff')
    : withAlpha(colors.text, 0.6);
}

export function IdeasScreen({
  suggest,
  topic,
  game,
  ideaId,
  onBack,
}: {
  suggest?: boolean;
  topic?: IdeaTopic;
  game?: string;
  ideaId?: string;
  onBack: () => void;
}) {
  const { colors, mode, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const gold = sectionColor('hound', mode);
  const statusColor = useStatusColor();
  const [tab, setTab] = useState<BoardTab>('top');
  const [board, setBoard] = useState<IdeasBoard | null | undefined>(undefined);
  const [suggesting, setSuggesting] = useState(!!suggest);
  const [open, setOpen] = useState<Idea | null>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await getIdeasBoard(tab));
    } catch {
      setBoard((b) => (b === undefined ? null : b));
    }
  }, [tab]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => noteIdea('board'), []);
  // Opened from a push about one idea: show it once the board is in.
  const shownPushed = useRef(false);
  useEffect(() => {
    if (!ideaId || shownPushed.current || !board) return;
    const hit = [...board.ideas, ...board.mine].find((i) => i.id === ideaId);
    if (hit) {
      shownPushed.current = true;
      setOpen(hit);
    } else if (tab !== 'shipped') {
      setTab('shipped');
    }
  }, [ideaId, board, tab]);

  const heart = async (i: Idea) => {
    const on = !i.voted;
    const patch = (x: Idea) => (x.id === i.id ? { ...x, voted: on, hearts: x.hearts + (on ? 1 : -1) } : x);
    setBoard((b) => (b ? { ...b, ideas: b.ideas.map(patch), mine: b.mine.map(patch) } : b));
    setOpen((o) => (o ? patch(o) : o));
    try {
      await voteIdea(i.id, on);
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
      load();
    }
  };

  const row = (i: Idea, first: boolean) => (
    <Pressable
      key={i.id}
      onPress={() => {
        setOpen(i);
        noteIdea('detail');
      }}
      style={[styles.row, !first && styles.rowLine]}
      accessibilityRole="button"
      accessibilityLabel={`${i.title}. ${STATUS_LABEL[i.status]}. ${i.hearts} hearts`}
    >
      <HeartButton idea={i} onPress={() => heart(i)} disabled={i.status === 'waiting' || i.status === 'bug'} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.title} numberOfLines={2}>
          {i.title}
        </Text>
        <View style={styles.metaRow}>
          <Pill label={STATUS_LABEL[i.status] ?? i.status} color={statusColor(i.status)} />
          <Text style={styles.meta} numberOfLines={1}>
            {topicLabel(i.topic)}
            {i.reply ? ' · Steve replied' : ''}
          </Text>
        </View>
      </View>
    </Pressable>
  );

  const off = board && !board.enabled;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Back" onBack={onBack} />
        <Text style={[text.h2, { fontSize: 26 }]}>Ideas for Hound</Text>
        <Text style={styles.sub}>Tell us what to build. Heart what you want most.</Text>
        <View style={styles.seg}>
          {(['top', 'new', 'shipped'] as BoardTab[]).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.segItem, tab === t && { backgroundColor: withAlpha(gold, 0.2) }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
            >
              <Text style={[styles.segText, tab === t && { color: gold }]}>{t === 'top' ? 'Most wanted' : t === 'new' ? 'Newest' : 'Shipped'}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {board === undefined ? (
        <ActivityIndicator color={gold} style={{ marginTop: 40 }} />
      ) : board === null ? (
        <Text style={[styles.sub, { padding: 16 }]}>Couldn’t load the ideas. Check your connection and try again.</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 110, gap: 12 }}>
          {off && <Text style={styles.sub}>Ideas are closed for now. Thanks for wanting to help.</Text>}
          <View style={styles.card}>
            {board.ideas.length === 0 ? (
              <Text style={[styles.sub, { paddingVertical: 12 }]}>
                {tab === 'shipped' ? 'Nothing shipped from the board yet.' : 'No ideas here yet. Be the first.'}
              </Text>
            ) : (
              board.ideas.map((i, n) => row(i, n === 0))
            )}
          </View>
          {board.mine.length > 0 && (
            <View style={[styles.card, { borderColor: withAlpha(gold, 0.5), backgroundColor: withAlpha(gold, 0.07) }]}>
              <View style={styles.cardHead}>
                <Pill label="Yours" color={gold} />
                <Text style={styles.meta}>Only you see these until Steve approves them</Text>
              </View>
              {board.mine.map((i, n) => row(i, n === 0))}
            </View>
          )}
        </ScrollView>
      )}
      {!off && (
        <View style={styles.pinned}>
          <Pressable
            onPress={() => {
              setSuggesting(true);
              noteIdea('suggest_open');
            }}
            style={({ pressed }) => [styles.suggestBtn, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
          >
            <LightbulbIcon size={18} color="#1d1405" weight="fill" />
            <Text style={styles.suggestText}>Suggest an idea</Text>
          </Pressable>
        </View>
      )}
      <SuggestSheet
        visible={suggesting}
        topic={topic}
        game={game}
        onClose={() => setSuggesting(false)}
        onHeart={(i) => {
          setSuggesting(false);
          if (!i.voted) heart(i);
          setOpen({ ...i, voted: true, hearts: i.voted ? i.hearts : i.hearts + 1 });
        }}
        onSent={(bug) => {
          setSuggesting(false);
          Alert.alert(
            bug ? 'Sent to Steve' : 'Thanks!',
            bug ? 'Steve will look at it. Thanks for telling us.' : 'Your idea shows here as “Waiting for Steve” until it’s approved, then anyone can heart it.',
          );
          load();
        }}
      />
      {open && <IdeaSheet idea={open} onClose={() => setOpen(null)} onHeart={() => heart(open)} />}
    </SafeAreaView>
  );
}

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: withAlpha(color, 0.16) }}>
      <Text style={{ fontSize: 11.5, fontFamily: font.headingSemibold, color }}>{label}</Text>
    </View>
  );
}

function HeartButton({ idea, onPress, disabled }: { idea: Idea; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const on = idea.voted;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={{
        width: 48,
        height: 48,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: on ? withAlpha(ACT_ORANGE, 0.7) : colors.divider,
        backgroundColor: on ? withAlpha(ACT_ORANGE, 0.14) : 'transparent',
        opacity: disabled ? 0.6 : 1,
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={on ? 'Take your heart back' : 'Heart this idea'}
    >
      <HeartIcon size={16} color={on ? ACT_ORANGE : withAlpha(colors.text, 0.6)} weight={on ? 'fill' : 'regular'} />
      <Text style={{ fontSize: 12.5, fontFamily: font.headingSemibold, color: on ? ACT_ORANGE : colors.text }}>{idea.hearts}</Text>
    </Pressable>
  );
}

function SuggestSheet({
  visible,
  topic: startTopic,
  game,
  onClose,
  onHeart,
  onSent,
}: {
  visible: boolean;
  topic?: IdeaTopic;
  game?: string;
  onClose: () => void;
  onHeart: (i: Idea) => void;
  onSent: (bug: boolean) => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const gold = sectionColor('hound', mode);
  const statusColor = useStatusColor();
  const [body, setBody] = useState('');
  const [topic, setTopic] = useState<IdeaTopic | null>(startTopic ?? null);
  const [like, setLike] = useState<Idea[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTopic(startTopic ?? null);
      setErr(null);
    }
  }, [visible, startTopic]);
  useEffect(() => {
    const t = setTimeout(() => {
      similarIdeas(body).then(setLike).catch(() => {});
    }, 450);
    return () => clearTimeout(t);
  }, [body]);

  const send = async () => {
    if (!topic) return setErr('Pick what it’s about.');
    setBusy(true);
    setErr(null);
    try {
      const r = await submitIdea(body, topic, game);
      setBody('');
      setLike([]);
      onSent(r.bug);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t send it.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>What should Hound do?</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={20} color={withAlpha(colors.text, 0.6)} />
            </Pressable>
          </View>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={game ? `An idea for ${game}…` : 'Your idea, in a sentence or two'}
            placeholderTextColor={withAlpha(colors.text, 0.4)}
            multiline
            maxLength={280}
            style={[styles.input, { borderColor: withAlpha(gold, 0.6) }]}
          />
          <Text style={styles.label}>IT’S ABOUT</Text>
          <View style={styles.chips}>
            {TOPICS.map((t) => {
              const on = topic === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTopic(t.id)}
                  style={[styles.chip, on && { borderColor: gold, backgroundColor: withAlpha(gold, 0.18) }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.chipText, on && { color: gold }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {topic !== 'broken' && like.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={styles.label}>ALREADY SUGGESTED</Text>
              {like.map((i) => (
                <Pressable key={i.id} onPress={() => onHeart(i)} style={styles.likeRow} accessibilityRole="button" accessibilityLabel={`Heart ${i.title} instead`}>
                  <HeartIcon size={16} color={i.voted ? ACT_ORANGE : withAlpha(colors.text, 0.6)} weight={i.voted ? 'fill' : 'regular'} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title} numberOfLines={1}>
                      {i.title}
                    </Text>
                    <Text style={[styles.meta, { color: statusColor(i.status) }]}>
                      {STATUS_LABEL[i.status]} · {i.hearts} hearts
                    </Text>
                  </View>
                </Pressable>
              ))}
              <Text style={styles.meta}>Same idea? Heart it instead, and it moves up.</Text>
            </View>
          )}
          {topic === 'broken' && <Text style={styles.meta}>This goes to Steve as a problem to fix, not onto the board.</Text>}
          {err && <Text style={{ color: colors.amber, fontSize: 13 }}>{err}</Text>}
          <Pressable
            onPress={send}
            disabled={busy || body.trim().length < 3}
            style={[styles.suggestBtn, (busy || body.trim().length < 3) && { opacity: 0.5 }]}
            accessibilityRole="button"
          >
            {busy ? <ActivityIndicator color="#1d1405" /> : <Text style={styles.suggestText}>Send idea</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function IdeaSheet({ idea, onClose, onHeart }: { idea: Idea; onClose: () => void; onHeart: () => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const gold = sectionColor('hound', mode);
  const statusColor = useStatusColor();
  const at = STATUS_ORDER.indexOf(idea.status);
  const others = Math.max(0, idea.hearts - idea.friends.length - (idea.voted ? 1 : 0));
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <ScrollView style={styles.sheet} contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.sheetTitle}>{idea.title}</Text>
              <Text style={styles.meta}>
                {[idea.by ? `Suggested by ${idea.by}` : null, topicLabel(idea.topic), idea.game].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <HeartButton idea={idea} onPress={onHeart} disabled={idea.status === 'waiting' || idea.status === 'bug'} />
          </View>
          {idea.body !== idea.title && <Text style={styles.bodyText}>{idea.body}</Text>}
          {at >= 0 ? (
            <View style={{ gap: 6 }}>
              <View style={styles.track}>
                {STATUS_ORDER.map((s, n) => (
                  <React.Fragment key={s}>
                    <View
                      style={[
                        styles.dot,
                        n <= at ? { backgroundColor: statusColor(s), borderColor: statusColor(s) } : null,
                        n === at && { transform: [{ scale: 1.3 }] },
                      ]}
                    />
                    {n < STATUS_ORDER.length - 1 && <View style={[styles.trackLine, n < at && { backgroundColor: statusColor(STATUS_ORDER[n + 1]) }]} />}
                  </React.Fragment>
                ))}
              </View>
              <View style={styles.trackLabels}>
                {STATUS_ORDER.map((s, n) => (
                  <Text key={s} style={[styles.trackLabel, n === at && { color: statusColor(s), fontFamily: font.headingSemibold }]}>
                    {s === 'thinking' ? 'Thinking' : STATUS_LABEL[s]}
                  </Text>
                ))}
              </View>
            </View>
          ) : (
            <Pill label={STATUS_LABEL[idea.status] ?? idea.status} color={statusColor(idea.status)} />
          )}
          {idea.reply && (
            <View style={[styles.card, { borderColor: withAlpha(gold, 0.5), backgroundColor: withAlpha(gold, 0.08), gap: 4 }]}>
              <Pill label="Steve from Hound" color={gold} />
              <Text style={styles.bodyText}>{idea.reply}</Text>
            </View>
          )}
          {idea.status !== 'waiting' && idea.status !== 'bug' && (
            <Text style={styles.meta}>
              {idea.friends.length
                ? `${idea.friends.join(', ')}${others > 0 ? ` + ${others}` : ''} want this.`
                : `${idea.hearts} ${idea.hearts === 1 ? 'person wants' : 'people want'} this.`}
              {idea.voted && idea.status !== 'shipped' ? ' You’ll get a push when it ships.' : ''}
            </Text>
          )}
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button">
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, gap: 6, paddingBottom: 8 },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    seg: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 12, padding: 3, gap: 3, marginTop: 6 },
    segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
    segText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    card: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    title: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    meta: { fontSize: 12, color: withAlpha(colors.text, 0.6), flexShrink: 1 },
    pinned: { position: 'absolute', left: 16, right: 16, bottom: 24 },
    suggestBtn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: 14, backgroundColor: ACT_ORANGE },
    suggestText: { fontSize: 15, fontFamily: font.headingSemibold, color: '#1d1405' },
    modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
    sheet: { maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28, gap: 12 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheetTitle: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    input: { minHeight: 96, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15, color: colors.text, textAlignVertical: 'top', backgroundColor: colors.bg },
    label: { fontSize: 11.5, letterSpacing: 0.6, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    likeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    bodyText: { fontSize: 14, lineHeight: 20, color: colors.text },
    track: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
    dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.divider },
    trackLine: { flex: 1, height: 2, backgroundColor: colors.divider },
    trackLabels: { flexDirection: 'row', justifyContent: 'space-between' },
    trackLabel: { fontSize: 10.5, color: withAlpha(colors.text, 0.55) },
    closeBtn: { alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    closeText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
  });
}
