import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { CheckIcon, ShareNetworkIcon } from 'phosphor-react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { HoundArt } from '../kennel/HoundArt';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { bonesForHours, multText, multiplied, nextStreakBonus, streakMult, streakStops, type FastingConfig, type StreakStop } from './fasting';
import type { MyFasting, MyStreakExtra, StreakMoment } from './fastingApi';

// Fasting streaks you can see coming (0415; Steve, Dec 2026: "We need to add
// ways to collect bones For fasting based on streaks. I think we do but is it
// obvious"; the "Fasting streaks" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
//   StreakLadderCard   under the clock while you fast, at the top between
//                      fasts: the stops around your streak, the next lit
//   StreakLadderList   the whole ladder and the multiplier (the "All" sheet)
//   StreakMomentModal  a milestone reached, once
//   StreakPill         under Your day's Fasting ring on Today

const GOLD = '#f3b33d';

// "Tue": the day a free miss covered.
function weekdayOf(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString([], { weekday: 'long' });
}

// The ladder's window: the last stop passed and the next four.
function windowStops(stops: StreakStop[], streak: number): StreakStop[] {
  const next = stops.findIndex((s) => s.day > streak);
  if (next < 0) return stops.slice(-5);
  const from = Math.max(0, Math.min(next - 1, stops.length - 5));
  return stops.slice(from, from + 5);
}

