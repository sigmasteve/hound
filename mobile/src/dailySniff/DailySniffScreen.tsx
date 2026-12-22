import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckIcon, FlagIcon, HandWavingIcon, LightningIcon, PawPrintIcon, TimerIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { font } from '../theme/tokens';
import { buzz } from '../celebrate/feedback';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { dailyPlayChanged, useDailyPlayBones, waitingBones } from '../home/dailyPlayBones';
import { ordinal } from '../challenges/lanesApi';
import { SNIFF_HOW_TO } from './howTo';
import { sniffChanged } from './useDailySniff';
import {
  CAT_NAME,
  answerSniff,
  finishSniff,
  bonusTag,
  getSniffBoard,
  getSniffQuestion,
  getSniffReview,
  getSniffState,
  nudgeSniff,
  reportSniff,
  spendSniffPerk,
  startSniff,
  type SniffBoardTab,
  type SniffFinish,
  type SniffKind,
  type SniffPerson,
  type SniffQuestion,
  type SniffResult,
  type SniffReviewRow,
  type SniffState,
} from './sniffApi';

// The Daily Sniff (0455; Steve, Dec 2026: "Mock trivia as something that be a
// daily game, but create it in a way that move to sponsor or global challenge
// in the future"; the Sniff Quiz and yard newspaper rows of the design canvas,
// Tq1-Tq11). Today's paper: 10 questions, the same for everyone, one go a day.
// The front page says what's in it and who's read it; then each question on
// its clock (the server's), what was right, the fact and how everyone
// answered; then your score, your place, who you passed and the friend ahead.
// Move points earn Sniff (takes two wrong answers away) and Paws (+5 s), and
// 5,000 of them open the Bonus 5.

const PAPER = '#f6f1e3';
const PAPER_EDGE = '#e2d8bf';
const INK = '#1c1b18';
const SOFT = '#6b665a';
const NAVY = '#161826';
const ORANGE = '#f08a24';
const GOLD = '#c98a3a';
const GREEN = '#2f8a57';
const RED = '#d1423a';

type Phase = 'front' | 'question' | 'reveal' | 'done';

