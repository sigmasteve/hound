import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ClubBadge } from './clubLook';
import { getChallengeClub, type ChallengeClub } from './clubsApi';
import type { ChallengeKind } from '../challenges/types';

// On a club game's page (0386; mock-up Club4): "Hoop Hounds club game ·
// Club ›", and once it's over, Run it again for the club (the same game, name
// and length, from Start a game for the club). Nothing for any other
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
  useEffect(() => {
    let live = true;
    getChallengeClub(challengeId).then((c) => live && setClub(c));
    return () => {
      live = false;
    };
  }, [challengeId]);
  if (!club) return null;
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => onOpenClub(club.id)} style={styles.strip} accessibilityRole="link" accessibilityLabel={`${club.name}, the club`}>
        <ClubBadge sport={club.sport} color={club.color} size={28} games={club.games} />
        <Text style={styles.text} numberOfLines={1}>
          <Text style={styles.bold}>{club.name}</Text> club game
        </Text>
        <Text style={styles.link}>Club ›</Text>
      </Pressable>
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
  });
}
