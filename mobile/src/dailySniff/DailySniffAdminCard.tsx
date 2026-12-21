import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHowToStats, howToLine, type HowToStats } from '../components/HowToPlay';
import {
  CAT_NAME,
  getSniffOverview,
  setSniffConfig,
  sniffApproveAll,
  sniffQuestionAction,
  sniffSwap,
  sniffTopupNow,
  type SniffAdminQuestion,
  type SniffCat,
  type SniffOverview,
} from './sniffApi';

// The Daily Sniff on Admin (0455). Publish → Quiz runs the paper: the switch,
// the question store (AI drafts to approve, reported ones to void or keep, the
// next days' sets with Swap, Hound questions typed in), the top-up and the
// numbers. Overview → Hound → The Daily Sniff is the engagement.

const FIELDS: { key: string; label: string }[] = [
  { key: 'base_pts', label: 'Points for a right answer' },
  { key: 'speed_pts', label: 'Speed points, at most' },
  { key: 'last_mult', label: 'The 10th question counts ×' },
  { key: 'sniff_per', label: 'Sniff (50/50): cardio Move points each' },
  { key: 'paws_per', label: 'Paws (+time): strength Move points each' },
  { key: 'paws_s', label: 'Paws adds seconds' },
  { key: 'max_each', label: 'Most of each a day' },
  { key: 'bonus_at', label: 'Bonus 5 at Move points' },
  { key: 'perfect_bones', label: 'Bones for all 10 right' },
  { key: 'daily_bones', label: 'Daily play Bones (first paper a day)' },
  { key: 'reuse_days', label: 'Days before a question comes back' },
  { key: 'morning_after', label: 'Morning push after N papers' },
  { key: 'topup_n', label: 'Sunday top-up: questions asked for' },
];
const SWITCHES: { key: string; label: string; note: string }[] = [
  { key: 'enabled', label: 'The Daily Sniff is on', note: 'Off: no paper in the yard or Your games, and new goes are refused.' },
  { key: 'pushes', label: 'Friend pushes', note: '“Sam passed you”, waves and dares.' },
  { key: 'morning_push', label: 'Morning push', note: 'Only to people who’ve read the paper the number of times below.' },
  { key: 'topup_on', label: 'Sunday AI top-up', note: 'Claude drafts new questions every Sunday (needs the sniff-topup function).' },
  { key: 'auto_approve', label: 'Approve AI questions by themselves', note: 'Off: drafts wait here for you.' },
];
const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
const MODEL_NAME: Record<string, string> = { 'claude-haiku-5-5': 'Haiku', 'claude-sonnet-5-5': 'Sonnet', 'claude-opus-5-5': 'Opus' };

export function sniffSummary(o: SniffOverview): string {
  return `${o.n.players_today} read today · ${o.store.daysLeft} days of questions left`;
}

