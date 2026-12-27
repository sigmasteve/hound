import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PawPrintIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Avatar } from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { RouteMap } from '../record/RouteMap';
import { useRouteHound } from '../record/RecordingCard';
import { feedAction, type FeedItem } from '../friends/activityFeed';
import { EXERCISES } from '../reps/repCount';
import { distanceUnit, fmtDist, toUnit, unitShort } from '../units/distance';
import { agoText, paceText, type Cheers, type FeedEntry, type FeedEventItem, type FeedRecording, type FeedReps, type RouteKind, type SocialPerson } from './socialApi';

// The Friends feed's pieces (0433; Steve, Dec 2026: "The activity isn't
// obvious ... I think we should also be able to see friends workouts
// recorded in Hound"; Fr1 on the design canvas): a recording with its
// route and numbers, a set of reps, and the older feed's wins and records
// as one line each, every one with a cheer and comments.

export const ACT_ORANGE = '#f08a24';

export const VERB: Record<RouteKind, string> = { walk: 'walked', run: 'ran', hike: 'hiked', ride: 'rode' };
export const NOUN: Record<RouteKind, string> = { walk: 'walk', run: 'run', hike: 'hike', ride: 'ride' };

// "12.1k", "940", "—" for nothing yet.
export function fmtK(n: number): string {
  if (!n || n <= 0) return '—';
  if (n < 1000) return String(Math.round(n));
  if (n < 100_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(n / 1000)}k`;
}

// "1:18:10" or "42:05" from minutes.
export function timeText(minutes: number | null): string {
  if (minutes == null || !(minutes > 0)) return '—';
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

// The numbers under a recording: distance, pace (speed for a ride) and
// time, plus the climb and steps where asked.
export function recordingStats(r: FeedRecording, full = false): { v: string; l: string }[] {
  const u = distanceUnit();
  const out: { v: string; l: string }[] = [{ v: toUnit(r.distanceMi, u).toFixed(1), l: u === 'km' ? 'km' : 'mi' }];
  if (r.activity === 'ride') {
    if (r.minutes && r.minutes > 0 && r.distanceMi > 0.05) out.push({ v: (toUnit(r.distanceMi, u) / (r.minutes / 60)).toFixed(1), l: u === 'km' ? 'km/h' : 'mph' });
  } else if (r.paceS) {
    out.push({ v: paceText(r.paceS, u === 'mi'), l: `/${unitShort(u)}` });
  }
  out.push({ v: timeText(r.minutes), l: 'time' });
  if (full) {
    if (r.climbFt != null && r.climbFt > 0) out.push(u === 'km' ? { v: String(Math.round(r.climbFt * 0.3048)), l: 'm climb' } : { v: String(Math.round(r.climbFt)), l: 'ft climb' });
    if (r.activity !== 'ride' && r.steps != null && r.steps > 0) out.push({ v: r.steps.toLocaleString('en-US'), l: 'steps' });
  }
  return out;
}

// "squats", "push-ups"; "reps" for a session of several.
export function exerciseWord(r: FeedReps): string {
  if (r.exercises > 1 || !r.exercise) return 'reps';
  const x = r.exercise.toLowerCase();
  const e = EXERCISES.find((ex) => ex.id === x || ex.name.toLowerCase() === x);
  return (e?.name ?? r.exercise).toLowerCase();
}

// One row on screen for an older event; several badges the same friend
// unlocked the same day fold into one line, like the old feed's groupFeed.
export interface FeedEventRow extends FeedEventItem {
  badges: string[];
}
export type FeedRow = FeedRecording | FeedReps | FeedEventRow;

export function groupSocialFeed(entries: FeedEntry[]): FeedRow[] {
  const out: FeedRow[] = [];
  const groups = new Map<string, FeedEventRow>();
  for (const e of entries) {
    if (e.kind === 'recording' || e.kind === 'reps') {
      out.push(e);
      continue;
    }
    if (e.kind === 'achievement') {
      const key = `${e.user.id}|${new Date(e.at).toDateString()}`;
      const g = groups.get(key);
      if (g) {
        if (e.detail) g.badges.push(e.detail);
        continue;
      }
      const row: FeedEventRow = { ...e, badges: e.detail ? [e.detail] : [] };
      groups.set(key, row);
      out.push(row);
      continue;
    }
    out.push({ ...e, badges: e.kind === 'personal_record' && e.detail ? [e.detail] : [] });
  }
  return out;
}

// The older feed's words for an event (feedAction), without the name.
export function eventPhrase(e: FeedEventRow, labels: { hunter: string }): string {
  const item: FeedItem = {
    id: e.item,
    userId: e.user.id,
    kind: e.kind,
    occurredAt: e.at,
    name: e.user.name,
    initials: e.user.initials,
    frameId: e.user.frameId,
    backgroundId: e.user.backgroundId,
    iconId: e.user.iconId,
    badges: e.badges,
  };
  return feedAction(item, labels);
}

export function PersonAvatar({ p, size = 36 }: { p: SocialPerson; size?: number }) {
  return (
    <Avatar initials={p.initials} tint={TINT_N} size={size} fontSize={Math.round(size / 3)} frameId={p.frameId} backgroundId={p.backgroundId} iconId={p.iconId} />
  );
}

// 👏 and its count: a button on a friend's, the count alone on your own.
export function CheerButton({ c, mine, onPress, disabled }: { c: Cheers; mine: boolean; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const on = c.cheered;
  if (mine) {
    if (c.cheers === 0) return null;
    return (
      <View style={[styles.pill, styles.pillQuiet]} accessibilityLabel={`${c.cheers} cheered`}>
        <Text style={styles.pillText}>👏 {c.cheers}</Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `You cheered. ${c.cheers} cheers. Tap to take it back` : `Cheer. ${c.cheers} cheers`}
      style={({ pressed }) => [styles.pill, on ? styles.pillOn : styles.pillOff, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
    >
      <Text style={[styles.pillText, on && styles.pillTextOn]}>👏{c.cheers > 0 ? ` ${c.cheers}` : ''}</Text>
    </Pressable>
  );
}

export function CommentButton({ count, onPress, disabled }: { count: number; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${count} comments` : 'Comment'}
      style={({ pressed }) => [styles.pill, styles.pillOff, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
    >
      <Text style={styles.pillText}>💬{count > 0 ? ` ${count}` : ''}</Text>
    </Pressable>
  );
}