const dateLine = () =>
  new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export function DailySniffScreen({ onBack, from = 'other' }: { onBack: () => void; from?: string }) {
  const howTo = useHowToPlay(SNIFF_HOW_TO);
  const [st, setSt] = useState<SniffState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('front');
  const [run, setRun] = useState<{ id: number; kind: SniffKind } | null>(null);
  const [q, setQ] = useState<SniffQuestion | null>(null);
  const [res, setRes] = useState<SniffResult | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [done, setDone] = useState<SniffFinish | null>(null);
  const [leftMs, setLeftMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState(false);
  const [review, setReview] = useState(false);
  const [daily] = useDailyPlayBones();
  const dailyBones = waitingBones(daily, 'sniff');
  const answering = useRef(false);

  const load = useCallback(() => {
    getSniffState()
      .then((s) => {
        setSt(s);
        setError(null);
      })
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (phase === 'front' || phase === 'done') load();
    }, [load, phase]),
  );

  // Back from the background mid-question: ask the server where we are (the
  // clock kept running there).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && run && phase === 'question') void ask(run.id);
    });
    return () => sub.remove();
  }, [run, phase]);

  const ask = async (id: number) => {
    const next = await getSniffQuestion(id).catch(() => null);
    if (!next) return void end(id);
    setQ(next);
    setPicked(null);
    setRes(null);
    setLeftMs(next.leftMs);
    setPhase('question');
  };

  const start = async (kind: SniffKind) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await startSniff(kind, from);
      setRun({ id: r.id, kind });
      dailyPlayChanged();
      if (r.question) {
        setQ(r.question);
        setLeftMs(r.question.leftMs);
        setPicked(null);
        setRes(null);
        setPhase('question');
      } else await end(r.id);
    } catch (e: any) {
      Alert.alert('The Daily Sniff', String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const end = async (id: number) => {
    try {
      const f = await finishSniff(id);
      setDone(f);
      setPhase('done');
      if (f.perfectBones > 0) {
        notifyBonesChanged();
        buzz('success');
      }
      sniffChanged();
      dailyPlayChanged();
      load();
    } catch (e: any) {
      Alert.alert('The Daily Sniff', String(e?.message ?? e));
      setPhase('front');
      load();
    }
  };

  const answer = async (pick: number | null) => {
    if (!run || !q || answering.current) return;
    answering.current = true;
    setPicked(pick);
    try {
      const r = await answerSniff(run.id, q.idx, pick);
      setRes(r);
      setPhase('reveal');
      buzz(r.correct ? 'success' : 'warning');
    } catch {
      // The question moved on (its time ran out there): ask again.
      await ask(run.id);
    } finally {
      answering.current = false;
    }
  };

  // The clock: counts down from what the server said was left.
  useEffect(() => {
    if (phase !== 'question' || !q) return;
    const t = setInterval(() => {
      const left = Math.max(0, q.leftMs - (Date.now() - q.at));
      setLeftMs(left);
      if (left <= 0) {
        clearInterval(t);
        void answer(null);
      }
    }, 100);
    return () => clearInterval(t);
  }, [phase, q?.idx, q?.at]);

  const perk = async (k: 'sniff' | 'paws') => {
    if (!run || !q || busy) return;
    setBusy(true);
    try {
      const n = await spendSniffPerk(run.id, q.idx, k);
      if (n) {
        setQ(n);
        setLeftMs(n.leftMs);
        buzz('light');
      }
      setSt((s) => (s ? { ...s, perks: { ...s.perks, [k]: Math.max(0, s.perks[k] - 1) } } : s));
    } catch (e: any) {
      Alert.alert('The Daily Sniff', String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  if (error && !st) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <Text style={[s.soft, { padding: 24 }]}>{error}</Text>
      </SafeAreaView>
    );
  }
  if (!st) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <ActivityIndicator style={{ marginTop: 60 }} color={INK} />
      </SafeAreaView>
    );
  }
  if (!st.enabled) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <Text style={[s.soft, { padding: 24 }]}>Today’s paper isn’t out yet. Check back soon.</Text>
      </SafeAreaView>
    );
  }

  // ── A question ──
  if ((phase === 'question' || phase === 'reveal') && q) {
    const total = (q.secs + q.extra) * 1000;
    const frac = phase === 'question' ? Math.max(0, Math.min(1, leftMs / total)) : 0;
    const urgent = phase === 'question' && leftMs < 3000;
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <View style={s.qTop}>
          <Text style={s.kicker}>
            {q.kind === 'bonus' ? 'BONUS 5' : 'THE DAILY SNIFF'} · {q.idx + 1} of {q.n}
          </Text>
          <Text style={s.kicker}>{(res?.score ?? q.score).toLocaleString()} pts</Text>
        </View>
        <View style={s.dots}>
          {Array.from({ length: q.n }, (_, i) => (
            <View key={i} style={[s.dot, i < q.idx && s.dotDone, i === q.idx && s.dotNow]} />
          ))}
        </View>
        <View style={s.clockRow}>
          <TimerIcon size={16} color={urgent ? RED : SOFT} weight="fill" />
          <View style={s.clockTrack}>
            <View style={[s.clockFill, { width: `${frac * 100}%`, backgroundColor: urgent ? RED : GOLD }]} />
          </View>
          <Text style={[s.clockNum, urgent && { color: RED }]}>{phase === 'question' ? Math.ceil(leftMs / 1000) : '–'}</Text>
        </View>
        <ScrollView contentContainerStyle={s.qBody}>
          <View style={s.catRow}>
            <Text style={s.cat}>{CAT_NAME[q.cat] ?? q.cat}</Text>
            {q.double && <Text style={s.double}>×2 · the last one counts double</Text>}
          </View>
          <Text style={s.question}>{q.question}</Text>
          <View style={{ gap: 10, marginTop: 18 }}>
            {q.choices.map((c, i) => {
              const gone = q.gone.includes(i);
              const isRight = res && res.rightPick === i;
              const isWrongPick = res && res.yourPick === i && !res.correct;
              const pct = res?.pct?.[i];
              return (
                <Pressable
                  key={i}
                  disabled={phase !== 'question' || gone}
                  onPress={() => void answer(i)}
                  style={[s.choice, gone && s.choiceGone, picked === i && phase === 'question' && s.choicePicked, isRight && s.choiceRight, isWrongPick && s.choiceWrong]}
                  accessibilityRole="button"
                  accessibilityLabel={gone ? `${c}, sniffed out` : c}
                >
                  <Text style={[s.choiceText, gone && { color: '#b5ae9c', textDecorationLine: 'line-through' }, (isRight || isWrongPick) && { color: '#fff' }]}>{c}</Text>
                  {isRight && <CheckIcon size={18} color="#fff" weight="bold" />}
                  {isWrongPick && <XIcon size={18} color="#fff" weight="bold" />}
                  {phase === 'reveal' && pct != null && !isRight && !isWrongPick && <Text style={s.pct}>{pct}%</Text>}
                  {phase === 'reveal' && pct != null && (isRight || isWrongPick) && <Text style={[s.pct, { color: '#fff' }]}>{pct}%</Text>}
                </Pressable>
              );
            })}
          </View>
          {phase === 'reveal' && res && (
            <View style={s.reveal}>
              <Text style={[s.verdict, { color: res.correct ? GREEN : RED }]}>
                {res.correct ? `Right! +${res.points}${res.fast ? ' · quick' : ''}` : res.yourPick == null ? 'Out of time' : 'Not quite'}
              </Text>
              {!!res.fact && <Text style={s.fact}>{res.fact}</Text>}
              {!!res.source && <Text style={s.source}>Source: {res.source}</Text>}
              {res.friends.length > 0 && (
                <Text style={s.friendsLine}>
                  {res.friends
                    .slice(0, 4)
                    .map((f) => `${f.name.split(' ')[0]} ${f.right ? '✓' : '✗'}`)
                    .join(' · ')}
                </Text>
              )}
            </View>
          )}
        </ScrollView>
        <View style={s.bottom}>
          {phase === 'question' ? (
            <View style={s.perkRow}>
              <PerkButton
                icon={<PawPrintIcon size={18} color="#fff" weight="fill" />}
                label="Sniff"
                sub="takes two away"
                n={st.perks.sniff}
                tint="#2fa36b"
                disabled={busy || q.gone.length > 0 || st.perks.sniff <= 0}
                onPress={() => void perk('sniff')}
              />
              <PerkButton
                icon={<LightningIcon size={18} color="#fff" weight="fill" />}
                label="Paws"
                sub={`+${st.rules.pawsS} seconds`}
                n={st.perks.paws}
                tint="#1f7fb8"
                disabled={busy || q.paws || st.perks.paws <= 0}
                onPress={() => void perk('paws')}
              />
            </View>
          ) : (
            <Pressable onPress={() => (res?.next ? void ask(run!.id) : void end(run!.id))} style={s.cta} accessibilityRole="button">
              <Text style={s.ctaText}>{res?.next ? 'Next question' : 'See your score'}</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // ── The end of a paper ──
  if (phase === 'done' && done) {
    const canBonus = done.kind === 'daily' && st.perks.bonus && !st.bonusRun;
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Done" onBack={onBack} />
        <ScrollView contentContainerStyle={s.page}>
          <View style={s.sheet}>
            <Text style={s.kicker}>{done.kind === 'bonus' ? 'BONUS 5' : 'TODAY’S PAPER'}</Text>
            <Text style={s.bigScore}>{done.score.toLocaleString()}</Text>
            <Text style={s.soft}>
              {done.right} of {done.n} right{done.fast ? ` · ${done.fast} quick` : ''}
            </Text>
            {done.perfectBones > 0 && <Text style={s.gold}>A perfect 10! +{done.perfectBones} Bones</Text>}
            {done.place != null && (
              <Text style={s.line}>
                {ordinal(done.place)} of {done.players} today{done.dayScore != null && done.kind === 'bonus' ? ` · ${done.dayScore.toLocaleString()} with the Bonus 5` : ''}
              </Text>
            )}
            {done.streak > 1 && <Text style={s.line}>🔥 {done.streak} days in a row</Text>}
            {done.passed.length > 0 && <Text style={s.line}>You passed {done.passed.map((p) => p.name.split(' ')[0]).join(', ')}!</Text>}
            {done.ahead && (
              <Text style={s.soft}>
                {done.ahead.name.split(' ')[0]} is just ahead with {done.ahead.score.toLocaleString()}.
              </Text>
            )}
          </View>
          {canBonus && (
            <Pressable onPress={() => void start('bonus')} style={s.cta} accessibilityRole="button">
              <Text style={s.ctaText}>Read the Bonus 5</Text>
            </Pressable>
          )}
          <View style={s.rowBtns}>
            <SmallBtn label="See the answers" onPress={() => setReview(true)} />
            <SmallBtn label="Leaderboard" onPress={() => setBoard(true)} />
          </View>
          <FriendsList st={st} />
          <Text style={s.softSmall}>A new paper comes tomorrow.</Text>
        </ScrollView>
        <BoardSheet open={board} onClose={() => setBoard(false)} />
        <ReviewSheet open={review} onClose={() => setReview(false)} />
      </SafeAreaView>
    );
  }

  // ── The front page ──
  const read = st.read;
  const inProgress = st.run && !st.run.done ? st.run : null;
  const cats = Object.entries(st.cats)
    .map(([k, n]) => `${n} ${CAT_NAME[k as keyof typeof CAT_NAME] ?? k}`)
    .join(' · ');
  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      <View style={s.topRow}>
        <View style={{ flex: 1 }}>
          <BackRow label="Back" onBack={onBack} />
        </View>
        {!howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ backgroundColor: NAVY, marginRight: 12 }} />}
      </View>
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.sheet}>
          <View style={s.mastRule} />
          <Text style={s.masthead}>The Daily Sniff</Text>
          <View style={s.mastRule} />
          <Text style={s.date}>{dateLine()}</Text>
          {read ? (
            <>
              <Text style={s.headline}>You’ve read today’s paper</Text>
              <Text style={s.bigScore}>{(st.myScore ?? st.run?.score ?? 0).toLocaleString()}</Text>
              <Text style={s.soft}>
                {st.run?.right ?? 0} of {st.n} right
                {/* The day's score counts the Bonus 5 too, so say what it added. */}
                {st.bonusRun?.done ? ` + ${st.bonusRun.right} in the Bonus 5` : ''}
              </Text>
              {st.myPlace ? <Text style={s.soft}>{`${ordinal(st.myPlace)} of ${st.players} today`}</Text> : null}
              {st.streak > 1 && <Text style={s.line}>🔥 {st.streak} days in a row</Text>}
            </>
          ) : (
            <>
              <Text style={s.headline}>{inProgress ? 'Pick up where you left off' : 'Today’s 10 questions are in'}</Text>
              <Text style={s.soft}>{cats}</Text>
              <Text style={s.softSmall}>
                {st.secs.length ? `${st.secs[0]} seconds down to ${st.secs[st.secs.length - 1]}` : ''} · the last counts double
              </Text>
              {st.streak > 0 && <Text style={s.line}>🔥 {st.streak}-day streak: read today to keep it</Text>}
              {dailyBones > 0 && <Text style={s.gold}>Today’s first paper pays {dailyBones} Bones</Text>}
              <Text style={s.softSmall}>
                {st.players > 0 ? `${st.players} ${st.players === 1 ? 'person has' : 'people have'} read it today.` : 'Be the first to read it today.'}
              </Text>
            </>
          )}
        </View>

        {!read && (
          <Pressable onPress={() => void start('daily')} style={[s.cta, busy && { opacity: 0.6 }]} disabled={busy} accessibilityRole="button">
            <Text style={s.ctaText}>{inProgress ? 'Carry on' : 'Read it'}</Text>
          </Pressable>
        )}
        {read && st.perks.bonus && !st.bonusRun && (
          <Pressable onPress={() => void start('bonus')} style={s.cta} accessibilityRole="button">
            <Text style={s.ctaText}>Read the Bonus 5</Text>
          </Pressable>
        )}
        {read && st.bonusRun && !st.bonusRun.done && (
          <Pressable onPress={() => void start('bonus')} style={s.cta} accessibilityRole="button">
            <Text style={s.ctaText}>Carry on with the Bonus 5</Text>
          </Pressable>
        )}

        {/* What Move points bring today. */}
        <View style={s.perksCard}>
          <Text style={s.cardTitle}>Your Move points today</Text>
          <Text style={s.perkLine}>
            Sniff ×{st.perks.sniff}
            {st.perks.sniffNeed ? ` · next at ${st.perks.sniffNeed.toLocaleString()} more cardio` : ''}
          </Text>
          <Text style={s.perkLine}>
            Paws ×{st.perks.paws}
            {st.perks.pawsNeed ? ` · next at ${st.perks.pawsNeed.toLocaleString()} more strength` : ''}
          </Text>
          <Text style={s.perkLine}>
            {st.bonusRun?.done ? `Bonus 5: read · ${st.bonusRun.right} right` : st.perks.bonus ? 'Bonus 5: open today' : `Bonus 5 opens in ${st.perks.bonusNeed.toLocaleString()} Move points`}
          </Text>
        </View>

        <View style={s.rowBtns}>
          {read && <SmallBtn label="See the answers" onPress={() => setReview(true)} />}
          <SmallBtn label="Leaderboard" onPress={() => setBoard(true)} />
        </View>
        <FriendsList st={st} />
      </ScrollView>
      <BoardSheet open={board} onClose={() => setBoard(false)} />
      <ReviewSheet open={review} onClose={() => setReview(false)} />
      {howTo.open && <HowToPlayCard guide={SNIFF_HOW_TO} onClose={howTo.close} />}
    </SafeAreaView>
  );
}

