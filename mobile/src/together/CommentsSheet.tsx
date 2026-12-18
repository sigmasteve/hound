import React, { forwardRef, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PaperPlaneRightIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ACT_ORANGE, PersonAvatar } from './FeedCards';
import { addComment, agoText, deleteComment, getComments, report, type SocialComment } from './socialApi';

// Comments on anything in the Friends feed (0433): a sheet over the feed
// for a win or a record, and the same list and composer under a recording
// (SocialRecordingScreen). Hold a comment to delete it (yours, or on your
// own item) or report it (someone else's).

export function commentActions(c: SocialComment, onDeleted: (id: string) => void) {
  const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
  if (c.canDelete) {
    buttons.push({
      text: 'Delete',
      style: 'destructive',
      onPress: () => {
        deleteComment(c.id)
          .then(() => onDeleted(c.id))
          .catch((e) => Alert.alert("Couldn't delete it", e instanceof Error ? e.message : 'Try again.'));
      },
    });
  }
  if (!c.mine) {
    buttons.push({
      text: 'Report',
      onPress: () => {
        report('comment', c.id)
          .then(() => Alert.alert('Thanks for telling us', 'Hound will look at it.'))
          .catch((e) => Alert.alert("Couldn't report it", e instanceof Error ? e.message : 'Try again.'));
      },
    });
  }
  if (buttons.length === 0) return;
  buttons.push({ text: 'Cancel', style: 'cancel' });
  Alert.alert(c.mine ? 'Your comment' : `${c.user.name}'s comment`, c.body, buttons);
}

export function CommentList({ comments, onDeleted }: { comments: SocialComment[]; onDeleted: (id: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: 12 }}>
      {comments.map((c) => (
        <Pressable
          key={c.id}
          onLongPress={() => commentActions(c, onDeleted)}
          delayLongPress={350}
          accessibilityHint={c.canDelete || !c.mine ? 'Hold for Delete or Report' : undefined}
          style={({ pressed }) => [styles.comment, pressed && { opacity: 0.75 }]}
        >
          <PersonAvatar p={c.user} size={30} />
          <View style={{ flex: 1, gap: 1 }}>
            <View style={styles.commentHead}>
              <Text style={styles.commentName} numberOfLines={1}>
                {c.mine ? 'You' : c.user.name}
              </Text>
              <Text style={styles.commentAt}>{agoText(c.at)}</Text>
            </View>
            <Text style={styles.commentBody}>{c.body}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// The box at the bottom: type, then Send.
export const CommentComposer = forwardRef<TextInput, { onSend: (body: string) => Promise<void>; autoFocus?: boolean }>(function CommentComposer({ onSend, autoFocus }, ref) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const t = body.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await onSend(t);
      setBody('');
    } catch (e) {
      Alert.alert("Couldn't send it", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSending(false);
    }
  };
  return (
    <View style={styles.composer}>
      <TextInput
        ref={ref}
        value={body}
        onChangeText={setBody}
        placeholder="Say something…"
        placeholderTextColor={withAlpha(colors.text, 0.4)}
        style={styles.input}
        multiline
        maxLength={500}
        autoFocus={autoFocus}
        accessibilityLabel="Write a comment"
      />
      <Pressable
        onPress={send}
        disabled={!body.trim() || sending}
        accessibilityRole="button"
        accessibilityLabel="Send"
        style={({ pressed }) => [styles.send, (!body.trim() || sending) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
      >
        {sending ? <ActivityIndicator color="#fff" size="small" /> : <PaperPlaneRightIcon size={18} color="#fff" weight="fill" />}
      </Pressable>
    </View>
  );
});

export function CommentsSheet({
  item,
  title,
  commentsOn = true,
  onClose,
  onCount,
}: {
  // The feed item's id; null hides the sheet.
  item: string | null;
  title?: string;
  commentsOn?: boolean;
  onClose: () => void;
  onCount?: (item: string, n: number) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [list, setList] = useState<SocialComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setList(null);
    setError(null);
    if (!item) return;
    let live = true;
    getComments(item)
      .then((cs) => live && setList(cs))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load the comments."));
    return () => {
      live = false;
    };
  }, [item]);

  const update = (cs: SocialComment[]) => {
    setList(cs);
    if (item) onCount?.(item, cs.length);
  };

  return (
    <Modal transparent animationType="slide" visible={!!item} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close comments" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>Comments{list && list.length > 0 ? ` · ${list.length}` : ''}</Text>
              {!!title && (
                <Text style={styles.commentAt} numberOfLines={2}>
                  {title}
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={20} color={withAlpha(colors.text, 0.7)} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ paddingVertical: 4 }} keyboardShouldPersistTaps="handled">
            {error ? (
              <Text style={styles.note}>{error}</Text>
            ) : list === null ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: 20 }} />
            ) : list.length === 0 ? (
              <Text style={styles.note}>{commentsOn ? 'No comments yet. Say something nice.' : 'No comments.'}</Text>
            ) : (
              <CommentList comments={list} onDeleted={(id) => update(list.filter((c) => c.id !== id))} />
            )}
          </ScrollView>
          {commentsOn ? (
            item && !error && <CommentComposer onSend={async (b) => update(await addComment(item, b))} />
          ) : (
            <Text style={styles.note}>Comments are off on Hound right now.</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 28, gap: 10 },
    sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    sheetTitle: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.6), paddingVertical: 8 },
    comment: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
    commentHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    commentName: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text, flexShrink: 1 },
    commentAt: { fontSize: 12, color: withAlpha(colors.text, 0.5) },
    commentBody: { fontSize: 14, lineHeight: 19, color: withAlpha(colors.text, 0.9) },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    input: {
      flex: 1,
      minHeight: 40,
      maxHeight: 110,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      fontSize: 14.5,
      fontFamily: font.body,
      color: colors.text,
      backgroundColor: withAlpha(colors.text, 0.06),
    },
    send: { width: 40, height: 40, borderRadius: 20, backgroundColor: ACT_ORANGE, alignItems: 'center', justifyContent: 'center' },
  });
}