// "Sam, Jess + 9 cheered".
export function cheerLine(c: Cheers): string | null {
  if (c.cheers <= 0) return null;
  const names = c.cheerers.slice(0, 3);
  if (names.length === 0) return `${c.cheers} cheered`;
  const more = c.cheers - names.length;
  return `${names.join(', ')}${more > 0 ? ` + ${more}` : ''} cheered`;
}

export function RecordingFeedCard({
  r,
  onOpen,
  onCheer,
  onComment,
  showComments,
}: {
  r: FeedRecording;
  onOpen: () => void;
  onCheer: () => void;
  onComment: () => void;
  showComments: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Your hound at the end of your own route (a friend's hound isn't read).
  const hound = useRouteHound(36, r.mine);
  const who = r.mine ? 'You' : r.user.name;
  const stats = recordingStats(r);
  const line = cheerLine(r);
  return (
    <View style={styles.card}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${who} ${VERB[r.activity]} ${fmtDist(r.distanceMi)}. Open`} style={{ gap: 10 }}>
        <View style={styles.head}>
          <PersonAvatar p={r.user} />
          <View style={{ flex: 1 }}>
            <Text style={styles.line} numberOfLines={2}>
              <Text style={styles.name}>{who}</Text> {VERB[r.activity]} {fmtDist(r.distanceMi)}
            </Text>
            <View style={styles.subRow}>
              <Text style={styles.sub}>{agoText(r.at)} · </Text>
              <PawPrintIcon size={11} color={withAlpha(colors.text, 0.55)} weight="fill" />
              <Text style={styles.sub}> Recorded in Hound</Text>
            </View>
          </View>
        </View>
        {r.points.length > 1 && (
          <View style={styles.mapWrap} pointerEvents="none">
            {/* The drawing, not a live map: a feed of twenty maps is slow to scroll. */}
            <RouteMap points={r.points.map(([lat, lng]) => ({ lat, lng }))} height={140} drawing finish={r.mine ? hound : undefined} finishSize={36} />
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
      </Pressable>
      <View style={styles.actions}>
        <CheerButton c={r} mine={r.mine} onPress={onCheer} />
        {showComments && <CommentButton count={r.comments} onPress={onComment} />}
        {line && (
          <Text style={styles.cheerLine} numberOfLines={1}>
            {line}
          </Text>
        )}
      </View>
    </View>
  );
}

export function RepsFeedCard({ r, onCheer, onComment, showComments }: { r: FeedReps; onCheer: () => void; onComment: () => void; showComments: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const who = r.mine ? 'You' : r.user.name;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <PersonAvatar p={r.user} />
        <View style={{ flex: 1 }}>
          <Text style={styles.line}>
            <Text style={styles.name}>{who}</Text> counted {r.reps.toLocaleString('en-US')} {exerciseWord(r)} 🐾
          </Text>
          <Text style={styles.sub}>
            {agoText(r.at)} · Count reps{r.minutes ? ` · ${Math.round(r.minutes)} min` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <CheerButton c={r} mine={r.mine} onPress={onCheer} />
        {showComments && <CommentButton count={r.comments} onPress={onComment} />}
        {cheerLine(r) && (
          <Text style={styles.cheerLine} numberOfLines={1}>
            {cheerLine(r)}
          </Text>
        )}
      </View>
    </View>
  );
}

export function EventFeedLine({
  e,
  labels,
  onOpenPerson,
  onCheer,
  onComment,
  showComments,
  interactive = true,
}: {
  e: FeedEventRow;
  labels: { hunter: string };
  onOpenPerson?: () => void;
  onCheer: () => void;
  onComment: () => void;
  showComments: boolean;
  // The older server (before 0433) has no cheers or comments for these.
  interactive?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const who = e.mine ? 'You' : e.user.name;
  return (
    <View style={[styles.card, styles.eventCard]}>
      <Pressable style={styles.eventMain} disabled={!onOpenPerson} onPress={onOpenPerson} accessibilityRole={onOpenPerson ? 'button' : undefined}>
        <PersonAvatar p={e.user} size={32} />
        <Text style={[styles.line, { flex: 1 }]}>
          <Text style={styles.name}>{who}</Text> {eventPhrase(e, labels)}
          <Text style={styles.sub}>{`  ·  ${agoText(e.at)}`}</Text>
        </Text>
      </Pressable>
      {interactive && (
        <View style={styles.eventActions}>
          <CheerButton c={e} mine={e.mine} onPress={onCheer} />
          {showComments && <CommentButton count={e.comments} onPress={onComment} />}
        </View>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, backgroundColor: colors.surface, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.divider },
    eventCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
    eventMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    eventActions: { flexDirection: 'row', gap: 6 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    line: { fontSize: 14.5, lineHeight: 20, color: withAlpha(colors.text, 0.85) },
    name: { fontFamily: font.headingSemibold, color: colors.text },
    subRow: { flexDirection: 'row', alignItems: 'center' },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    mapWrap: { borderRadius: 12, overflow: 'hidden' },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text, fontVariant: ['tabular-nums'] },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cheerLine: { flex: 1, fontSize: 12, color: withAlpha(colors.text, 0.55), textAlign: 'right' },
    pill: { minHeight: 32, minWidth: 44, paddingHorizontal: 12, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    pillOff: { borderWidth: 1, borderColor: colors.divider },
    pillOn: { backgroundColor: withAlpha(ACT_ORANGE, 0.18), borderWidth: 1, borderColor: ACT_ORANGE },
    pillQuiet: { backgroundColor: withAlpha(colors.text, 0.05) },
    pillText: { fontSize: 13.5, fontFamily: font.heading, color: colors.text },
    pillTextOn: { color: colors.text },
  });
}