// A row's score with its Bonus 5 beside it ("1,410 · 🦴 2/5"), so it's clear
// who unlocked it with Move points (Steve, Dec 2026).
function withBonus(text: string, p: SniffPerson): string {
  const tag = bonusTag(p);
  return tag ? `${text} · ${tag}` : text;
}

// Friends today: the score, the paper's right answers out of its questions,
// then the Bonus 5 ("1,410 · 6/10 · 🦴 2/5"). A server before 0463 gives only
// the day's total, so that's "N right".
function friendLine(f: SniffPerson, n: number): string {
  const score = (f.score ?? 0).toLocaleString();
  if (f.bonus === undefined) return `${score} · ${f.right ?? 0} right`;
  return withBonus(`${score} · ${(f.right ?? 0) - (f.bonus?.right ?? 0)}/${n}`, f);
}

function PerkButton(p: { icon: React.ReactNode; label: string; sub: string; n: number; tint: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={p.onPress} disabled={p.disabled} style={[s.perk, { backgroundColor: p.tint }, p.disabled && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={`${p.label}, ${p.sub}, ${p.n} left`}>
      {p.icon}
      <View>
        <Text style={s.perkTitle}>
          {p.label} ×{p.n}
        </Text>
        <Text style={s.perkSub}>{p.sub}</Text>
      </View>
    </Pressable>
  );
}

function SmallBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.small} accessibilityRole="button">
      <Text style={s.smallText}>{label}</Text>
    </Pressable>
  );
}