export function StreakLadderCard({
  me,
  extra,
  fasting,
  onAll,
  onShare,
}: {
  me: MyFasting;
  extra: MyStreakExtra | null;
  // On a fast now: "Finish today's fast..."; between fasts: "Start a fast...".
  fasting: boolean;
  onAll: () => void;
  // Opens Hound's share card for the last stop passed.
  onShare?: (c: ShareContent) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = me.config;
  const streak = me.numbers.streak;
  const stops = streakStops(c, streak);
  const shown = windowStops(stops, streak);
  const next = nextStreakBonus(streak, c);
  const mult = streakMult(streak, c);
  const nextMult = streak < 7 && (c.mult7 ?? 100) > 100 ? { at: 7, pct: c.mult7! } : streak < 30 && (c.mult30 ?? 100) > 100 ? { at: 30, pct: c.mult30! } : null;
  const sub =
    streak === 0
      ? fasting
        ? 'Finish this fast to start one'
        : 'Fast today to start one'
      : fasting
        ? `Finish this fast to keep it going`
        : `Fast today to keep it going`;
  const left = next ? next.at - streak : 0;
  // The last stop passed: shareable any time, not only from its one-time pop-up.
  const passed = [...stops].reverse().find((s) => s.day <= streak) ?? null;
  return (
    <View style={styles.card}>
      <Pressable onPress={onAll} style={styles.head} accessibilityRole="button" accessibilityLabel={`Your streak: ${streak} days. See every milestone`}>
        <Text style={{ fontSize: 22 }}>🔥</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            {streak > 0 ? `${streak}-day streak` : 'Start a streak'}
            {mult > 100 ? <Text style={[styles.title, { color: colors.green }]}>{`  ${multText(mult)} Bones`}</Text> : null}
          </Text>
          <Text style={styles.small}>{sub}</Text>
        </View>
        {passed && onShare && (
          <Pressable
            onPress={() => onShare(fastingShare(streak, passed.bones, mult))}
            hitSlop={8}
            style={[styles.sharePill, { backgroundColor: withAlpha(GOLD, 0.22) }]}
            accessibilityRole="button"
            accessibilityLabel={`Share your ${streak}-day streak`}
          >
            <ShareNetworkIcon size={15} color={colors.amber} weight="bold" />
            <Text style={[styles.sharePillText, { color: colors.amber }]}>Share</Text>
          </Pressable>
        )}
        <Text style={styles.link}>All ›</Text>
      </Pressable>
      <View style={styles.ladder}>
        {shown.map((s, i) => {
          const done = s.day <= streak;
          const isNext = !done && (i === 0 || shown[i - 1].day <= streak);
          const after = shown[i + 1];
          // The line to the next stop fills as far as the streak has got.
          const fill = !after ? 0 : streak >= after.day ? 1 : done ? (streak - s.day) / (after.day - s.day) : 0;
          return (
            <View key={s.day} style={styles.stop}>
              {after && (
                <View style={[styles.line, { backgroundColor: withAlpha(colors.text, 0.12) }]}>
                  <View style={{ width: `${Math.max(0, Math.min(1, fill)) * 100}%`, height: '100%', backgroundColor: GOLD }} />
                </View>
              )}
              <View
                style={[
                  styles.dot,
                  done && { backgroundColor: GOLD, borderColor: GOLD },
                  isNext && [styles.dotNext, { borderColor: GOLD, backgroundColor: withAlpha(GOLD, 0.15) }],
                  !done && !isNext && { borderColor: withAlpha(colors.text, 0.18), backgroundColor: colors.surface },
                ]}
              >
                {done ? (
                  <CheckIcon size={15} color="#3a2600" weight="bold" />
                ) : (
                  <Text style={[styles.dotText, { color: isNext ? '#8a5a00' : withAlpha(colors.text, 0.5) }]}>{isNext ? '🦴' : s.day}</Text>
                )}
                {s.isNew && !done && (
                  // Just above the dot, centred and on one line, so it never
                  // covers the number (Steve's screenshots, Dec 2026: with large
                  // text it wrapped to "NE / W" over the 50 and the 75, then sat
                  // over the top of the 21).
                  <View style={styles.newWrap} pointerEvents="none">
                    <View style={[styles.newTag, { backgroundColor: colors.green }]}>
                      <Text style={styles.newText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                        NEW
                      </Text>
                    </View>
                  </View>
                )}
              </View>
              <Text style={[styles.stopDay, isNext && { color: colors.text }]}>{s.day}d</Text>
              <Text style={[styles.stopBones, { color: isNext ? colors.amber : withAlpha(colors.text, 0.5) }, isNext && { fontFamily: font.headingSemibold }]}>
                +{s.bones.toLocaleString()}
              </Text>
            </View>
          );
        })}
      </View>
      {next && (
        <View style={[styles.tip, { backgroundColor: withAlpha(GOLD, 0.14) }]}>
          <Text style={styles.body}>
            <Text style={styles.strong}>
              {left} more {left === 1 ? 'day' : 'days'}
            </Text>{' '}
            for the {next.at}-day bonus: <Text style={[styles.strong, { color: colors.amber }]}>+{next.bones.toLocaleString()} Bones</Text>
            {nextMult && nextMult.at <= next.at ? `, and from day ${nextMult.at} every fast pays ${multText(nextMult.pct)}` : ''}.
          </Text>
        </View>
      )}
      {extra?.freezeDay && streak > 0 && (
        <Text style={styles.small}>Your free miss this week covered {weekdayOf(extra.freezeDay)}, so the streak held.</Text>
      )}
    </View>
  );
}

// The day's fast Bones, with the streak's multiplier: "Today's fast: 23 Bones
// at 16 h (15 × 1.5)".
export function FastBonesLine({ me, goalHours }: { me: MyFasting; goalHours: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const h = Math.min(Math.max(goalHours, 12), 20);
  const base = bonesForHours(h, me.config);
  const mult = streakMult(me.numbers.streak, me.config);
  const pay = multiplied(base, mult);
  return (
    <View style={[styles.card, styles.row]}>
      <View style={[styles.bonesIcon, { backgroundColor: withAlpha(GOLD, 0.2) }]}>
        <Text style={{ fontSize: 16 }}>🦴</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong}>{me.paidToday ? 'Today’s fast Bones are earned' : `Today’s fast: ${pay} Bones at ${h} h`}</Text>
        <Text style={styles.small}>
          {me.paidToday
            ? 'They’re once a day. Keep the streak for its bonuses.'
            : mult > 100
              ? `${base} × ${mult / 100} for your streak`
              : (me.config.mult7 ?? 100) > 100
                ? `20 h pays ${bonesForHours(20, me.config)} · from day 7, ${multText(me.config.mult7!)}`
                : `20 h pays ${bonesForHours(20, me.config)}`}
        </Text>
      </View>
      {!me.paidToday && <Text style={[styles.title, { color: colors.amber }]}>+{pay}</Text>}
    </View>
  );
}

// The streak in one line (Steve, Jan 2027, FP1-5 on the design canvas: the
// ladder took a quarter of the Fasting page): the days and the multiplier, a
// bar to the next stop with what it pays, and while you fast what this fast
// pays. The whole ladder, its NEW stops and Share are in All (StreakLadderList).
export function StreakLine({
  me,
  extra,
  goalHours,
  onAll,
}: {
  me: MyFasting;
  extra: MyStreakExtra | null;
  // On a fast now: this fast's Bones on the right.
  goalHours?: number;
  onAll: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = me.config;
  const streak = me.numbers.streak;
  const stops = streakStops(c, streak);
  const next = nextStreakBonus(streak, c);
  const mult = streakMult(streak, c);
  const prev = [...stops].reverse().find((s) => s.day <= streak)?.day ?? 0;
  const fill = next ? Math.max(0, Math.min(1, (streak - prev) / Math.max(1, next.at - prev))) : 1;
  const left = next ? next.at - streak : 0;
  let pay: number | null = null;
  if (goalHours != null && !me.paidToday) {
    const h = Math.min(Math.max(goalHours, 12), 20);
    pay = multiplied(bonesForHours(h, c), mult);
  }
  return (
    <Pressable
      onPress={onAll}
      style={[styles.card, styles.row, { gap: 10 }]}
      accessibilityRole="button"
      accessibilityLabel={`${streak > 0 ? `${streak}-day streak` : 'No streak yet'}${next ? `. ${left} more days for ${next.bones} Bones` : ''}. See every milestone`}
    >
      <Text style={[{ fontSize: 22 }, streak === 0 && { opacity: 0.45 }]}>🔥</Text>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>
          <Text style={styles.strong}>
            {streak > 0 ? `${streak} ${streak === 1 ? 'day' : 'days'}` : 'Start a streak'}
            {mult > 100 ? <Text style={[styles.strong, { color: colors.green }]}>{`  ${multText(mult)} Bones`}</Text> : null}
          </Text>
          {goalHours != null ? (
            <Text style={styles.small}>
              {pay != null ? 'This fast: ' : 'Today’s Bones '}
              <Text style={[styles.strong, { color: colors.amber }]}>{pay != null ? `+${pay}` : '✓'}</Text>
            </Text>
          ) : (
            <Text style={styles.link}>All ›</Text>
          )}
        </View>
        {next && (
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.1) }}>
              <View style={{ width: `${fill * 100}%`, height: '100%', backgroundColor: GOLD }} />
            </View>
            <Text style={[styles.small, { color: colors.amber, fontFamily: font.headingSemibold }]} numberOfLines={1}>
              🦴 {next.at}d +{next.bones.toLocaleString()} · {left} {left === 1 ? 'day' : 'days'}
            </Text>
          </View>
        )}
        {extra?.freezeDay && streak > 0 && (
          <Text style={styles.small} numberOfLines={2}>
            Your free miss covered {weekdayOf(extra.freezeDay)}, so it held.
          </Text>
        )}
      </View>
    </Pressable>
  );
}

