import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { moveBonusSport } from '../challenges/scoring';
import type { Challenge } from '../challenges/types';
import { ActivityIcon } from './MoveParts';

// On a challenge that counts Move points (0270; every game since 0289):
// says so, so its numbers read right (steps plus workouts), and which
// workouts still give the game's own bonus.
export function MoveChallengeNote({ challenge }: { challenge: Challenge }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (challenge.counts !== 'move') return null;
  const sport = moveBonusSport(challenge.kind);
  const race = challenge.kind === 'steps' || challenge.kind === 'streak' || challenge.kind === 'distance' || challenge.kind === 'hunt';
  return (
    <View style={styles.card}>
      <ActivityIcon activity="strength_light" size={34} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.strong}>This one counts Move points</Text>
        <Text style={styles.small}>
          Steps plus every workout, by how hard it is: strength, yoga, classes, sports.{' '}
          {race ? 'The numbers here are Move points.' : 'Your steps in the game are Move points.'}
          {!race && (sport ? ` Workouts don’t give extra bonuses here, except ${sport}.` : ' Workouts don’t give extra bonuses here.')} No watch? Start a
          routine or log an activity from Move.
        </Text>
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
      borderRadius: 16,
      padding: 12,
      backgroundColor: withAlpha(colors.accent, 0.1),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.3),
    },
    strong: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
  });
}
