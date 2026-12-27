import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  adminAskQuestion,
  adminEndQuestion,
  adminSetIdea,
  adminSetIdeaConfig,
  getIdeasOverview,
  STATUS_LABEL,
  topicLabel,
  type AdminIdeaRow,
  type IdeasOverview,
} from './ideasApi';

// Ideas for Hound on Admin (0438; Id6 on the design canvas).
// Publish → Ideas (`part="publish"`): what's waiting for you (approve, merge
// into an idea on the board, reply, keep it off the board; broken-thing
// reports are marked), each idea on the board with its label and your reply
// (Shipped pays the Bones and tells everyone who hearted it), the monthly
// question, the switches. Overview → Status → Ideas for Hound
// (`part="overview"`): suggestions, hearts and answers, and what's most
// wanted split by who's asking (active this week, new this month).

const LABELS = ['new', 'thinking', 'planned', 'building', 'shipped', 'hidden'] as const;

export function IdeasAdminCard({ part, onLoaded }: { part: 'publish' | 'overview'; onLoaded?: (o: IdeasOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<IdeasOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The parent hands a new callback each render: keep the latest without reloading.
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const [replying, setReplying] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [merging, setMerging] = useState<string | null>(null);
  const [qText, setQText] = useState('What should Hound build next?');
  const [qOpts, setQOpts] = useState(['', '', '', '']);

  const load = useCallback(async () => {
    try {
      const x = await getIdeasOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) Alert.alert(done);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_ideas_overview') ? 'Run 0438 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const btn = (label: string, onPress: () => void, solid?: boolean) => (
    <Pressable onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid]} accessibilityRole="button">
      <Text style={[styles.btnText, solid && { color: '#0d2416' }]}>{label}</Text>
    </Pressable>
  );
  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const sw = (label: string, value: boolean, key: string) => (
    <View style={styles.swRow}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={(v) => run(() => adminSetIdeaConfig({ [key]: v }))}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  const replyBox = (id: string, current: string | null) =>
    replying === id ? (
      <View style={{ gap: 6 }}>
        <TextInput
          value={reply}
          onChangeText={setReply}
          placeholder="One line back to them (everyone sees it)"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          multiline
          maxLength={400}
          style={styles.input}
        />
        <View style={styles.btns}>
          {btn('Save reply', () => run(() => adminSetIdea(id, { reply }).then(() => setReplying(null))), true)}
          {btn('Cancel', () => setReplying(null))}
        </View>
      </View>
    ) : (
      btn(current ? 'Edit reply' : 'Reply', () => {
        setReply(current ?? '');
        setReplying(id);
      })
    );

  if (part === 'overview') {
    const top = o.board.slice(0, 8);
    const tap = (k: string) => o.taps[k]?.people ?? 0;
    return (
      <View style={{ gap: 12 }}>
        <View style={styles.stats}>
          {stat(o.week.ideas, 'ideas this week')}
          {stat(o.week.hearts, 'hearts this week')}
          {stat(o.week.answers, 'answers this week')}
        </View>
        <View style={styles.stats}>
          {stat(o.totals.on_board, 'on the board')}
          {stat(o.totals.shipped, 'shipped')}
          {stat(o.totals.voters, 'people hearted')}
        </View>
        <Text style={styles.sub}>
          Last 30 days: {tap('board')} opened the board, {tap('submit')} suggested, {tap('question_seen')} saw the question,{' '}
          {tap('howto_bulb')} came from a game’s How to play. {o.totals.bugs} broken-thing reports. {o.bonesPaid.toLocaleString()} Bones paid for shipped ideas.
        </Text>
        <Text style={styles.h}>Most wanted, by who’s asking</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.cell, { flex: 1 }]}> </Text>
          <Text style={styles.num}>All</Text>
          <Text style={styles.num}>Active</Text>
          <Text style={styles.num}>New</Text>
        </View>
        {top.map((b) => (
          <View key={b.id} style={styles.tableRow}>
            <Text style={[styles.cell, { flex: 1 }]} numberOfLines={1}>
              {b.title}
            </Text>
            <Text style={styles.num}>{b.hearts}</Text>
            <Text style={[styles.num, { fontFamily: font.headingSemibold }]}>{b.active}</Text>
            <Text style={styles.num}>{b.fresh}</Text>
          </View>
        ))}
        <Text style={styles.sub}>Active: opened Hound this week. New: joined in the last 30 days. Approve and label ideas on Publish → Ideas.</Text>
        {o.questions[0] && <QuestionResults q={o.questions[0]} styles={styles} />}
      </View>
    );
  }

  const boardRow = (b: AdminIdeaRow) => (
    <View key={b.id} style={styles.item}>
      <Text style={styles.label}>{b.title}</Text>
      <Text style={styles.sub}>
        {topicLabel(b.topic)} · ♥ {b.hearts} ({b.active} active) · {STATUS_LABEL[b.status] ?? b.status}
      </Text>
      {b.reply ? <Text style={styles.reply}>You: {b.reply}</Text> : null}
      <View style={styles.btns}>
        {LABELS.map((s) => (
          <Pressable
            key={s}
            disabled={busy || b.status === s}
            onPress={() =>
              s === 'shipped'
                ? Alert.alert('Mark it Shipped?', `Pays ${o.config.ship_bones} Bones to whoever suggested it and tells everyone who hearted it (${b.hearts}).`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Shipped', onPress: () => run(() => adminSetIdea(b.id, { status: 'shipped' }).then((r) => Alert.alert('Shipped', `${r.pushed} people told.`))) },
                  ])
                : run(() => adminSetIdea(b.id, { status: s }))
            }
            style={[styles.chip, b.status === s && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: b.status === s }}
          >
            <Text style={[styles.chipText, b.status === s && { color: colors.accentActive }]}>{s === 'thinking' ? 'Thinking' : STATUS_LABEL[s]}</Text>
          </Pressable>
        ))}
      </View>
      {replyBox(b.id, b.reply)}
    </View>
  );

  const live = o.questions.find((q) => q.live);

  return (
    <View style={{ gap: 14 }}>
      {sw('Ideas for Hound is open', o.config.enabled, 'enabled')}
      {sw('Tell everyone who hearted an idea when it ships', o.config.ship_push, 'ship_push')}
      <View style={styles.swRow}>
        <Text style={[styles.label, { flex: 1 }]}>Bones for a shipped idea</Text>
        <Pressable disabled={busy || o.config.ship_bones < 50} onPress={() => run(() => adminSetIdeaConfig({ ship_bones: o.config.ship_bones - 50 }))} style={styles.stepBtn}>
          <Text style={styles.stepTxt}>−</Text>
        </Pressable>
        <Text style={styles.stepVal}>{o.config.ship_bones}</Text>
        <Pressable disabled={busy} onPress={() => run(() => adminSetIdeaConfig({ ship_bones: o.config.ship_bones + 50 }))} style={styles.stepBtn}>
          <Text style={styles.stepTxt}>+</Text>
        </Pressable>
      </View>

      <Text style={styles.h}>Waiting for you · {o.waiting.length}</Text>
      {o.waiting.length === 0 && <Text style={styles.sub}>Nothing new. Ideas show here before anyone else sees them.</Text>}
      {o.waiting.map((w) => (
        <View key={w.id} style={styles.item}>
          <Text style={styles.label}>
            {w.bug ? '🛠 ' : ''}
            {w.body}
          </Text>
          <Text style={styles.sub}>
            {w.bug ? 'Something’s broken' : topicLabel(w.topic)}
            {w.game ? ` · ${w.game}` : ''} · {w.by ?? 'someone'} · {new Date(w.createdAt).toLocaleDateString()}
          </Text>
          <View style={styles.btns}>
            {w.bug
              ? btn('Seen', () => run(() => adminSetIdea(w.id, { status: 'hidden' })), true)
              : btn('Approve', () => run(() => adminSetIdea(w.id, { approve: true })), true)}
            {!w.bug && btn('Merge into…', () => setMerging(merging === w.id ? null : w.id))}
            {!w.bug && btn('Not on the board', () => run(() => adminSetIdea(w.id, { status: 'hidden' })))}
          </View>
          {merging === w.id && (
            <View style={{ gap: 4 }}>
              <Text style={styles.sub}>Its hearts go to the idea you pick:</Text>
              {o.board.slice(0, 12).map((b) => (
                <Pressable key={b.id} onPress={() => run(() => adminSetIdea(w.id, { merge_into: b.id }).then(() => setMerging(null)))} style={styles.mergeRow} accessibilityRole="button">
                  <Text style={styles.cell} numberOfLines={1}>
                    {b.title} · ♥ {b.hearts}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {!w.bug && replyBox(w.id, null)}
        </View>
      ))}

      <Text style={styles.h}>On the board · {o.board.length}</Text>
      {o.board.map(boardRow)}

      <Text style={styles.h}>This month’s question</Text>
      {live ? (
        <>
          <QuestionResults q={live} styles={styles} />
          {btn('End it now', () => run(() => adminEndQuestion(live.id)))}
        </>
      ) : (
        <View style={{ gap: 6 }}>
          <Text style={styles.sub}>Shows on Today under Your day for 30 days, once a person (never in their first day). Two to four answers.</Text>
          <TextInput value={qText} onChangeText={setQText} style={styles.input} placeholder="The question" placeholderTextColor={withAlpha(colors.text, 0.4)} />
          {qOpts.map((v, i) => (
            <TextInput
              key={i}
              value={v}
              onChangeText={(t) => setQOpts((a) => a.map((x, j) => (j === i ? t : x)))}
              style={styles.input}
              placeholder={`Answer ${i + 1}${i >= 2 ? ' (optional)' : ''}`}
              placeholderTextColor={withAlpha(colors.text, 0.4)}
            />
          ))}
          {btn('Ask it on Today', () => run(() => adminAskQuestion(qText, qOpts.filter((x) => x.trim())), 'The question is on Today.'), true)}
        </View>
      )}
    </View>
  );
}

function QuestionResults({ q, styles }: { q: IdeasOverview['questions'][number]; styles: ReturnType<typeof makeStyles> }) {
  const total = Math.max(1, q.results?.total ?? 0);
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>
        {q.text} · {q.results?.total ?? 0} answers{q.live ? '' : ' (ended)'}
      </Text>
      {q.options.map((op, i) => (
        <Text key={i} style={styles.sub}>
          {op}: {Math.round(((q.results?.counts[i] ?? 0) / total) * 100)}% ({q.results?.counts[i] ?? 0})
        </Text>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    err: { color: colors.amber, fontSize: 13 },
    h: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    label: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
    reply: { fontSize: 12.5, color: colors.accentActive },
    item: { gap: 6, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    btn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    btnSolid: { backgroundColor: '#5fd39a', borderColor: '#5fd39a' },
    btnText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    chip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    chipOn: { borderColor: colors.accentActive, backgroundColor: withAlpha(colors.accent, 0.14) },
    chipText: { fontSize: 11.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    input: { borderWidth: 1, borderColor: colors.divider, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: colors.text },
    mergeRow: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.05) },
    cell: { fontSize: 13, color: colors.text },
    num: { width: 52, textAlign: 'right', fontSize: 13, color: colors.text },
    tableHead: { flexDirection: 'row', gap: 4 },
    tableRow: { flexDirection: 'row', gap: 4, paddingVertical: 3 },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    swRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
    stepTxt: { fontSize: 18, color: colors.text },
    stepVal: { minWidth: 48, textAlign: 'center', fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
  });
}