// Every milestone and the multiplier, for the "All" sheet.
export function StreakLadderList({ me, extra, onShare }: { me: MyFasting; extra: MyStreakExtra | null; onShare?: (c: ShareContent) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = me.config;
  const streak = me.numbers.streak;
  const stops = streakStops(c, streak);
  const hasEvery = (c.streakEvery ?? 0) > 0;
  const tiers: { label: string; pct: number; on: boolean }[] = [
    { label: 'Days 1-6', pct: 100, on: streak < 7 },
    ...((c.mult7 ?? 100) > 100 ? [{ label: 'Day 7 on', pct: c.mult7!, on: streak >= 7 && streak < 30 }] : []),
    ...((c.mult30 ?? 100) > 100 ? [{ label: 'Day 30 on', pct: c.mult30!, on: streak >= 30 }] : []),
  ];
  const base16 = bonesForHours(16, c);
  const passedStop = [...stops].reverse().find((s) => s.day <= streak) ?? null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.small}>
        {streak > 0 ? `${streak} days now` : 'No streak yet'} · longest {me.numbers.bestStreak}. Any fast of 12 h or more counts for every day it covers.
      </Text>
      {onShare && passedStop && (
        <Button
          label={`Share my ${streak}-day streak`}
          block
          icon={<ShareNetworkIcon size={16} color={colors.text} />}
          onPress={() => onShare(fastingShare(streak, passedStop.bones, streakMult(streak, c)))}
        />
      )}
      <View style={[styles.card, { gap: 0 }]}>
        <Text style={styles.label}>MILESTONES</Text>
        {stops
          .filter((s) => s.day <= 100 || s.day <= Math.max(streak, 100) + 30)
          .map((s, i, arr) => {
            const done = s.day <= streak;
            const isNext = !done && (i === 0 || arr[i - 1].day <= streak);
            const when = extra?.reached[s.day];
            return (
              <View key={s.day} style={[styles.listRow, { borderBottomColor: withAlpha(colors.text, 0.08) }]}>
                <View
                  style={[
                    styles.listDot,
                    done || isNext ? { borderColor: GOLD, backgroundColor: done ? GOLD : withAlpha(GOLD, 0.15) } : { borderColor: withAlpha(colors.text, 0.15) },
                  ]}
                >
                  {done ? <CheckIcon size={13} color="#3a2600" weight="bold" /> : <Text style={[styles.dotText, { color: '#8a5a00' }]}>{isNext ? '🦴' : ''}</Text>}
                </View>
                <Text style={[styles.strong, { width: 64 }]}>Day {s.day}</Text>
                <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                  {done && when
                    ? `Earned ${new Date(when).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
                    : isNext
                      ? `${s.day - streak} ${s.day - streak === 1 ? 'day' : 'days'} to go`
                      : ''}
                  {s.isNew && !done ? '  ✨ New' : ''}
                </Text>
                <Text style={[styles.strong, { color: done ? withAlpha(colors.text, 0.4) : colors.amber }]}>+{s.bones.toLocaleString()}</Text>
              </View>
            );
          })}
        {hasEvery && (
          <View style={[styles.listRow, { borderBottomWidth: 0 }]}>
            <View style={[styles.listDot, { borderColor: withAlpha(colors.text, 0.2), borderStyle: 'dashed' }]}>
              <Text style={styles.dotText}>∞</Text>
            </View>
            <Text style={[styles.strong, { width: 64 }]}>Then</Text>
            <Text style={[styles.small, { flex: 1 }]}>every 30 days after 100</Text>
            <Text style={[styles.strong, { color: colors.amber }]}>+{(c.streakEvery ?? 0).toLocaleString()}</Text>
          </View>
        )}
      </View>
      {tiers.length > 1 && (
        <View style={styles.card}>
          <Text style={styles.label}>EVERY FAST PAYS MORE</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {tiers.map((t) => (
              <View
                key={t.label}
                style={[
                  styles.tier,
                  { backgroundColor: t.on ? withAlpha(colors.green, 0.15) : withAlpha(colors.text, 0.05), borderColor: t.on ? colors.green : 'transparent' },
                ]}
              >
                <Text style={[styles.tierBig, { color: t.on ? colors.green : colors.text }]}>{multText(t.pct)}</Text>
                <Text style={styles.small}>{t.label}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.small}>
            A 16 h fast: {base16} Bones{tiers.slice(1).map((t) => `, ${multiplied(base16, t.pct)} from ${t.label.replace(' on', '').toLowerCase()}`).join('')}. Rest days and one free miss a week don’t break it.
          </Text>
        </View>
      )}
    </View>
  );
}

// A milestone reached: shown once, over Fasting.
export function StreakMomentModal({ moment, onClose, onShare }: { moment: StreakMoment; onClose: () => void; onShare: () => void }) {
  const { colors } = useTheme();
  // The share card opens inside this pop-up (a second modal beside it can't
  // show on iPhone while this one is up), and closing it closes both.
  const [sharing, setSharing] = useState(false);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const title = moment.streak === 7 ? 'A week of fasting!' : moment.streak === 30 ? 'A month of fasting!' : `${moment.streak} days in a row!`;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={[styles.moment, { backgroundColor: colors.surface }]}>
          <View style={[styles.momentArt, { backgroundColor: withAlpha(GOLD, 0.25) }]}>
            <HoundArt rank="pup" mood="happy" size={96} animate={false} variant="avatar" />
            <Text style={styles.momentFire}>🔥</Text>
          </View>
          <Text style={[styles.kicker, { color: colors.amber }]}>{moment.streak}-DAY STREAK</Text>
          <Text style={styles.momentTitle}>{title}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
            <View style={[styles.momentBox, { backgroundColor: withAlpha(GOLD, 0.16) }]}>
              <Text style={[styles.momentBig, { color: colors.amber }]}>+{moment.bones.toLocaleString()}</Text>
              <Text style={styles.small}>Bones</Text>
            </View>
            {moment.mult > 100 && (
              <View style={[styles.momentBox, { backgroundColor: withAlpha(colors.green, 0.15) }]}>
                <Text style={[styles.momentBig, { color: colors.green }]}>{multText(moment.mult)}</Text>
                <Text style={styles.small}>on every fast now</Text>
              </View>
            )}
          </View>
          {moment.next && (
            <Text style={[styles.body, { textAlign: 'center' }]}>
              Next: <Text style={styles.strong}>{moment.next.day} days</Text> for +{moment.next.bones.toLocaleString()}.
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
            <View style={{ flex: 1 }}>
              <Button
                label="Share"
                block
                icon={<ShareNetworkIcon size={16} color={colors.text} />}
                onPress={() => {
                  onShare();
                  setSharing(true);
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Nice!" variant="primary" block onPress={onClose} />
            </View>
          </View>
        </View>
      </View>
      {sharing && (
        <ShareSheet
          content={fastingShare(moment.streak, moment.bones, moment.mult)}
          onClose={() => {
            setSharing(false);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

// A streak milestone as Hound's share card (the picture, with your hound).
export function fastingShare(streak: number, bones: number, mult = 100): ShareContent {
  return {
    kind: 'fasting',
    streak,
    bones,
    mult,
    line: `🌙 ${streak} days of fasting in a row on Hound. +${bones.toLocaleString()} Bones${mult > 100 ? ` and ${multText(mult)} on every fast now` : ''}.`,
  };
}

// A fast just ended, from its result (Steve, Jan 2027: "share workouts, fasts,
// streaks"): Stats first, with the fast, the streak and the longest.
export function fastShare(r: {
  hours: number;
  goalHours: number;
  onPlan: boolean;
  plan: string;
  longest: number;
  newLongest: boolean;
  streak: number;
  bones: number;
  mult?: number | null;
}): ShareContent {
  const h = Math.floor(r.hours);
  const m = Math.round((r.hours - h) * 60);
  const clock = m === 60 ? `${h + 1}:00` : `${h}:${String(m).padStart(2, '0')}`;
  return {
    kind: 'fasting',
    streak: r.streak,
    bones: r.bones,
    mult: r.mult ?? 100,
    fast: { hours: r.hours, goalHours: r.goalHours, onPlan: r.onPlan, plan: r.plan, longest: r.longest, newLongest: r.newLongest },
    line: `${clock} fast on Hound${r.onPlan ? ` (${r.plan} done)` : ''}${r.streak >= 2 ? ` · 🌙 ${r.streak} days in a row` : ''}.`,
  };
}

// Today: "🔥 5 · 2 to +100" under Your day's Fasting ring, from a 2-day streak.
export function streakPillText(streak: number, c: FastingConfig): string | null {
  if (streak < 2) return null;
  const next = nextStreakBonus(streak, c);
  // A moon, not a flame: the top bar's flame is the Hound streak (0458).
  return next ? `🌙 ${streak} · ${next.at - streak} to +${next.bones.toLocaleString()}` : `🌙 ${streak}`;
}

export function StreakPill({ text, onPress }: { text: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Fasting streak: ${text.replace('🔥', '')}. See the milestones`}
      style={{
        marginTop: 4,
        alignSelf: 'center',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: GOLD,
        backgroundColor: withAlpha(GOLD, 0.16),
      }}
    >
      <Text style={{ fontSize: 11, fontFamily: font.headingSemibold, color: colors.text }} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, backgroundColor: colors.surface, padding: 12, gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sharePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
    sharePillText: { fontSize: 14, fontFamily: font.headingSemibold },
    title: { fontSize: 15.5, color: colors.text, fontFamily: font.headingSemibold },
    strong: { fontSize: 14, color: colors.text, fontFamily: font.headingSemibold },
    body: { fontSize: 13.5, lineHeight: 19, color: colors.text, fontFamily: font.body },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.62), fontFamily: font.body },
    label: { fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold, marginBottom: 4 },
    link: { fontSize: 13, color: colors.accentActive, fontFamily: font.headingSemibold },
    ladder: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 18 },
    stop: { flex: 1, alignItems: 'center', gap: 3 },
    // From the edge of one dot to the edge of the next.
    line: { position: 'absolute', top: 16, left: '50%', right: '-50%', marginLeft: 17, marginRight: 17, height: 3, overflow: 'hidden' },
    dot: { width: 30, height: 30, marginTop: 2, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    dotNext: { width: 34, height: 34, marginTop: 0, borderRadius: 17 },
    dotText: { fontSize: 12, fontFamily: font.headingSemibold },
    newWrap: { position: 'absolute', bottom: '100%', marginBottom: 3, left: -14, right: -14, alignItems: 'center' },
    newTag: { borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1 },
    newText: { fontSize: 8, color: '#fff', fontFamily: font.headingSemibold, letterSpacing: 0.3 },
    stopDay: { fontSize: 11.5, color: withAlpha(colors.text, 0.7), fontFamily: font.headingSemibold },
    stopBones: { fontSize: 11, fontFamily: font.body },
    tip: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
    bonesIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth },
    listDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    tier: { flex: 1, borderRadius: 12, borderWidth: 1.5, paddingVertical: 8, alignItems: 'center' },
    tierBig: { fontSize: 20, fontFamily: font.headingSemibold },
    scrim: { flex: 1, backgroundColor: 'rgba(10,12,20,0.6)', alignItems: 'center', justifyContent: 'center', padding: 22 },
    moment: { width: '100%', maxWidth: 360, borderRadius: 24, padding: 18, alignItems: 'center', gap: 10 },
    momentArt: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
    momentFire: { position: 'absolute', top: -4, right: -2, fontSize: 32 },
    kicker: { fontSize: 12, letterSpacing: 1, fontFamily: font.headingSemibold },
    momentTitle: { fontSize: 24, lineHeight: 29, color: colors.text, fontFamily: font.headingSemibold, textAlign: 'center' },
    momentBox: { flex: 1, borderRadius: 14, padding: 10, alignItems: 'center' },
    momentBig: { fontSize: 24, fontFamily: font.headingSemibold },
  });
}
