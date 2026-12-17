import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ClubBadge } from './clubLook';
import { getChallengeClub, setClubChallengeOpen, type ChallengeClub } from './clubsApi';
import type { ChallengeKind } from '../challenges/types';

// On a club challenge's page (0386; mock-up Club4): "Hoop Hounds club game ·
// Club ›", and once it's over, Run it again for the club (the same game, name
// and length, from Start a game for the club). Since 0422 a challenge posted to
// a club shows it too ("In Hoop Hounds"), and whoever made it, or the club's
// organizers, get "Open to new members": a club challenge takes new players
// until it ends unless they close it (Steve, Dec 2026: "Club challenges should
// be open, especially for new users who join a club"). Nothing for any other
// challenge, or on a server before 0386.

export function ClubGameStrip({
  challengeId,
  kind,
  name,
  days,
  over,
  onOpenClub,
  onRunAgain,
}: {
  challengeId: string;
  kind: ChallengeKind;
  name: string;
  days: number;
  over: boolean;
  onOpenClub: (clubId: string) => void;
  onRunAgain: (clubId: string, kind: ChallengeKind, name: string, days: number) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [club, setClub] = useState<ChallengeClub | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    getChallengeClub(challengeId).then((c) => live && setClub(c));
    return () => {
      live = false;
    };
  }, [challengeId]);
  if (!club) return null;

  const setOpen = async (open: boolean) => {
    setSaving(true);
    setClub({ ...club, open });
    try {
      const next = await setClubChallengeOpen(challengeId, open);
      if (next) setClub(next);
    } catch (e) {
      setClub({ ...club });
      Alert.alert('Couldn’t change that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const toggle = (open: boolean) => {
    if (open) {
      setOpen(true);
      return;
    }
    Alert.alert(
      'Close it to new members?',
      `Anyone in ${club.name} who hasn’t joined yet won’t be able to. Everyone already in keeps playing, and you can open it again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Close it', style: 'destructive', onPress: () => setOpen(false) },
      ],
    );
  };

  const editable = club.canEdit && !club.ended && !over;
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => onOpenClub(club.id)} style={styles.strip} accessibilityRole="link" accessibilityLabel={`${club.name}, the club`}>
        <ClubBadge sport={club.sport} color={club.color} size={28} games={club.games} />
        <Text style={styles.text} numberOfLines={1}>
          {club.startedHere ? (
            <>
              <Text style={styles.bold}>{club.name}</Text> club game
            </>
          ) : (
            <>
              In <Text style={styles.bold}>{club.name}</Text>
            </>
          )}
        </Text>
        <Text style={styles.link}>Club ›</Text>
      </Pressable>
      {editable && (
        <View style={styles.openRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.openTitle}>Open to new members</Text>
            <Text style={styles.openSub}>
              {club.open ? 'Anyone in the club can join until it ends.' : 'Closed: no one new can join.'}
            </Text>
          </View>
          <Switch
            value={club.open}
            onValueChange={toggle}
            disabled={saving}
            trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
            accessibilityLabel="Open to new members"
          />
        </View>
      )}
      {over && club.member && <Button label="Run it again for the club" variant="secondary" small onPress={() => onRunAgain(club.id, kind, name, days)} />}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    strip: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, backgroundColor: colors.surface },
    text: { flex: 1, fontSize: 14, color: withAlpha(colors.text, 0.8) },
    bold: { fontFamily: font.headingSemibold, color: colors.text },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    openRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.surface },
    openTitle: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    openSub: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
  });
}
