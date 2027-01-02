import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { kindIcon } from '../data/challengeIcons';
import { THREE_D_KINDS } from '../discover/discoverCatalog';
import { HAS_3D } from '../health/nativeBuild';
import { localDayKey } from '../water/water';
import { CLUB_KINDS, CLUB_QUICK_KINDS, getClubPage, startClubGame } from '../clubs/clubsApi';
import { clubGameName } from '../clubs/ClubGamesPicker';
import type { ChallengeKind } from '../challenges/types';
import { lockOf, noteGameLevel, useGameLevels } from '../challenges/gameLevels';
import { LockedGameSheet } from '../components/LockedGameSheet';
import { useCurrencyName } from '../organizations/useCurrencyName';

// Start a game for the club (0386; mock-up Club3): the club's games, or every
// game a club can host, the ten that were Global only among them. A game with
// nothing to pick but its length starts here (club_start_game): a friends'
// game for the club, no Bones prizes, joining open until it ends (0422), posted to the
// club with a push. The others open New challenge with the club set. "Run it
// again" opens this with the last one's game, name and length.

// The games that were Global only before clubs could start them (0387).
const WAS_GLOBAL: ChallengeKind[] = ['threept', 'nets', 'breakaway', 'bowling', 'football', 'shootout', 'derby', 'titlebout', 'doors', 'packs'];
const LENGTHS = [3, 7, 14];
// Some games have a length of their own (0387): the Title Bout is a week (a
// ladder, then the title fight), and Pack Wars runs 7 to 30 days.
const lengthsFor = (k: ChallengeKind | null): number[] => (k === 'titlebout' ? [7] : k === 'packs' ? [7, 14, 21] : LENGTHS);

const firstLine = (k: ChallengeKind) => {
  const d = CHALLENGE_TYPES.find((t) => t.id === k)?.desc ?? '';
  const one = d.split(/(?<=\.)\s/)[0] ?? '';
  return one.length > 70 ? `${one.slice(0, 68)}…` : one;
};

