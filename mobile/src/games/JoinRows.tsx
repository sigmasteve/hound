import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BellRingingIcon, EnvelopeOpenIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import { sectionCard, sectionColor } from '../home/sections';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { ClubBadge } from '../clubs/clubLook';
import type { ClubWaiting } from '../clubs/clubsApi';
import type { ChallengeInvite } from '../challenges/types';
import {
  declineClubGame,
  declineInvite,
  joinClubGame,
  joinInvite,
  loadJoinable,
  noteJoin,
  onJoinableChanged,
  peekJoinable,
  type Joinable,
  type JoinPlace,
} from './joinable';

// The orange of every button that acts (Play, Join): Today's section colours
// keep their own, orange is "do this now".
export const ACT_ORANGE = '#f08a24';

const kindName = (k: string) => CHALLENGE_TYPES.find((t) => t.id === k)?.name ?? k;

// One thing waiting on you: its picture, two lines, and its one button.
// Holding it offers the other answer (Decline, Not now). With onDismiss, an ✕
// beside the button gives that answer in one tap (Steve, Dec 2026: "we should
// add an 'x' or some indicator to close it out").
export function ActRow({
  icon,
  title,
  sub,
  label,
  busy,
  onPress,
  onHold,
  onDismiss,
  dismissLabel,
  first,
  quiet,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string | null;
  label: string;
  busy?: boolean;
  onPress: () => void;
  onHold?: () => void;
  onDismiss?: () => void;
  // What the ✕ does, for screen readers: "Decline", "Not for me", "Not now".
  dismissLabel?: string;
  first?: boolean;
  // A softer button (Accept a friend: not a game).
  quiet?: boolean;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      onLongPress={onHold}
      delayLongPress={350}
      style={[s.row, !first && s.divider]}
      accessibilityHint={onHold ? 'Hold to decline' : undefined}
    >
      {icon}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={s.title} numberOfLines={2}>
          {title}
        </Text>
        {!!sub && (
          <Text style={s.sub} numberOfLines={1}>
            {sub}
          </Text>
        )}
      </View>
      <Pressable
        onPress={onPress}
        disabled={busy}
        hitSlop={6}
        style={[s.btn, quiet ? s.btnQuiet : s.btnSolid]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${title}`}
      >
        {busy ? (
          <ActivityIndicator size="small" color={quiet ? colors.text : '#1d1405'} />
        ) : (
          <Text style={[s.btnText, { color: quiet ? colors.text : '#1d1405' }]}>{label}</Text>
        )}
      </Pressable>
      {onDismiss && (
        <Pressable
          onPress={onDismiss}
          disabled={busy}
          hitSlop={8}
          style={s.x}
          accessibilityRole="button"
          accessibilityLabel={`${dismissLabel ?? 'Dismiss'}: ${title}`}
        >
          <XIcon size={15} color={withAlpha(colors.text, 0.55)} weight="bold" />
        </Pressable>
      )}
    </Pressable>
  );
}

// A game's icon in a rounded square, or the club's badge.
export function GameIconBox({ kind }: { kind: string }) {
  const { colors } = useTheme();
  const Icon = kindIcon(kind as never);
  return (
    <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) }}>
      <Icon size={20} color={colors.text} weight="fill" />
    </View>
  );
}

export function inviteRowText(i: ChallengeInvite): { title: string; sub: string } {
  // The game's name only when the challenge isn't already called that.
  const kind = kindName(i.challengeKind);
  const sub = [kind.toLowerCase() === i.challengeName.toLowerCase() ? null : kind, `${i.durationDays} days`].filter(Boolean).join(' · ');
  return { title: `${i.inviterName} invited you to ${i.challengeName}`, sub };
}

export function clubRowText(w: ClubWaiting): { title: string; sub: string } {
  return {
    title: `New in ${w.clubName}: ${w.challengeName}`,
    sub: [w.postedBy ? `${w.postedBy} started it` : null, `${w.players} in`].filter(Boolean).join(' · '),
  };
}

// What you could join, kept fresh and shared with the tab bar's count.
export function useJoinable(): { j: Joinable | null; reload: () => void } {
  const [j, setJ] = useState<Joinable | null>(peekJoinable());
  useEffect(() => onJoinableChanged(setJ), []);
  const reload = useCallback(() => {
    loadJoinable({ fresh: true }).catch(() => {});
  }, []);
  useFocusEffect(reload);
  return { j, reload };
}

// The invites and club games as rows, each with Join, and a ✕ that declines at
// once: here (Games → Join, Playing's Invited, the clubs' strip) answering is
// intentional (Steve, Dec 2026), unlike Today's Needs you, whose ✕ only hides.
// Holding a row asks first. `only: 'club'` for the club strip on Together.
// Joining opens it.
export function JoinableRows({
  place,
  j,
  only,
  onOpen,
}: {
  place: JoinPlace;
  j: Joinable;
  only?: 'club';
  onOpen: (challengeId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<void>, open: boolean, what: string) => {
    setBusy(id);
    try {
      await fn();
      if (open) onOpen(id);
    } catch (e) {
      Alert.alert(what, e instanceof Error ? e.message : 'Try again.');
      loadJoinable({ fresh: true }).catch(() => {});
    } finally {
      setBusy(null);
    }
  };
  const askDecline = (name: string, fn: () => Promise<void>, id: string) =>
    Alert.alert(name, 'Not for you? It leaves your list, and the count on Games.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => void run(id, fn, false, 'Couldn’t decline') },
    ]);
  const invites = only === 'club' ? [] : j.invites;
  let n = 0;
  return (
    <>
      {invites.map((i) => {
        const t = inviteRowText(i);
        return (
          <ActRow
            key={`i-${i.id}`}
            first={n++ === 0}
            icon={<GameIconBox kind={i.challengeKind} />}
            title={t.title}
            sub={t.sub}
            label="Join"
            busy={busy === i.challengeId}
            onPress={() => void run(i.challengeId, () => joinInvite(i, place), true, 'Couldn’t join')}
            onHold={() => askDecline(i.challengeName, () => declineInvite(i, place), i.challengeId)}
            onDismiss={() => void run(i.challengeId, () => declineInvite(i, place), false, 'Couldn’t decline')}
            dismissLabel="Decline"
          />
        );
      })}
      {j.club.map((w) => {
        const t = clubRowText(w);
        return (
          <ActRow
            key={`c-${w.challengeId}`}
            first={n++ === 0}
            icon={<ClubBadge sport={w.clubSport} color={w.clubColor} size={40} games={[w.kind]} />}
            title={t.title}
            sub={t.sub}
            label="Join"
            busy={busy === w.challengeId}
            onPress={() => void run(w.challengeId, () => joinClubGame(w, place), true, 'Couldn’t join')}
            onHold={() => askDecline(w.challengeName, () => declineClubGame(w, place), w.challengeId)}
            onDismiss={() => void run(w.challengeId, () => declineClubGame(w, place), false, 'Couldn’t decline')}
            dismissLabel="Not for me"
          />
        );
      })}
    </>
  );
}

// The Games tab's Invited card, first on Playing, and Together → Clubs' strip
// of games to join in your clubs. Counts as seen once a day a place.
export function InvitedCard({
  place,
  j,
  only,
  title,
  onOpen,
  style,
}: {
  place: JoinPlace;
  j: Joinable | null;
  only?: 'club';
  title: string;
  onOpen: (challengeId: string) => void;
  style?: ViewStyle;
}) {
  const { colors, mode } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const count = j ? (only === 'club' ? 0 : j.invites.length) + j.club.length : 0;
  useEffect(() => {
    if (count > 0) noteSeenOnce(place);
  }, [count > 0, place]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!j || count === 0) return null;
  // Games' purple, like Today's Needs you; the Join buttons stay orange.
  const tint = sectionColor('games', mode);
  return (
    <View style={[s.card, sectionCard('games', colors, mode), style]}>
      <View style={s.head}>
        <View style={[s.chip, { backgroundColor: withAlpha(tint, 0.18) }]}>
          {only === 'club' ? <BellRingingIcon size={13} color={tint} weight="fill" /> : <EnvelopeOpenIcon size={13} color={tint} weight="fill" />}
        </View>
        <Text style={[s.kicker, { color: tint }]}>
          {title.toUpperCase()} · {count}
        </Text>
      </View>
      <JoinableRows place={place} j={j} only={only} onOpen={onOpen} />
      <Text style={s.hint}>✕ to decline</Text>
    </View>
  );
}

const seenOn = new Map<string, string>();
function noteSeenOnce(place: JoinPlace) {
  const day = new Date().toDateString();
  if (seenOn.get(place) === day) return;
  seenOn.set(place, day);
  noteJoin(place, 'seen');
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 2 },
    chip: { width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    kicker: { fontSize: 12, letterSpacing: 0.8, fontFamily: font.heading },
    hint: { fontSize: 11.5, color: withAlpha(colors.text, 0.5), paddingTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    title: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    btn: { minWidth: 64, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    btnSolid: { backgroundColor: ACT_ORANGE },
    btnQuiet: { borderWidth: 1, borderColor: colors.divider },
    btnText: { fontSize: 13.5, fontFamily: font.heading },
    x: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginLeft: -2 },
  });
}
