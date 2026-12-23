import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LightbulbIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionColor } from '../home/sections';
import { ACT_ORANGE } from '../games/JoinRows';
import { answerQuestion, getIdeasToday, markMomentSeen, noteIdea, type IdeaQuestion, type IdeasToday as Today } from './ideasApi';

// Ideas for Hound on Today (0438; Id4-Id5 on the design canvas), under Your
// day. Your idea shipping comes first, once: "Your idea shipped!" with its
// Bones. Else the monthly question: one tap answers it and shows how
// everyone answered; ✕ hides it on this phone. Never in someone's first day
// (Today passes `hidden`).

const closedKey = (id: string) => `hound.ideas.qClosed.${id}`;

export function IdeasToday({ hidden, onOpenIdeas }: { hidden?: boolean; onOpenIdeas: (suggest?: boolean) => void }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const gold = sectionColor('hound', mode);
  const green = sectionColor('day', mode);
  const [today, setToday] = useState<Today | null>(null);
  const [closed, setClosed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<ShareContent | null>(null);

  useEffect(() => {
    if (hidden) return;
    getIdeasToday().then(setToday).catch(() => {});
  }, [hidden]);
  const qid = today?.question?.id;
  useEffect(() => {
    if (!qid) return;
    AsyncStorage.getItem(closedKey(qid))
      .then((v) => setClosed(v === '1'))
      .catch(() => setClosed(false));
  }, [qid]);
  const showQ = !!today?.question && closed === false && !today.moment;
  useEffect(() => {
    if (today?.moment) noteIdea('moment_seen');
    else if (showQ) noteIdea('question_seen');
  }, [today?.moment, showQ]);

  if (hidden || !today) return null;

  if (today.moment) {
    const m = today.moment;
    const done = () => {
      markMomentSeen(m.id).catch(() => {});
      setToday({ ...today, moment: null });
    };
    return (
      <View style={[styles.card, { borderColor: withAlpha(green, 0.55), backgroundColor: withAlpha(green, 0.08), alignItems: 'center' }]}>
        <Text style={{ fontSize: 34 }}>🐶💡</Text>
        <Text style={styles.big}>Your idea shipped!</Text>
        <Text style={styles.line}>
          “{m.title}” is in Hound now, because you asked{m.hearts > 1 ? ` and ${m.hearts - 1} others agreed` : ''}.
        </Text>
        {m.bones > 0 && <Text style={[styles.big, { color: gold }]}>+{m.bones} Bones</Text>}
        <View style={styles.btnRow}>
          <Pressable
            onPress={() => {
              noteIdea('moment_share');
              setCard({
                kind: 'moment',
                eyebrow: 'MY IDEA SHIPPED',
                emoji: '💡',
                title: m.title,
                sub: m.hearts > 1 ? `${m.hearts} people wanted it` : 'In Hound now',
                stats: m.bones > 0 ? [{ v: `+${m.bones.toLocaleString()}`, l: 'Bones', color: '#e0b84f' }] : [],
                celebrate: true,
                line: `My idea is in Hound now: “${m.title}”.`,
              });
            }}
            style={styles.ghostBtn}
            accessibilityRole="button"
          >
            <Text style={styles.ghostText}>Share</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              noteIdea('moment_try');
              done();
            }}
            style={styles.solidBtn}
            accessibilityRole="button"
          >
            <Text style={styles.solidText}>Nice!</Text>
          </Pressable>
        </View>
        {card && <ShareSheet content={card} onClose={() => setCard(null)} />}
      </View>
    );
  }

  if (!showQ || !today.question) return null;
  const q: IdeaQuestion = today.question;
  const answered = q.answer !== null && !!q.results;
  const total = Math.max(1, q.results?.total ?? 0);

  const pick = async (n: number) => {
    if (answered || busy) return;
    setBusy(true);
    try {
      const r = await answerQuestion(q.id, n);
      setToday({ ...today, question: { ...q, answer: r.answer, results: r.results } });
    } catch {
      /* closed meanwhile: leave it */
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    noteIdea('question_close');
    setClosed(true);
    AsyncStorage.setItem(closedKey(q.id), '1').catch(() => {});
  };

  return (
    <View style={[styles.card, { borderColor: withAlpha(gold, 0.5), backgroundColor: withAlpha(gold, 0.07) }]}>
      <View style={styles.head}>
        <View style={[styles.chip, { backgroundColor: withAlpha(gold, 0.18) }]}>
          <LightbulbIcon size={13} color={gold} weight="fill" />
          <Text style={[styles.chipText, { color: gold }]}>{answered ? 'Thanks!' : 'Quick question'}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hide this question">
          <XIcon size={16} color={withAlpha(colors.text, 0.55)} />
        </Pressable>
      </View>
      <Text style={styles.q}>{answered ? `${(q.results?.total ?? 0).toLocaleString()} people answered so far` : q.text}</Text>
      <View style={{ gap: 6 }}>
        {q.options.map((o, n) => {
          const mine = q.answer === n;
          const pct = answered ? Math.round(((q.results?.counts[n] ?? 0) / total) * 100) : 0;
          return (
            <Pressable
              key={n}
              onPress={() => pick(n)}
              disabled={answered || busy}
              style={[styles.opt, mine && { borderColor: gold }]}
              accessibilityRole="button"
              accessibilityLabel={answered ? `${o}, ${pct} percent` : o}
            >
              {answered && <View style={[StyleSheet.absoluteFill, { width: `${pct}%`, backgroundColor: withAlpha(mine ? gold : colors.text, mine ? 0.22 : 0.08) }]} />}
              <Text style={[styles.optText, mine && { fontFamily: font.headingSemibold }]} numberOfLines={2}>
                {o}
                {mine ? ' ✓' : ''}
              </Text>
              {answered && <Text style={styles.optText}>{pct}%</Text>}
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={() => onOpenIdeas(true)} hitSlop={6} accessibilityRole="button">
        <Text style={styles.foot}>
          {answered ? 'Got another idea? ' : 'One tap. Got another idea? '}
          <Text style={[styles.foot, { color: gold, fontFamily: font.headingSemibold }]}>Suggest one ›</Text>
        </Text>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
    head: { flexDirection: 'row', alignItems: 'center' },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
    chipText: { fontSize: 12, fontFamily: font.headingSemibold },
    q: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text },
    opt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.divider, overflow: 'hidden' },
    optText: { fontSize: 14, color: colors.text, flexShrink: 1 },
    foot: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    big: { fontSize: 20, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
    line: { fontSize: 14, lineHeight: 20, color: colors.text, textAlign: 'center' },
    btnRow: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 4 },
    ghostBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.divider },
    ghostText: { fontSize: 14, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    solidBtn: { flex: 1.4, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: ACT_ORANGE },
    solidText: { fontSize: 14, fontFamily: font.headingSemibold, color: '#1d1405' },
  });
}
