import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import { TextField } from './TextField';
import { PushPreview } from './BroadcastAdminCard';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { GLOBAL_TEMPLATES, type GlobalChallenge } from '../challenges/globalChallenges';
import { MESSAGE_MAX, nextAtLabel, pct, previewBroadcast, sendBroadcast, sendBroadcastTest, TITLE_MAX, type BroadcastPreview, type BroadcastRow } from '../admin/broadcastApi';

// Admin → Publish → a Global challenge → Announce (Steve, Nov 2026: "how
// would folks know to join it"): Send a push (0228), filled in for this
// Global and sent only to people not in it yet. Tapping it opens the
// challenge with Join. It's one of the day's pushes like any other, so it
// shows in Send a push's history with who opened it and who joined.

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

// The push as it starts: "New: Punt, Pass & Kick" and the template's first
// sentence, then "Tap to join."
export function announceDraft(c: Pick<GlobalChallenge, 'name' | 'kind' | 'startsAt'>, now: number = Date.now()): { title: string; message: string } {
  const started = now >= new Date(c.startsAt).getTime();
  const title = clip(started ? `New: ${c.name}` : `Coming up: ${c.name}`, TITLE_MAX);
  const blurb = GLOBAL_TEMPLATES.find((t) => t.name === c.name)?.blurb ?? GLOBAL_TEMPLATES.find((t) => t.kind === c.kind)?.blurb ?? '';
  const first = blurb.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? blurb.trim();
  const tail = started ? 'Tap to join.' : 'Tap to join now.';
  const lead = first ? `${first} ` : 'A new Global challenge for everyone. ';
  return { title, message: clip(`${lead}${tail}`, MESSAGE_MAX) };
}

// One line for the Global's row: the last announce and how it did.
export function announceLine(b: BroadcastRow): string {
  const day = new Date(b.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  if (b.status === 'failed') return `Announce on ${day} failed`;
  if (b.status === 'sending') return 'Announce sending…';
  return `Announced ${day} · ${b.recipients.toLocaleString()} sent · ${pct(b.opened, b.recipients)} opened${b.joined != null ? ` · ${b.joined.toLocaleString()} joined` : ''}`;
}

export function AnnounceGlobalPanel({ challenge, onSent }: { challenge: GlobalChallenge; onSent: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const draft = useMemo(() => announceDraft(challenge), [challenge]);
  const [title, setTitle] = useState(draft.title);
  const [message, setMessage] = useState(draft.message);
  const [preview, setPreview] = useState<BroadcastPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    previewBroadcast(challenge.id, 'not_in')
      .then((p) => live && setPreview(p))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not see who it would reach.'));
    return () => {
      live = false;
    };
  }, [challenge.id]);

  const t = title.trim();
  const m = message.trim();
  const ready = !!preview && preview.reach > 0 && !preview.nextAt && t.length > 0 && m.length > 0;

  const send = () =>
    Alert.alert(`Announce ${challenge.name}?`, `One push to ${preview?.reach.toLocaleString() ?? 0} people not in it yet. It's the day's push: the next can go in 24 hours.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send',
        onPress: () => {
          setBusy(true);
          sendBroadcast(t, m, challenge.id, 'not_in')
            .then(onSent)
            .catch((e) => Alert.alert('Announce', e instanceof Error ? e.message : 'Try again.'))
            .finally(() => setBusy(false));
        },
      },
    ]);

  const tryOnMe = () =>
    sendBroadcastTest(t, m, challenge.id)
      .then(() => Alert.alert('Sent to your phone', 'Only you got it. It doesn’t use the day’s push.'))
      .catch((e) => Alert.alert('Announce', e instanceof Error ? e.message : 'Try again.'));

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Announce it</Text>
      <Text style={styles.note}>A push to everyone not in it yet. Tapping it opens the challenge with Join.</Text>
      <TextField label={`Title · ${title.length} / ${TITLE_MAX}`} value={title} onChangeText={setTitle} maxLength={TITLE_MAX} />
      <TextField label={`Message · ${message.length} / ${MESSAGE_MAX}`} value={message} onChangeText={setMessage} maxLength={MESSAGE_MAX} multiline />
      <PushPreview title={t} message={m} colors={colors} />
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !preview ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <Text style={styles.note}>
          Reaches {preview.reach.toLocaleString()} · {preview.alreadyIn.toLocaleString()} already in · {preview.turnedOff.toLocaleString()} turned invites off
          {preview.nextAt ? `\nToday's push has gone: the next can go after ${nextAtLabel(preview.nextAt)}.` : ''}
        </Text>
      )}
      <View style={styles.row}>
        <Button label="Send only to me" variant="secondary" small disabled={!t || !m} onPress={tryOnMe} />
        <Button
          label={busy ? 'Sending…' : preview?.nextAt ? `After ${nextAtLabel(preview.nextAt)}` : preview ? `Send to ${preview.reach.toLocaleString()}` : 'Send'}
          variant="primary"
          small
          disabled={busy || !ready}
          onPress={send}
        />
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    box: {
      gap: 10,
      padding: 12,
      borderRadius: 14,
      backgroundColor: withAlpha(colors.text, 0.05),
    },
    title: {
      fontSize: 15,
      fontFamily: font.headingSemibold,
      color: colors.text,
    },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  });
}
