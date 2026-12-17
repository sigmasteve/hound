import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getClubGamesOverview, getClubJoiningOverview, type ClubGamesOverview, type ClubJoiningOverview } from '../clubs/clubsApi';
import { clubGameName } from '../clubs/ClubGamesPicker';
import type { ChallengeKind } from '../challenges/types';

// Admin → Overview → Fitness → Clubs for games (0386): Sports clubs and clubs
// with games picked, the club games started (this week, ever, live), who
// played them, by game, the games clubs pick and the clubs that start most.
// Test accounts left out. Since 0422, joining: club challenges take new
// players until they end, so the late joins (after day 3 for a club's game, a
// day for one posted to a club: when they'd have closed before), how many of
// them were new to the club, and the creators who closed or reopened one.

export function ClubGamesAdminCard({ onChanged }: { onChanged?: (o: ClubGamesOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<ClubGamesOverview | null | undefined>(undefined);
  const [joining, setJoining] = useState<ClubJoiningOverview | null>(null);
  useFocusEffect(
    useCallback(() => {
      getClubJoiningOverview().then(setJoining);
      getClubGamesOverview().then((d) => {
        setData(d);
        if (d) onChanged?.(d);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const stat = (label: string, value: number) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value.toLocaleString()}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
  const name = (k: string) => clubGameName(k as ChallengeKind);
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Clubs for games</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0386_club_games.sql and 0387_club_global_games.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('Sports clubs', data.sportsClubs)}
            {stat('clubs with games picked', data.clubsWithGames)}
            {stat('clubs that started one', data.clubsStarted)}
          </View>
          <View style={styles.grid}>
            {stat('club games this week', data.games7d)}
            {stat('live now', data.live)}
            {stat('ever', data.gamesEver)}
            {stat('people who played', data.playersEver)}
          </View>
          {joining && (
            <>
              <Text style={styles.sub}>Joining late (open until they end, 0422)</Text>
              <View style={styles.grid}>
                {stat('late joins this week', joining.late7d)}
                {stat('ever', joining.lateEver)}
                {stat('by people new to the club', joining.lateNewMembers)}
              </View>
              <Text style={styles.note}>
                {joining.openNow} open now · {joining.closedNow} closed by their maker · {joining.closes} closes, {joining.reopens} reopens
              </Text>
            </>
          )}
          {data.byKind.length > 0 && (
            <>
              <Text style={styles.sub}>By game (started · players)</Text>
              <Text style={styles.note}>{data.byKind.map((x) => `${name(x.kind)} ${x.games} · ${x.players}`).join('  ·  ')}</Text>
            </>
          )}
          {data.picked.length > 0 && (
            <>
              <Text style={styles.sub}>The games clubs pick</Text>
              <Text style={styles.note}>{data.picked.map((x) => `${name(x.kind)} ${x.clubs}`).join(' · ')}</Text>
            </>
          )}
          {data.topClubs.length > 0 && (
            <>
              <Text style={styles.sub}>Clubs that start the most</Text>
              <Text style={styles.note}>{data.topClubs.map((x) => `${x.name} ${x.games}`).join(' · ')}</Text>
            </>
          )}
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
  });
}