export function DailySniffAdminCard({ part, onLoaded }: { part: 'publish' | 'overview'; onLoaded?: (o: SniffOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<SniffOverview | null | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [howTo, setHowTo] = useState<HowToStats | undefined>(undefined);
  const [draft, setDraft] = useState({ question: '', answer: '', w1: '', w2: '', w3: '', fact: '' });
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHowToStats()
      .then((h) => setHowTo(h.daily_sniff))
      .catch(() => {});
    getSniffOverview()
      .then((d) => {
        setData(d);
        const c: Record<string, unknown> = { ...d.config, daily_bones: d.dailyBones };
        setVals(Object.fromEntries(FIELDS.map((f) => [f.key, c[f.key] == null ? '' : String(c[f.key])])));
        loaded.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const run = async (f: () => Promise<unknown>, after?: string) => {
    setSaving(true);
    try {
      await f();
      if (after) Alert.alert(after);
      load();
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!data) return <Text style={styles.note}>The Daily Sniff isn’t on this server yet (run 0455).</Text>;
  const c = data.config;
  const n = data.n;

  if (part === 'overview') {
    const from = Object.entries(data.from7d)
      .map(([k, v]) => `${k} ${v}`)
      .join(' · ');
    const stats: [string, string][] = [
      ['Read today / 7 days / ever', `${n.players_today} / ${n.players_week} / ${n.players_ever}`],
      ['Came back another day (7 days)', String(n.came_back_7d)],
      ['Today’s average score', n.avg_score_today.toLocaleString()],
      ['Right answers, average (7 days)', `${n.avg_right_7d} of 10`],
      ['Perfect 10s (7 days)', `${n.perfect_7d} · ${n.perfect_bones_7d.toLocaleString()} Bones`],
      ['Bonus 5 played (7 days)', String(n.bonus_7d)],
      ['Sniff · Paws used (7 days)', `${n.sniffs_7d} · ${n.paws_7d}`],
      ['Out of time (7 days)', String(n.out_of_time_7d)],
      ['Streaks of 3+ · 7+', `${data.streaks['3+']} · ${data.streaks['7+']}`],
      ['Opened from (7 days)', from || 'none yet'],
      ['Waves · dares (7 days)', `${n.waves_7d} · ${n.dares_7d}`],
      ['Pushes sent · opened (7 days)', `${Object.values(data.pushes7d).reduce((a, b) => a + Number(b || 0), 0)} · ${n.push_opens_7d}`],
      ['Questions reported (7 days)', String(n.reports_7d)],
      ['Daily play Bones paid (7 days)', n.daily_bones_7d.toLocaleString()],
      ['Questions ready · days left', `${data.store.fresh} · ${data.store.daysLeft}`],
    ];
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        {stats.map(([k, v]) => (
          <View key={k} style={styles.stat}>
            <Text style={styles.statK}>{k}</Text>
            <Text style={styles.statV}>{v}</Text>
          </View>
        ))}
        {howTo && <Text style={styles.note}>How to play: {howToLine(howTo)}</Text>}
        <Text style={styles.note}>Run the paper on Publish → Quiz.</Text>
      </Card>
    );
  }

  const qRow = (q: SniffAdminQuestion, actions: React.ReactNode) => (
    <View key={q.id} style={styles.q}>
      <Text style={styles.qMeta}>
        {CAT_NAME[q.cat as SniffCat] ?? q.cat} · level {q.level} · {q.origin}
        {q.unsure ? ' · Claude wasn’t sure' : ''}
        {q.uses > 0 ? ` · asked ${q.uses}×` : ''}
        {q.rightPct != null ? ` · ${q.rightPct}% right` : ''}
        {q.reports > 0 ? ` · ${q.reports} report${q.reports === 1 ? '' : 's'}` : ''}
      </Text>
      <Text style={styles.qText}>{q.question}</Text>
      <Text style={styles.statK}>
        ✓ {q.answer} · ✗ {q.wrong.join(' · ')}
      </Text>
      {!!q.fact && <Text style={styles.note}>{q.fact}</Text>}
      {!!q.source && <Text style={styles.note}>Source: {q.source}</Text>}
      {q.reasons && q.reasons.length > 0 && <Text style={styles.note}>“{q.reasons.join('” · “')}”</Text>}
      <View style={styles.actions}>{actions}</View>
    </View>
  );
  const act = (label: string, f: () => Promise<unknown>, red = false) => (
    <Pressable key={label} onPress={() => void run(f)} disabled={saving} accessibilityRole="button" hitSlop={6}>
      <Text style={[styles.act, red && { color: '#d1423a' }]}>{label}</Text>
    </Pressable>
  );
  const byCat = (Object.keys(CAT_NAME) as SniffCat[]).map((k) => `${CAT_NAME[k]} ${data.store.byCat[k] ?? 0}`).join(' · ');
  const canAdd = draft.question.trim() && draft.answer.trim() && draft.w1.trim() && draft.w2.trim() && draft.w3.trim();

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 10 }} elevated={false}>
        <Text style={text.h4}>The Daily Sniff</Text>
        {SWITCHES.map((s) => (
          <View key={s.key} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statV}>{s.label}</Text>
              <Text style={styles.note}>{s.note}</Text>
            </View>
            <Switch
              value={!!c[s.key]}
              disabled={saving}
              onValueChange={(v) => void run(() => setSniffConfig({ [s.key]: v }))}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
        ))}
        <Text style={styles.statK}>Model for the top-up</Text>
        <View style={styles.actions}>
          {MODELS.map((m) => (
            <Pressable
              key={m}
              onPress={() => void run(() => setSniffConfig({ model: m }))}
              style={[styles.chip, c.model === m && { backgroundColor: colors.accent }]}
              accessibilityRole="button"
              accessibilityState={{ selected: c.model === m }}
            >
              <Text style={[styles.chipText, c.model === m && { color: '#fff' }]}>{MODEL_NAME[m]}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>The question store</Text>
        <Text style={styles.statK}>
          {data.store.approved} approved · {data.store.draft} waiting · {data.store.fresh} not asked in {c.reuse_days ?? 365} days · about {data.store.daysLeft} days left
        </Text>
        <Text style={styles.note}>Ready by category: {byCat}</Text>
        {(data.store.byCat.hound ?? 0) < 20 && (
          <Text style={[styles.note, { color: '#c98a3a' }]}>Claude never writes Hound questions: add some below, or that slot uses another category.</Text>
        )}
        <Button label={saving ? 'Working…' : 'Top up now'} small disabled={saving} onPress={() => void run(sniffTopupNow, 'Asked Claude. New drafts show here in a minute or two.')} />
        {data.topups.slice(0, 4).map((t) => (
          <Text key={t.at} style={styles.note}>
            {new Date(t.at).toLocaleString()} · {MODEL_NAME[t.model] ?? t.model} · asked {t.asked}, added {t.added}, dropped {t.dropped}
            {t.ok ? '' : ` · failed${t.note ? `: ${t.note}` : ''}`}
          </Text>
        ))}
      </Card>

      <Card style={{ gap: 8 }} elevated={false}>
        <View style={styles.row}>
          <Text style={[text.h4, { flex: 1 }]}>Waiting for you ({data.store.draft})</Text>
          {data.drafts.length > 0 && <Button label="Approve all" small disabled={saving} onPress={() => void run(sniffApproveAll)} />}
        </View>
        {data.drafts.length === 0 && <Text style={styles.note}>No drafts waiting.</Text>}
        {data.drafts.map((q) => qRow(q, [act('Approve', () => sniffQuestionAction(q.id, 'approve')), act('Reject', () => sniffQuestionAction(q.id, 'reject'), true)]))}
      </Card>

      {data.reported.length > 0 && (
        <Card style={{ gap: 8 }} elevated={false}>
          <Text style={text.h4}>Reported</Text>
          <Text style={styles.note}>Void takes it out and re-scores everyone who answered it. Keep clears the reports.</Text>
          {data.reported.map((q) => qRow(q, [act('Void', () => sniffQuestionAction(q.id, 'void'), true), act('Keep', () => sniffQuestionAction(q.id, 'keep'))]))}
        </Card>
      )}

      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>The next papers</Text>
        {data.days.length === 0 && <Text style={styles.note}>Made each night for the next days.</Text>}
        {data.days.map((d) => (
          <View key={d.id} style={{ gap: 6 }}>
            <Text style={styles.statV}>
              {d.day}
              {d.players > 0 ? ` · ${d.players} played` : ''}
            </Text>
            {d.questions.map((q, i) =>
              qRow(q, d.players > 0 ? [] : [act('Swap', () => sniffSwap(d.id, i))]),
            )}
          </View>
        ))}
      </Card>

      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>Add a Hound question</Text>
        <Text style={styles.note}>About Hound itself (its games, the Kennel, Move points). Approved straight away.</Text>
        {(
          [
            ['question', 'The question'],
            ['answer', 'The right answer'],
            ['w1', 'A wrong answer'],
            ['w2', 'Another wrong answer'],
            ['w3', 'One more wrong answer'],
            ['fact', 'A fact to show after (optional)'],
          ] as const
        ).map(([k, label]) => (
          <TextInput
            key={k}
            value={draft[k]}
            onChangeText={(t) => setDraft((v) => ({ ...v, [k]: t }))}
            placeholder={label}
            placeholderTextColor={withAlpha(colors.text, 0.4)}
            style={[styles.input, { width: '100%', textAlign: 'left' }]}
            accessibilityLabel={label}
            multiline={k === 'question' || k === 'fact'}
          />
        ))}
        <Button
          label="Add it"
          small
          disabled={saving || !canAdd}
          onPress={() =>
            void run(async () => {
              await sniffQuestionAction(null, 'add', {
                cat: 'hound',
                level: 2,
                question: draft.question.trim(),
                answer: draft.answer.trim(),
                wrong: [draft.w1.trim(), draft.w2.trim(), draft.w3.trim()],
                fact: draft.fact.trim(),
                source: 'Hound',
              });
              setDraft({ question: '', answer: '', w1: '', w2: '', w3: '', fact: '' });
            })
          }
        />
      </Card>

      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>The numbers</Text>
        {FIELDS.map((f) => (
          <View key={f.key} style={styles.row}>
            <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
            <TextInput
              value={vals[f.key] ?? ''}
              onChangeText={(t) => setVals((v) => ({ ...v, [f.key]: t.replace(/[^0-9]/g, '') }))}
              keyboardType="numeric"
              style={styles.input}
              accessibilityLabel={f.label}
            />
          </View>
        ))}
        <Button
          label={saving ? 'Saving…' : 'Save the numbers'}
          small
          disabled={saving}
          onPress={() => void run(() => setSniffConfig(Object.fromEntries(FIELDS.filter((f) => vals[f.key] !== '').map((f) => [f.key, Number(vals[f.key])]))))}
        />
      </Card>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    stat: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    statV: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1 },
    q: { gap: 3, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    qMeta: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    qText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 2 },
    act: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: withAlpha(colors.text, 0.08) },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    input: {
      width: 90,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
      textAlign: 'right',
    },
  });
}