// You and your friends today, with Wave (they've read it) or Dare (they haven't).
function FriendsList({ st }: { st: SniffState }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  const others = st.friends.filter((f) => !f.me);
  if (!others.length) return null;
  const send = (f: SniffPerson & { played: boolean }) => {
    const kind = f.played ? 'wave' : 'dare';
    nudgeSniff(f.userId, kind)
      .then(() => setSent((x) => new Set(x).add(f.userId)))
      .catch((e) => Alert.alert('The Daily Sniff', String(e?.message ?? e)));
  };
  return (
    <View style={s.perksCard}>
      <Text style={s.cardTitle}>Friends today</Text>
      {st.friends.map((f) => (
        <View key={f.userId} style={s.friendRow}>
          <Text style={[s.friendName, f.me && { fontFamily: font.headingSemibold }]} numberOfLines={1}>
            {f.me ? 'You' : f.name}
          </Text>
          <Text style={s.friendScore}>{f.played ? friendLine(f, st.n) : 'Not yet'}</Text>
          {!f.me && (
            <Pressable onPress={() => send(f)} disabled={sent.has(f.userId)} hitSlop={6} style={[s.nudge, sent.has(f.userId) && { opacity: 0.4 }]} accessibilityRole="button">
              {f.played ? <HandWavingIcon size={14} color={NAVY} /> : <Text style={s.nudgeText}>Dare</Text>}
            </Pressable>
          )}
        </View>
      ))}
      {others.length > 0 && <View style={{ height: 2 }} />}
    </View>
  );
}

