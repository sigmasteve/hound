import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import { getClubGames, joinClubChallenge, type ClubChallenge, type ClubGames } from './clubsApi';
import { clubGameName } from './ClubGamesPicker';
import type { ChallengeKind } from '../challenges/types';
import { lockOf, noteGameLevel, useGameLevels } from '../challenges/gameLevels';
import { LockedGameSheet } from '../components/LockedGameSheet';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { loadJoinable, noteJoin } from '../games/joinable';

// "Games in the club" on a club's page (Jan 2027, the page cleanup's club
// mock; it was Our games, 0386, and Open challenges, 0185, which listed a game
// started for the club twice). One list, each game once: a new one you could
// join first (NEW, Dec 2026 Inv4, until you join or a week has passed), then
// what's running, then the club's picked games with nothing running, with
// Start. Someone not in the club sees the list without the buttons.

const DAY = 86_400_000;

type Row = {
  id: string;
  kind: ChallengeKind;
  name: string;
  startsAt: string;
  endsAt: string;
  players: number;
  clubPlayers: number | null;
  joined: boolean;
  open: boolean;
  // Posted to the club (not started for it): its poster or an organizer can
  // take it off with a long press.
  posted: ClubChallenge | null;
};

function isNew(r: Row): boolean {
  return !r.joined && r.open && Date.now() - new Date(r.startsAt).getTime() < 7 * DAY;
}

