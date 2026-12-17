import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import { getClubGames, joinClubChallenge, type ClubGames } from './clubsApi';
import { clubGameName } from './ClubGamesPicker';
import type { ChallengeKind } from '../challenges/types';
import { lockOf, noteGameLevel, useGameLevels } from '../challenges/gameLevels';
import { LockedGameSheet } from '../components/LockedGameSheet';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { loadJoinable, noteJoin } from '../games/joinable';

// "Our games" on a club's page (0386; mock-up Club2): each of the club's
// games, with the club game of it running now (Play, or Join while it's
// open) or Start one; then Start a game for the club, any game. Members
// only see the buttons.

export function ClubGamesCard({
  clubId,
  member,
  canEdit,
  onStart,
  onOpenChallenge,
  onEdit,
}: {
  clubId: string;
  member: boolean;
  canEdit: boolean;
  onStart: (kind?: ChallengeKind) => void;
  onOpenChallenge: (id: string) => void;
  onEdit: () => void;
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
      .catch(() => setG(null));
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
  if (!g) return null;
  // Games picked, then any other game running for the club; a new one you
  // could join first, tagged NEW (Dec 2026, Inv4) until you join or a week
  // has passed.
  const isNewRun = (k: ChallengeKind) => {
    const r = g.running.find((x) => x.kind === k);
    return !!r && !r.joined && r.open && Date.now() - new Date(r.startsAt).getTime() < 7 * 86_400_000;
  };
  const allKinds = [...g.games, ...g.running.map((r) => r.kind).filter((k) => !g.games.includes(k))];
  const kinds = [...allKinds.filter(isNewRun), ...allKinds.filter((k) => !isNewRun(k))];
  if (kinds.length === 0 && !member) return null;
  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <View style={styles.head}>
        <Text style={styles.kicker}>OUR GAMES</Text>
        {canEdit && (
          <Pressable onPress={onEdit} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{g.games.length > 0 ? 'Edit' : 'Pick games'}</Text>
          </Pressable>
        )}
      </View>
      {kinds.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {kinds.map((k) => {
            const run = g.running.find((r) => r.kind === k);
            const Icon = kindIcon(k);
            const live = !!run;
            // A game that's closed to joining can't be opened by someone not in it.
            const lock = !run ? lockOf(gameLevels, k) : null;
            const label = !run
              ? lock
                ? 'level' in lock
                  ? `Start · Lv ${lock.level}`
                  : 'Start · locked'
                : 'Start one'
              : run.joined
                ? 'Play'
                : run.open
                  ? 'Join'
                  : 'Closed';
            const line = run
              ? `${run.name} · ${run.players} in · ends ${new Date(run.endsAt).toLocaleDateString(undefined, { weekday: 'short' })}`
              : 'None running';
            return (
              <View key={k} style={[styles.tile, live && styles.tileLive]}>
                <View style={[styles.icon, { backgroundColor: live ? '#f08a24' : withAlpha(colors.text, 0.12) }]}>
                  <Icon size={22} color={live ? '#fff' : colors.text} weight="fill" />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <Text style={styles.name}>{clubGameName(k)}</Text>
                  {isNewRun(k) && <Text style={styles.newTag}>NEW</Text>}
                </View>
                <Text style={styles.line} numberOfLines={2}>
                  {line}
                </Text>
                {member && (
                  <Pressable
                    onPress={() => {
                      if (!run && lock) {
                        noteGameLevel('locked_tap', k);
                        setLocked(k);
                      } else if (!run) onStart(k);
                      else if (run.joined) onOpenChallenge(run.id);
                      else if (run.open) void join(run.id);
                    }}
                    disabled={(!!run && !run.joined && !run.open) || (!!run && busy === run.id)}
                    style={[styles.btn, live ? { backgroundColor: '#f08a24' } : { backgroundColor: withAlpha(colors.accent, 0.16) }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}: ${clubGameName(k)}`}
                  >
                    {busy && busy === run?.id ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={[styles.btnText, { color: live ? '#fff' : colors.accentActive }]}>{label}</Text>
                    )}
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <Text style={styles.note}>No games picked yet. Start any game for the club, or pick the club&rsquo;s games so they show here.</Text>
      )}
      {member && <Button label="Start a game for the club" variant="primary" small onPress={() => onStart()} />}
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
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    kicker: { fontSize: 12, letterSpacing: 1.1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    tile: { width: 120, gap: 6, padding: 10, borderRadius: 14, borderWidth: 1.5, borderColor: colors.divider },
    tileLive: { borderColor: '#f08a24' },
    icon: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    name: { fontSize: 14, lineHeight: 17, fontFamily: font.headingSemibold, color: colors.text },
    newTag: { fontSize: 10, fontFamily: font.heading, color: '#fff', backgroundColor: '#e5484d', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
    line: { fontSize: 11.5, lineHeight: 15, color: withAlpha(colors.text, 0.6), minHeight: 30 },
    btn: { alignItems: 'center', paddingVertical: 7, borderRadius: 10 },
    btnText: { fontSize: 13, fontFamily: font.headingSemibold },
  });
}
