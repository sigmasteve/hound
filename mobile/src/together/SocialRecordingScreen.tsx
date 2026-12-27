import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EyeSlashIcon, LockSimpleIcon, PawPrintIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { RouteMap } from '../record/RouteMap';
import { recordingDay, useRouteHound } from '../record/RecordingCard';
import { fmtDist } from '../units/distance';
import { ACT_ORANGE, NOUN, PersonAvatar, cheerLine, recordingStats } from './FeedCards';
import { CommentComposer, CommentList } from './CommentsSheet';
import {
  addComment,
  cheer,
  getComments,
  getSocialRecording,
  getSocialState,
  noteSocial,
  type FeedRecording,
  type SocialComment,
  type SocialState,
} from './socialApi';

// One walk, run, hike or ride recorded in Hound, opened from the Friends
// feed (0433; Fr2 on the design canvas): the route (a friend's with its
// start and finish trimmed near home), the numbers, who cheered and the
// comments, the box to add one pinned at the bottom.

export function SocialRecordingScreen({ sessionId, focusComment, onBack }: { sessionId: string; focusComment?: boolean; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [r, setR] = useState<FeedRecording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<SocialComment[] | null>(null);
  const [state, setState] = useState<SocialState | null>(null);
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const hound = useRouteHound(48, !!r?.mine);

  const load = useCallback(async () => {
    setError(null);
    try {
      const rec = await getSocialRecording(sessionId);
      setR(rec);
      getComments(rec.item)
        .then(setComments)
        .catch(() => setComments([]));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that recording.");
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    noteSocial('recording');
    getSocialState()
      .then(setState)
      .catch(() => {});
  }, [load]);

  // Opened from 💬: the box, ready to type, once the page is there.
  useEffect(() => {
    if (!focusComment || !r) return;
    const t = setTimeout(() => {
      inputRef.current?.focus();
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 350);
    return () => clearTimeout(t);
  }, [focusComment, r]);

  const toggleCheer = () => {
    if (!r || r.mine) return;
    const was = r;
    const on = !r.cheered;
    setR({ ...r, cheered: on, cheers: Math.max(0, r.cheers + (on ? 1 : -1)) });
    cheer(r.item, on)
      .then((c) => setR((cur) => (cur ? { ...cur, ...c } : cur)))
      .catch(() => setR(was));
  };

  const commentsOn = state?.commentsOn !== false;

  if (error || !r) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <BackRow label="Back" onBack={onBack} />
        </View>
        {error ? (
          <View style={styles.center}>
            <EyeSlashIcon size={36} color={withAlpha(colors.text, 0.4)} />
            <Text style={styles.emptyTitle}>{error}</Text>
            <Text style={styles.note}>It may have been deleted, or its owner stopped sharing their walks and runs.</Text>
            <Button label="Back to Friends" small onPress={onBack} />
          </View>
        ) : (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        )}
      </SafeAreaView>
    );
  }

  const who = r.mine ? 'You' : r.user.name;
  const when = `${recordingDay(r.at)} ${new Date(r.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const stats = recordingStats(r, true);
  const line = cheerLine(r);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <BackRow label="Back" onBack={onBack} />
        </View>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.head}>
            <PersonAvatar p={r.user} size={42} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {who} · {fmtDist(r.distanceMi)} {NOUN[r.activity]}
              </Text>
              <View style={styles.subRow}>
                <Text style={styles.sub}>{when} · </Text>
                <PawPrintIcon size={11} color={withAlpha(colors.text, 0.55)} weight="fill" />
                <Text style={styles.sub}> Recorded in Hound{r.healthSaved ? ' · Saved to Health' : ''}</Text>
              </View>
            </View>
          </View>

          {r.points.length > 1 ? (
            <View style={styles.mapWrap}>
              <RouteMap points={r.points.map(([lat, lng]) => ({ lat, lng }))} height={240} finish={r.mine ? hound : undefined} finishSize={48} />
            </View>
          ) : null}
          {!r.mine && r.trimmed && (
            <View style={styles.privacy}>
              <EyeSlashIcon size={14} color={withAlpha(colors.text, 0.55)} />
              <Text style={styles.note}>Start and finish hidden near home</Text>
            </View>
          )}

          <View style={styles.stats}>
            {stats.map((x) => (
              <View key={x.l} style={styles.stat}>
                <Text style={styles.statV}>{x.v}</Text>
                <Text style={styles.statL}>{x.l}</Text>
              </View>
            ))}
          </View>

          {r.mine && state && (
            <View style={styles.privacy}>
              <LockSimpleIcon size={14} color={withAlpha(colors.text, 0.55)} />
              <Text style={[styles.note, { flex: 1 }]}>
                {state.shareRecordings
                  ? 'Only your friends see this.'
                  : "Your friends can't see this one: sharing is off. Settings → Share my walks and runs"}
              </Text>
            </View>
          )}

          <View style={styles.cheerRow}>
            <Text style={[styles.sub, { flex: 1 }]} numberOfLines={2}>
              {line ?? (r.mine ? 'No cheers yet' : 'Be the first to cheer')}
            </Text>
            {!r.mine && (
              <Pressable
                onPress={toggleCheer}
                accessibilityRole="button"
                accessibilityState={{ selected: r.cheered }}
                accessibilityLabel={r.cheered ? 'You cheered. Tap to take it back' : 'Cheer'}
                style={({ pressed }) => [styles.cheerBtn, r.cheered ? styles.cheerOn : styles.cheerOff, pressed && { opacity: 0.8 }]}
              >
                <Text style={[styles.cheerText, !r.cheered && { color: '#fff' }]}>👏 {r.cheered ? 'Cheered' : 'Cheer'}</Text>
              </Pressable>
            )}
          </View>

          <View style={{ gap: 10 }}>
            <Text style={styles.section}>Comments{comments && comments.length > 0 ? ` · ${comments.length}` : ''}</Text>
            {comments === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : comments.length === 0 ? (
              <Text style={styles.note}>{commentsOn ? (r.mine ? 'No comments yet.' : 'No comments yet. Say something nice.') : 'No comments.'}</Text>
            ) : (
              <CommentList
                comments={comments}
                onDeleted={(id) => {
                  setComments((cs) => (cs ? cs.filter((c) => c.id !== id) : cs));
                  setR((cur) => (cur ? { ...cur, comments: Math.max(0, cur.comments - 1) } : cur));
                }}
              />
            )}
          </View>
        </ScrollView>
        <View style={styles.composerBar}>
          {commentsOn ? (
            <CommentComposer
              ref={inputRef}
              onSend={async (b) => {
                const cs = await addComment(r.item, b);
                setComments(cs);
                setR((cur) => (cur ? { ...cur, comments: cs.length } : cur));
                setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
              }}
            />
          ) : (
            <Text style={styles.note}>Comments are off on Hound right now.</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingTop: 4 },
    body: { padding: 16, gap: 14, paddingBottom: 24 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    subRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    sub: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    mapWrap: { borderRadius: 16, overflow: 'hidden' },
    privacy: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6 },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, flexBasis: '28%', alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    statL: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    cheerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
    cheerBtn: { minHeight: 40, paddingHorizontal: 18, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    cheerOff: { backgroundColor: ACT_ORANGE },
    cheerOn: { borderWidth: 1.5, borderColor: ACT_ORANGE, backgroundColor: withAlpha(ACT_ORANGE, 0.15) },
    cheerText: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    section: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    composerBar: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, backgroundColor: colors.bg },
    center: { alignItems: 'center', gap: 10, padding: 32 },
    emptyTitle: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
  });
}