const TABS: [SniffBoardTab, string][] = [
  ['today', 'Today'],
  ['friends', 'Friends'],
  ['week', 'This week'],
  ['alltime', 'All time'],
];

function BoardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<SniffBoardTab>('today');
  const [b, setB] = useState<{ rows: SniffPerson[]; me: SniffPerson | null; players: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    setB(null);
    getSniffBoard(tab).then(setB, () => setB({ rows: [], me: null, players: 0 }));
  }, [open, tab]);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Close" icon="close" onBack={onClose} />
        <View style={s.tabs}>
          {TABS.map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]} accessibilityRole="tab">
              <Text style={[s.tabText, tab === k && { color: '#fff' }]}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 6 }}>
          {!b ? (
            <ActivityIndicator color={INK} />
          ) : b.rows.length === 0 ? (
            <Text style={s.soft}>Nobody yet.</Text>
          ) : (
            <>
              {tab === 'alltime' && <Text style={s.softSmall}>Most days read first, then points.</Text>}
              {b.rows.map((r) => (
                <View key={r.userId} style={[s.boardRow, r.me && s.boardMe]}>
                  <Text style={s.boardPlace}>{r.place}</Text>
                  <Text style={s.friendName} numberOfLines={1}>
                    {r.me ? 'You' : r.name}
                  </Text>
                  <Text style={s.friendScore}>{withBonus(tab === 'alltime' || tab === 'week' ? `${r.days} ${r.days === 1 ? 'day' : 'days'} · ${(r.score ?? 0).toLocaleString()}` : (r.score ?? 0).toLocaleString(), r)}</Text>
                </View>
              ))}
              {b.me && !b.rows.some((r) => r.me) && (
                <View style={[s.boardRow, s.boardMe]}>
                  <Text style={s.boardPlace}>{b.me.place}</Text>
                  <Text style={s.friendName}>You</Text>
                  <Text style={s.friendScore}>{withBonus((b.me.score ?? 0).toLocaleString(), b.me)}</Text>
                </View>
              )}
              <Text style={s.softSmall}>{b.players} on this board</Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function ReviewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<SniffReviewRow[] | null>(null);
  const [reported, setReported] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!open) return;
    setRows(null);
    getSniffReview().then(setRows, () => setRows([]));
  }, [open]);
  const report = (r: SniffReviewRow) =>
    Alert.alert('Something wrong with this one?', r.question, [
      { text: 'Cancel', style: 'cancel' },
      ...['The answer is wrong', 'Two answers are right', 'It’s confusing'].map((why) => ({
        text: why,
        onPress: () =>
          reportSniff(r.questionId, why)
            .then(() => setReported((x) => new Set(x).add(r.questionId)))
            .catch((e) => Alert.alert('The Daily Sniff', String(e?.message ?? e))),
      })),
    ]);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Close" icon="close" onBack={onClose} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          {!rows ? (
            <ActivityIndicator color={INK} />
          ) : (
            rows.map((r) => (
              <View key={`${r.kind}${r.idx}`} style={s.reviewCard}>
                <Text style={s.kicker}>
                  {r.kind === 'bonus' ? 'BONUS' : `Q${r.idx + 1}`} · {CAT_NAME[r.cat] ?? r.cat}
                  {r.everyone != null ? ` · ${r.everyone}% got it` : ''}
                </Text>
                <Text style={s.reviewQ}>{r.question}</Text>
                <Text style={[s.reviewA, { color: GREEN }]}>✓ {r.answer}</Text>
                {!r.correct && <Text style={[s.reviewA, { color: RED }]}>{r.yours ? `✗ You said ${r.yours}` : '✗ Out of time'}</Text>}
                {r.void && <Text style={s.softSmall}>This one was taken out: everyone got its points.</Text>}
                {!!r.fact && <Text style={s.fact}>{r.fact}</Text>}
                {r.friends.length > 0 && (
                  <Text style={s.friendsLine}>{r.friends.map((f) => `${f.name.split(' ')[0]} ${f.right ? '✓' : `✗ ${f.said ?? '(no answer)'}`}`).join(' · ')}</Text>
                )}
                <Pressable onPress={() => report(r)} disabled={r.reported || reported.has(r.questionId)} hitSlop={6} style={s.reportBtn} accessibilityRole="button">
                  <FlagIcon size={12} color={SOFT} />
                  <Text style={s.softSmall}>{r.reported || reported.has(r.questionId) ? 'Reported, thanks' : 'Something wrong?'}</Text>
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ece5d2' },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  page: { padding: 16, gap: 14, paddingBottom: 40 },
  sheet: { backgroundColor: PAPER, borderRadius: 6, borderWidth: 1, borderColor: PAPER_EDGE, padding: 18, gap: 6, alignItems: 'center' },
  mastRule: { alignSelf: 'stretch', height: 2, backgroundColor: INK, marginVertical: 2 },
  masthead: { fontFamily: font.headingSemibold, fontSize: 32, color: INK, letterSpacing: 0.5 },
  date: { fontSize: 12, color: SOFT, marginBottom: 8 },
  headline: { fontFamily: font.headingSemibold, fontSize: 20, color: INK, textAlign: 'center' },
  bigScore: { fontFamily: font.headingSemibold, fontSize: 44, color: INK },
  soft: { color: SOFT, fontSize: 14, textAlign: 'center' },
  softSmall: { color: SOFT, fontSize: 12, textAlign: 'center' },
  line: { color: INK, fontSize: 14, textAlign: 'center' },
  gold: { color: GOLD, fontFamily: font.headingSemibold, fontSize: 14, textAlign: 'center' },
  kicker: { fontSize: 11, letterSpacing: 1.2, color: SOFT, fontFamily: font.headingSemibold },
  cta: { backgroundColor: ORANGE, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  ctaText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
  perksCard: { backgroundColor: PAPER, borderRadius: 6, borderWidth: 1, borderColor: PAPER_EDGE, padding: 14, gap: 6 },
  cardTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: INK, marginBottom: 2 },
  perkLine: { color: INK, fontSize: 13 },
  rowBtns: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  small: { borderWidth: 1, borderColor: INK, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  smallText: { color: INK, fontSize: 13, fontFamily: font.heading },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  friendName: { flex: 1, color: INK, fontSize: 14 },
  friendScore: { color: SOFT, fontSize: 13 },
  nudge: { borderWidth: 1, borderColor: NAVY, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, minWidth: 34, alignItems: 'center' },
  nudgeText: { fontSize: 11, color: NAVY, fontFamily: font.headingSemibold },
  qTop: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10 },
  dots: { flexDirection: 'row', gap: 4, paddingHorizontal: 16, marginTop: 8 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#d8cfb6' },
  dotDone: { backgroundColor: SOFT },
  dotNow: { backgroundColor: GOLD },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginTop: 14 },
  clockTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#d8cfb6', overflow: 'hidden' },
  clockFill: { height: 8, borderRadius: 4 },
  clockNum: { width: 26, textAlign: 'right', color: INK, fontFamily: font.headingSemibold },
  qBody: { padding: 16, paddingBottom: 30 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cat: { backgroundColor: NAVY, color: '#fff', fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden', fontFamily: font.headingSemibold },
  double: { color: GOLD, fontSize: 12, fontFamily: font.headingSemibold },
  question: { fontFamily: font.headingSemibold, fontSize: 22, color: INK, marginTop: 14, lineHeight: 29 },
  choice: { backgroundColor: PAPER, borderWidth: 1.5, borderColor: PAPER_EDGE, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  choiceGone: { opacity: 0.5 },
  choicePicked: { borderColor: INK },
  choiceRight: { backgroundColor: GREEN, borderColor: GREEN },
  choiceWrong: { backgroundColor: RED, borderColor: RED },
  choiceText: { flex: 1, color: INK, fontSize: 16, fontFamily: font.heading },
  pct: { color: SOFT, fontSize: 12 },
  reveal: { marginTop: 16, gap: 6 },
  verdict: { fontFamily: font.headingSemibold, fontSize: 18 },
  fact: { color: INK, fontSize: 14, lineHeight: 20 },
  source: { color: SOFT, fontSize: 11 },
  friendsLine: { color: SOFT, fontSize: 12 },
  bottom: { padding: 16, paddingTop: 6 },
  perkRow: { flexDirection: 'row', gap: 10 },
  perk: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  perkTitle: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14 },
  perkSub: { color: 'rgba(255,255,255,0.85)', fontSize: 11 },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 16 },
  tab: { flex: 1, borderWidth: 1, borderColor: INK, borderRadius: 16, paddingVertical: 7, alignItems: 'center' },
  tabOn: { backgroundColor: NAVY, borderColor: NAVY },
  tabText: { fontSize: 12, color: INK, fontFamily: font.heading },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: PAPER, borderRadius: 8, padding: 10 },
  boardMe: { borderWidth: 1.5, borderColor: GOLD },
  boardPlace: { width: 26, color: INK, fontFamily: font.headingSemibold },
  reviewCard: { backgroundColor: PAPER, borderRadius: 8, borderWidth: 1, borderColor: PAPER_EDGE, padding: 14, gap: 5 },
  reviewQ: { fontFamily: font.headingSemibold, fontSize: 15, color: INK },
  reviewA: { fontSize: 14, fontFamily: font.heading },
  reportBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 4 },
});