export function ClubGameStartScreen({
  clubId,
  kind: firstKind,
  name: firstName,
  days: firstDays,
  onBack,
  onStarted,
  onCreate,
}: {
  clubId: string;
  kind?: ChallengeKind;
  name?: string;
  days?: number;
  onBack: () => void;
  onStarted: (challengeId: string) => void;
  // A game with options of its own: New challenge with the club set.
  onCreate: (kind: ChallengeKind) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [club, setClub] = useState<{ name: string; games: ChallengeKind[]; members: number } | null>(null);
  const [tab, setTab] = useState<'ours' | 'all'>('ours');
  const [kind, setKind] = useState<ChallengeKind | null>(firstKind ?? null);
  const [name, setName] = useState(firstName ?? '');
  const [days, setDays] = useState(firstDays && lengthsFor(firstKind ?? null).includes(firstDays) ? firstDays : 7);
  // A game picked with other lengths keeps a length it allows.
  useEffect(() => {
    if (!lengthsFor(kind).includes(days)) setDays(7);
  }, [kind, days]);
  const [tomorrow, setTomorrow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getClubPage(clubId, localDayKey())
      .then((c) => {
        setClub({ name: c.name, games: c.games ?? [], members: c.members });
        if ((c.games ?? []).length === 0) setTab('all');
        if (firstKind && !(c.games ?? []).includes(firstKind)) setTab('all');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the club.'));
  }, [clubId, firstKind]);

  // A name to start from, until one's typed.
  const [typed, setTyped] = useState(!!firstName);
  useEffect(() => {
    if (!typed && kind && club) setName(`${club.name} ${clubGameName(kind)}`.slice(0, 60));
  }, [kind, club, typed]);

  // Starting a game opens by Hound level (0421): Every game lists only the
  // ones you can start; the club's own games show a lock on the rest.
  const { levels: gameLevels } = useGameLevels();
  const [locked, setLocked] = useState<ChallengeKind | null>(null);
  const currencyName = useCurrencyName();
  const list = !club ? [] : tab === 'ours' ? club.games : CLUB_KINDS.filter((k) => !lockOf(gameLevels, k));
  const quick = !!kind && CLUB_QUICK_KINDS.includes(kind);
  const needs3D = !!kind && THREE_D_KINDS.has(kind) && !HAS_3D;

  const start = async () => {
    if (!kind || !quick || busy) return;
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const startsAt = tomorrow ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : now;
      const id = await startClubGame({ clubId, kind, name: name.trim(), days, startsAt, startDay: localDayKey(startsAt) });
      onStarted(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start it.');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <BackRow label="Back" onBack={onBack} />
        <Text style={text.h2}>{club ? `For ${club.name}` : 'A game for the club'}</Text>
        {!club ? (
          error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />
        ) : (
          <>
            <Card style={{ gap: 4, paddingHorizontal: 8 }} elevated={false}>
              {club.games.length > 0 && (
                <View style={styles.tabs}>
                  {(['ours', 'all'] as const).map((t) => (
                    <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
                      <Text style={[styles.tabText, tab === t && { color: colors.accentActive }]}>{t === 'ours' ? 'Our games' : 'Every game'}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {list.map((k) => {
                const Icon = kindIcon(k);
                const on = k === kind;
                const lock = lockOf(gameLevels, k);
                return (
                  <Pressable
                    key={k}
                    onPress={() => {
                      if (lock) {
                        noteGameLevel('locked_tap', k);
                        setLocked(k);
                      } else setKind(k);
                    }} style={[styles.row, on && styles.rowOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                    <View style={[styles.icon, { backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.12) }]}>
                      <Icon size={18} color={on ? '#fff' : colors.text} weight="fill" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{clubGameName(k)}</Text>
                      <Text style={styles.rowLine} numberOfLines={1}>
                        {firstLine(k)}
                      </Text>
                    </View>
                    {lock && (
                      <View style={styles.tag}>
                        <Text style={styles.tagText}>{'level' in lock ? `Lv ${lock.level}` : 'Locked'}</Text>
                      </View>
                    )}
                    {!lock && WAS_GLOBAL.includes(k) && (
                      <View style={styles.tag}>
                        <Text style={styles.tagText}>Was Global only</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </Card>

            {kind && quick && (
              <Card style={{ gap: 12 }} elevated={false}>
                <View style={{ gap: 6 }}>
                  <Text style={styles.label}>Name</Text>
                  <TextInput
                    value={name}
                    onChangeText={(v) => {
                      setTyped(true);
                      setName(v);
                    }}
                    maxLength={60}
                    style={styles.input}
                    accessibilityLabel="Name"
                  />
                </View>
                <View style={styles.line}>
                  <Text style={styles.label}>How long</Text>
                  <View style={styles.pills}>
                    {lengthsFor(kind).map((d) => (
                      <Pressable key={d} onPress={() => setDays(d)} style={[styles.pill, days === d && styles.pillOn]} accessibilityRole="radio" accessibilityState={{ selected: days === d }}>
                        <Text style={[styles.pillText, days === d && { color: colors.accentActive }]}>{d} days</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View style={styles.line}>
                  <Text style={styles.label}>Starts</Text>
                  <View style={styles.pills}>
                    {[false, true].map((t) => (
                      <Pressable key={String(t)} onPress={() => setTomorrow(t)} style={[styles.pill, tomorrow === t && styles.pillOn]} accessibilityRole="radio" accessibilityState={{ selected: tomorrow === t }}>
                        <Text style={[styles.pillText, tomorrow === t && { color: colors.accentActive }]}>{t ? 'Tomorrow' : 'Today'}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Text style={styles.note}>
                  All {club.members} {club.members === 1 ? 'member gets' : 'members get'} a push and can join any day until it ends. Places go on the club&rsquo;s board: no Bones prizes,
                  like any game with friends. Move points open more turns.
                </Text>
                {needs3D && <Text style={styles.warn}>{clubGameName(kind)} is in 3D: you&rsquo;ll need Hound 1.3.0 to play it.</Text>}
              </Card>
            )}

            {kind && !quick && (
              <Card style={{ gap: 10 }} elevated={false}>
                <Text style={styles.note}>{clubGameName(kind)} has a few things to set up (its goal, its course or its card). New challenge opens with the club picked, and it&rsquo;s posted to the club when you start it.</Text>
              </Card>
            )}
            {error && <Text style={styles.error}>{error}</Text>}
          </>
        )}
      </ScrollView>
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
      {club && kind && !lockOf(gameLevels, kind) && (
        <View style={styles.bottom}>
          {quick ? (
            <Button
              label={busy ? 'Starting…' : `Start ${name.trim() || clubGameName(kind)} for the club`}
              variant="primary"
              disabled={busy || name.trim().length < 2}
              onPress={() => void start()}
              block
            />
          ) : (
            <Button label={`Set up ${clubGameName(kind)}`} variant="primary" onPress={() => onCreate(kind)} block />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 40 },
    tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 6, paddingBottom: 6 },
    tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: colors.divider },
    tabOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) },
    tabText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
    rowOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    icon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    rowName: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    rowLine: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    tag: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: withAlpha('#e0a92e', 0.2) },
    tagText: { fontSize: 10.5, fontFamily: font.headingSemibold, color: '#a2700f' },
    label: { fontSize: 14, color: colors.text },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.divider, paddingHorizontal: 10, color: colors.text, fontSize: 15 },
    line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    pills: { flexDirection: 'row', gap: 6 },
    pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: colors.divider },
    pillOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) },
    pillText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    warn: { fontSize: 13, color: colors.amber },
    error: { fontSize: 13, color: colors.amber },
    bottom: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  });
}
