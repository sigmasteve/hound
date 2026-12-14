import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { FlagCheckeredIcon, MedalIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { distanceUnit } from '../units/distance';
import { RACE_NAME, dayDiff, distText, finishClock, localToday, type RaceDistance } from './plan';
import { getClubRaceGroup, setClubRaceGroup, setPlanClub, type ClubRaceGroup, type RaceGroup } from './trainApi';

// A club's race group (0404; Steve, Dec 2026: "Definitely have clubs able to
// host race groups - where folks can create a plan. Example a Hound 5K Club,
// or Hound 10K club can have folks join at random and create their own plan.
// Folks in the club can see each other's progress"). On the club's page, for
// members: everyone training with the club, their week and last run, and
// Start my plan (set to the group's distance) or Add my plan. Organizers turn
// it on with a distance, or Any.

// Also Start a club's and Edit the club's choices.
export const RACE_GROUP_CHOICES: { id: RaceGroup | null; label: string }[] = [
  { id: null, label: 'Off' },
  { id: '5k', label: '5K' },
  { id: '10k', label: '10K' },
  { id: 'half', label: 'Half' },
  { id: 'marathon', label: 'Marathon' },
  { id: 'any', label: 'Any race' },
];

function lastRun(day: string | null, today: string): string {
  if (!day) return 'no runs yet';
  const d = dayDiff(today, day);
  return d === 0 ? 'ran today' : d === 1 ? 'ran yesterday' : `ran ${d} days ago`;
}

export function ClubRaceGroupCard({
  clubId,
  clubName,
  member,
  organizer,
  onStartPlan,
  onOpenPlan,
}: {
  clubId: string;
  clubName: string;
  member: boolean;
  organizer: boolean;
  onStartPlan: (distance: RaceDistance | null) => void;
  onOpenPlan: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const today = localToday();
  const [g, setG] = useState<ClubRaceGroup | null>(null);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!member) return;
    getClubRaceGroup(clubId).then(setG).catch(() => setG(null));
  }, [clubId, member]);
  useEffect(load, [load]);

  if (!member || !g) return null;
  const on = !!g.race_group || g.people.length > 0;
  if (!on && !organizer) return null;
  const groupName = g.race_group && g.race_group !== 'any' ? RACE_NAME[g.race_group as RaceDistance] : null;

  const setGroup = async (v: RaceGroup | null) => {
    try {
      await setClubRaceGroup(clubId, v);
      setSettings(false);
      load();
    } catch (e) {
      Alert.alert('Couldn’t change it', e instanceof Error ? e.message : 'Try again.');
    }
  };
  const addMine = async () => {
    setBusy(true);
    try {
      await setPlanClub(clubId);
      load();
    } catch (e) {
      Alert.alert('Couldn’t add it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!on) {
    return (
      <Pressable onPress={() => setSettings((v) => !v)} style={styles.card} accessibilityRole="button">
        <View style={styles.row}>
          <FlagCheckeredIcon size={18} color={colors.accentActive} weight="bold" />
          <Text style={[styles.title, { flex: 1 }]}>Host a race group</Text>
          <Text style={styles.link}>{settings ? 'Close' : 'Set up ›'}</Text>
        </View>
        <Text style={styles.small}>Members make their own plan for a race and see each other’s weeks here, like a {clubName} 10K group.</Text>
        {settings && <GroupChips styles={styles} value={g.race_group} onPick={setGroup} />}
      </Pressable>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <FlagCheckeredIcon size={18} color={colors.accentActive} weight="bold" />
        <Text style={[styles.kicker, { flex: 1 }]}>RACE GROUP{groupName ? ` · ${groupName.toUpperCase()}` : ''}</Text>
        {organizer && (
          <Pressable onPress={() => setSettings((v) => !v)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{settings ? 'Close' : 'Change'}</Text>
          </Pressable>
        )}
      </View>
      {settings && <GroupChips styles={styles} value={g.race_group} onPick={setGroup} />}
      {g.people.length === 0 ? (
        <Text style={styles.small}>No one’s training with the club yet. Start a plan and you’re the first.</Text>
      ) : (
        g.people.map((p) => {
          const finished = p.status === 'done';
          const share = p.week_mi > 0 ? Math.min(1, p.week_done_mi / p.week_mi) : 0;
          return (
            <View key={p.user_id} style={styles.person}>
              <View style={[styles.avatar, p.is_me && { backgroundColor: colors.accent }]}>
                <Text style={styles.avatarText}>{p.initials}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.row}>
                  <Text style={styles.name} numberOfLines={1}>{p.is_me ? 'You' : p.name}</Text>
                  <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                    {' '}· {p.race_name || RACE_NAME[p.distance]}
                  </Text>
                </View>
                {finished ? (
                  <View style={styles.row}>
                    <MedalIcon size={14} color="#e0b84f" weight="fill" />
                    <Text style={styles.small}>Finished{p.finish_s ? ` in ${finishClock(p.finish_s)}` : ''}</Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(3, share * 100)}%` }]} /></View>
                    <Text style={styles.small}>
                      Week {p.week} of {p.weeks} · {distText(p.week_done_mi, unit).replace(` ${unit}`, '')} of {distText(p.week_mi, unit)} · {lastRun(p.last_run_on, today)}
                      {p.status === 'paused' ? ' · paused' : ''}
                    </Text>
                  </>
                )}
              </View>
            </View>
          );
        })
      )}
      {g.mine_here ? (
        <Pressable onPress={onOpenPlan} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryText}>Open my plan</Text>
        </Pressable>
      ) : g.mine ? (
        <Pressable onPress={addMine} disabled={busy} style={[styles.secondary, busy && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.secondaryText}>{busy ? 'Adding…' : 'Add my plan to the club'}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => onStartPlan(g.race_group && g.race_group !== 'any' ? (g.race_group as RaceDistance) : null)} style={styles.primary} accessibilityRole="button">
          <Text style={styles.primaryText}>Start my plan with the club</Text>
        </Pressable>
      )}
    </View>
  );
}

function GroupChips({ styles, value, onPick }: { styles: ReturnType<typeof makeStyles>; value: RaceGroup | null; onPick: (v: RaceGroup | null) => void }) {
  return (
    <View style={styles.chips}>
      {RACE_GROUP_CHOICES.map((x) => {
        const on = (value ?? null) === x.id;
        return (
          <Pressable key={x.label} onPress={() => onPick(x.id)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{x.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 18, padding: 14, gap: 10, backgroundColor: colors.surface },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 12, letterSpacing: 0.8, color: colors.accentActive },
    title: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    name: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text, maxWidth: '55%' },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65), lineHeight: 17 },
    link: { fontSize: 14, color: colors.accentActive, fontFamily: font.headingSemibold },
    person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.25) },
    avatarText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
    track: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.12) },
    fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.15) },
    chipOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) },
    chipText: { fontSize: 14, color: colors.text },
    chipTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    primary: { minHeight: 48, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    secondary: { minHeight: 48, borderRadius: 14, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
