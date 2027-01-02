import { BackRow } from '../components/HomeButton';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, CheckIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { SegmentedControl } from '../components/SegmentedControl';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { createClub, getClubPage, updateClub, type ClubColor, type ClubSport } from '../clubs/clubsApi';
import { CLUB_COLORS, CLUB_SPORTS, ClubBadge } from '../clubs/clubLook';
import { ClubGamesPicker } from '../clubs/ClubGamesPicker';
import type { ChallengeKind } from '../challenges/types';
import { localDayKey } from '../water/water';
import { getClubRaceGroup, setClubRaceGroup, type RaceGroup } from '../train/trainApi';
import { RACE_GROUP_CHOICES } from '../train/ClubRaceGroupCard';

// Start a club (0185), or change one's details (clubId). Public or
// private is picked once, when it's made. Since 0386 a club can be Sports and
// pick its games (ClubGamesPicker), and the badge shows the first one. A race
// group (0404) can be set here too (Steve, Dec 2026: "I don't see the option
// to Host a race group"; it was only on the club's page once made).
const RACE_SPORTS: ClubSport[] = ['running', 'mixed'];

export function StartClubScreen({
  clubId,
  onBack,
  onDone,
}: {
  clubId?: string;
  onBack: () => void;
  onDone: (clubId: string) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [name, setName] = useState('');
  const [sport, setSport] = useState<ClubSport>('running');
  const [city, setCity] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<ClubColor>('orange');
  const [isPublic, setIsPublic] = useState(true);
  const [games, setGames] = useState<ChallengeKind[]>([]);
  const [raceGroup, setRaceGroup] = useState<RaceGroup | null>(null);
  const [raceWas, setRaceWas] = useState<RaceGroup | null>(null);
  // A race group is for running and mixed clubs (Steve, Dec 2026: "only ones
  // that are designed for it ... Sports should NOT have it"), or one that has one.
  const raceFits = RACE_SPORTS.includes(sport) || raceWas !== null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clubId) return;
    getClubPage(clubId, localDayKey())
      .then((c) => {
        setName(c.name);
        setSport(c.sport);
        setCity(c.city ?? '');
        setDescription(c.description ?? '');
        setColor(c.color);
        setIsPublic(c.isPublic);
        setGames(c.games ?? []);
      })
      .catch(() => {});
    getClubRaceGroup(clubId)
      .then((g) => {
        setRaceGroup(g?.race_group ?? null);
        setRaceWas(g?.race_group ?? null);
      })
      .catch(() => {});
  }, [clubId]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (clubId) {
        await updateClub(clubId, { name, sport, city, description, color, games });
        if (raceGroup !== raceWas) await setClubRaceGroup(clubId, raceGroup);
        onDone(clubId);
      } else {
        const made = await createClub({ name, sport, city, description, color, isPublic, games });
        // The club is made either way; a race group that didn't save can be
        // set on its page.
        if (raceGroup && raceFits) await setClubRaceGroup(made.id, raceGroup).catch(() => {});
        onDone(made.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the club.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <BackRow label="Back" onBack={onBack} />
        <View style={styles.hero}>
          <ClubBadge sport={sport} color={color} size={56} games={games} />
          <View style={{ flex: 1 }}>
            <Text style={text.h2}>{clubId ? 'Edit the club' : 'Start a club'}</Text>
            <Text style={styles.note}>A run club, a cycling group, the Saturday walkers, a club for a game. Members post challenges and everyone can join.</Text>
          </View>
        </View>

        <Card style={{ gap: 12 }} elevated={false}>
          <TextField label="Name" value={name} onChangeText={setName} maxLength={40} placeholder="Eastside Runners" />
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Sport</Text>
            <View style={styles.chips}>
              {CLUB_SPORTS.map(({ id, name: n, Icon }) => {
                const on = id === sport;
                return (
                  <Pressable key={id} onPress={() => setSport(id)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                    <Icon size={14} color={on ? colors.accentActive : colors.text} />
                    <Text style={[styles.chipText, on && { color: colors.accentActive }]}>{n}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <TextField label="City (optional)" value={city} onChangeText={setCity} maxLength={40} placeholder="Austin, TX" />
          <TextField
            label="About the club (optional)"
            value={description}
            onChangeText={setDescription}
            maxLength={160}
            multiline
            placeholder="Tuesday and Saturday runs from the Riverside trailhead. All paces welcome."
          />
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Colour</Text>
            <View style={styles.chips}>
              {(Object.keys(CLUB_COLORS) as ClubColor[]).map((c) => (
                <Pressable key={c} onPress={() => setColor(c)} style={[styles.swatch, { backgroundColor: CLUB_COLORS[c] }]} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: c === color }}>
                  {c === color && <CheckIcon size={16} color="#fff" weight="bold" />}
                </Pressable>
              ))}
            </View>
          </View>
        </Card>

        {raceFits && (
          <Card style={{ gap: 10 }} elevated={false}>
            <View style={styles.headRow}>
              <Text style={styles.label}>Race group</Text>
              <Text style={styles.small}>Optional</Text>
            </View>
            <Text style={styles.note}>
              Training for a race together: each member makes their own plan, and the club&rsquo;s page shows everyone&rsquo;s week.
            </Text>
            <View style={styles.chips}>
              {RACE_GROUP_CHOICES.map((x) => {
                const on = raceGroup === x.id;
                return (
                  <Pressable key={x.label} onPress={() => setRaceGroup(x.id)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                    <Text style={[styles.chipText, on && { color: colors.accentActive }]}>{x.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        )}

        <Card style={{ gap: 10 }} elevated={false}>
          <ClubGamesPicker value={games} onChange={setGames} />
        </Card>

        {!clubId && (
          <Card style={{ gap: 10 }} elevated={false}>
            <Text style={styles.label}>Who can join</Text>
            <SegmentedControl
              options={[
                { value: 'public', label: 'Public' },
                { value: 'private', label: 'Private' },
              ]}
              value={isPublic ? 'public' : 'private'}
              onChange={(v) => setIsPublic(v === 'public')}
            />
            <Text style={styles.note}>
              {isPublic
                ? 'Anyone can find it in Find a club and join, or join with its code, link or QR.'
                : 'Hidden from Find a club. People join with its code, link or QR, which you share from the club’s page.'}{' '}
              This can&rsquo;t be changed later.
            </Text>
          </Card>
        )}

        <Text style={styles.small}>Clubs show usernames. Names, cities and descriptions are checked for links, phone numbers and bad words.</Text>
      </ScrollView>
      {/* Pinned: it was under the whole list of games. */}
      <View style={styles.footer}>
        {error && <Text style={styles.error}>{error}</Text>}
        <Button label={saving ? 'Saving…' : clubId ? 'Save the club' : 'Start the club'} variant="primary" block disabled={saving || name.trim().length < 2} onPress={save} />
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 24 },
    footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    hero: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    label: { fontSize: 14, color: colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: colors.divider },
    chipOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.16) },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    swatch: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    error: { fontSize: 13, color: colors.amber },
  });
}