function when(r: Row): string {
  const start = new Date(r.startsAt).getTime();
  const end = new Date(r.endsAt).getTime();
  if (start > Date.now()) return `starts ${new Date(start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
  const days = Math.max(1, Math.round((end - start) / DAY));
  const day = Math.min(days, Math.floor((Date.now() - start) / DAY) + 1);
  return `Day ${day} of ${days}`;
}

export function ClubGamesCard({
  clubId,
  member,
  canEdit,
  posted,
  onStart,
  onOpenChallenge,
  onEdit,
  onTakeDown,
}: {
  clubId: string;
  member: boolean;
  canEdit: boolean;
  posted: ClubChallenge[];
  onStart: (kind?: ChallengeKind) => void;
  onOpenChallenge: (id: string) => void;
  onEdit: () => void;
  onTakeDown: (c: ClubChallenge) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [g, setG] = useState<ClubGames | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Anyone joins; starting one opens by Hound level (0421).
  const { levels: gameLevels } = useGameLevels();
  const [locked, setLocked] = useState<ChallengeKind | null>(null);
  const currencyName = useCurrencyName();
  const load = useCallback(() => {
    getClubGames(clubId)
      .then(setG)
      .catch(() => setG({ games: [], running: [], last: [] }));
  }, [clubId]);
  useFocusEffect(load);

  // Join first, then open it: a friends' game is only readable by its
  // players, so opening it first showed an error (Steve, Dec 2026; 0389).
  const join = async (id: string) => {
    setBusy(id);
    try {
      await joinClubChallenge(clubId, id);
      noteJoin('club_page', 'join');
      loadJoinable({ fresh: true }).catch(() => {});
      onOpenChallenge(id);
    } catch (e) {
      Alert.alert('Couldn’t join', e instanceof Error ? e.message : 'Try again.');
      load();
    } finally {
      setBusy(null);
    }
  };

  const { rows, idle } = useMemo(() => {
    const byId = new Map<string, Row>();
    for (const c of posted) {
      byId.set(c.id, {
        id: c.id,
        kind: c.kind,
        name: c.name,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        players: c.players,
        clubPlayers: c.clubPlayers,
        joined: c.joined,
        open: c.open,
        posted: c,
      });
    }
    for (const r of g?.running ?? []) {
      const had = byId.get(r.id);
      byId.set(r.id, had ? { ...had, joined: had.joined || r.joined, open: had.open || r.open } : { ...r, clubPlayers: null, posted: null });
    }
    const all = [...byId.values()];
    const rank = (r: Row) => (isNew(r) ? 0 : r.joined ? 1 : r.open ? 2 : 3);
    all.sort((a, b) => rank(a) - rank(b) || new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
    const runningKinds = new Set(all.map((r) => r.kind));
    return { rows: all, idle: (g?.games ?? []).filter((k) => !runningKinds.has(k)) };
  }, [posted, g]);

  if (!g) return null;
  if (rows.length === 0 && idle.length === 0 && !member) return null;

  return (
    <Card style={{ gap: 0 }} elevated={false}>
      <View style={styles.head}>
        <Text style={styles.kicker}>GAMES IN THE CLUB</Text>
        {canEdit && (
          <Pressable onPress={onEdit} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{g.games.length > 0 ? 'Edit' : 'Pick games'}</Text>
          </Pressable>
        )}
      </View>
      {rows.length === 0 && idle.length === 0 && (
        <Text style={[styles.note, { paddingTop: 8 }]}>Nothing on yet. Tap + Add a game to start one for the club.</Text>
      )}
      {rows.map((r) => {
        const Icon = kindIcon(r.kind);
        const fresh = member && isNew(r);
        const label = r.joined ? 'Play' : r.open ? 'Join' : 'Closed';
        const bits = [
          clubGameName(r.kind),
          when(r),
          r.clubPlayers != null ? `${r.clubPlayers} from the club` : `${r.players} in`,
          r.clubPlayers != null && r.players > r.clubPlayers ? `${r.players} in all` : null,
        ].filter(Boolean);
        return (
          <Pressable
            key={r.id}
            onPress={() => member && r.joined && onOpenChallenge(r.id)}
            onLongPress={r.posted ? () => onTakeDown(r.posted!) : undefined}
            style={styles.row}
          >
            <View style={[styles.icon, r.joined && styles.iconLive]}>
              <Icon size={20} color={r.joined ? '#fff' : colors.text} weight="fill" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={2}>
                  {r.name}
                </Text>
                {fresh && <Text style={styles.newTag}>NEW</Text>}
              </View>
              <Text style={styles.line}>{bits.join(' · ')}</Text>
              {/* Who's playing from the club, and who posted it (0185). */}
              {r.posted && (r.posted.faces.length > 0 || r.posted.postedBy) ? (
                <View style={styles.whoRow}>
                  {r.posted.faces.length > 0 && (
                    <View style={{ flexDirection: 'row' }}>
                      {r.posted.faces.slice(0, 5).map((f, i) => (
                        <View key={i} style={[styles.face, i > 0 && { marginLeft: -6 }]}>
                          <Avatar initials={f.initials} tint={TINT_N} size={18} fontSize={7} frameId={f.frameId} backgroundId={f.backgroundId} iconId={f.iconId} />
                        </View>
                      ))}
                    </View>
                  )}
                  {r.posted.postedBy ? (
                    <Text style={[styles.line, { flexShrink: 1 }]} numberOfLines={1}>
                      posted by {r.posted.postedByMe ? 'you' : r.posted.postedBy}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
            {member &&
              (label === 'Closed' ? (
                <Text style={styles.closed}>Closed</Text>
              ) : (
                <Pressable
                  onPress={() => (r.joined ? onOpenChallenge(r.id) : void join(r.id))}
                  disabled={busy === r.id}
                  style={({ pressed }) => [styles.btn, styles.btnHot, pressed && { opacity: 0.8 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}: ${r.name}`}
                >
                  {busy === r.id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>{label}</Text>}
                </Pressable>
              ))}
          </Pressable>
        );
      })}
      {idle.map((k) => {
        const Icon = kindIcon(k);
        const lock = lockOf(gameLevels, k);
        const label = lock ? ('level' in lock ? `Lv ${lock.level}` : 'Locked') : 'Start';
        return (
          <View key={k} style={styles.row}>
            <View style={styles.icon}>
              <Icon size={20} color={withAlpha(colors.text, 0.7)} weight="fill" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.name, { color: withAlpha(colors.text, 0.85) }]} numberOfLines={2}>
                Our game: {clubGameName(k)}
              </Text>
              <Text style={styles.line}>Nothing running</Text>
            </View>
            {member && (
              <Pressable
                onPress={() => {
                  if (lock) {
                    noteGameLevel('locked_tap', k);
                    setLocked(k);
                  } else onStart(k);
                }}
                style={({ pressed }) => [styles.btn, { backgroundColor: withAlpha(colors.accent, 0.16) }, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel={`Start ${clubGameName(k)}`}
              >
                <Text style={[styles.btnText, { color: colors.accentActive }]}>{label}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {locked && lockOf(gameLevels, locked) && (
        <LockedGameSheet
          name={clubGameName(locked)}
          tagline="Anyone in the club can join one. Starting one opens with your level."
          lock={lockOf(gameLevels, locked)!}
          levels={gameLevels}
          currencyName={currencyName}
          onClose={() => setLocked(null)}
        />
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 4 },
    kicker: { fontSize: 11.5, letterSpacing: 0.8, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.1) },
    iconLive: { backgroundColor: '#f08a24' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    name: { fontSize: 15, lineHeight: 19, fontFamily: font.heading, color: colors.text, flexShrink: 1 },
    newTag: { fontSize: 10, fontFamily: font.heading, color: '#fff', backgroundColor: '#e5484d', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
    line: { fontSize: 12, lineHeight: 16, color: withAlpha(colors.text, 0.6) },
    btn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, minWidth: 60, alignItems: 'center' },
    btnHot: { backgroundColor: '#f08a24' },
    btnText: { fontSize: 13, fontFamily: font.headingSemibold },
    whoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    face: { borderRadius: 10, borderWidth: 1.5, borderColor: colors.surface },
    closed: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.5) },
  });
}
