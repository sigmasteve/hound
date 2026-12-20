import React, { useCallback, useMemo, useState } from 'react';
import { HowToPlayAdminLine } from './HowToPlay';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPuttOverview, type PuttOverview } from '../challenges/puttApi';

// Admin → Overview → Games → Putt-Putt (0331): games running, who putted
// this week, the holes played and finished, holes in one, the water and
// the picked-up holes, the holes Move points opened, the prize Bones, and
// each hole against its par so the hardest one stands out. Since 0446 the
// holes are Classic games', and the Party course has its own: games, who
// played, each novelty hole, tube aces, jumps, the bowls landed in, and the
// sponsors' do-overs.
export function PuttAdminCard({ onChanged }: { onChanged?: (o: PuttOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PuttOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getPuttOverview()
        .then((d) => {
          setData(d);
          if (d) onChanged?.(d);
        })
        .catch(() => setData(null));
    }, [onChanged]),
  );

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  // The hardest hole: the most over its par on average, once played.
  const hardest = data
    ? data.holes.filter((h) => h.avg != null && h.played > 0).reduce<PuttOverview['holes'][number] | null>(
        (best, h) => (!best || (h.avg as number) - h.par > (best.avg as number) - best.par ? h : best),
        null,
      )
    : null;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Putt-Putt</Text>
      <HowToPlayAdminLine game="puttputt" />
      <HowToPlayAdminLine game="puttputt_party" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0330_puttputt_kind.sql and then 0331_putt_putt.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games live / all', `${data.gamesLive} / ${data.gamesAll}`)}
            {stat('unlimited games', String(data.unlimitedGames))}
            {stat('ever joined', String(data.players))}
          </View>
          <View style={styles.grid}>
            {stat('ever putted', String(data.playedEver))}
            {stat('putted this week', String(data.players7d))}
            {stat('all 18 finished', String(data.all18))}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('putts', data.putts7d.toLocaleString())}
            {stat('holes', data.holes7d.toLocaleString())}
            {stat('holes in one', String(data.aces7d))}
          </View>
          <View style={styles.grid}>
            {stat('in the water', String(data.water7d))}
            {stat('back to the tee', String(data.drops7d))}
            {stat('picked up at 6', String(data.pickedUp7d))}
          </View>
          <View style={styles.grid}>
            {stat('holes opened by Move points', String(data.moveHoles7d))}
            {stat('prize Bones paid, ever', data.prizeBonesAll.toLocaleString())}
          </View>
          <Text style={styles.sub}>The Party course</Text>
          <View style={styles.grid}>
            {stat('party games live / all', `${data.party.gamesLive} / ${data.party.games}`)}
            {stat('played the Party course', String(data.party.players))}
            {stat('tube aces', String(data.party.tubeAces))}
          </View>
          <View style={styles.grid}>
            {stat('jumps', String(data.party.jumps))}
            {stat('Water Bowls in a 1 / 2 / 3', `${data.party.bowls.bowl_1 ?? 0} / ${data.party.bowls.bowl_2 ?? 0} / ${data.party.bowls.bowl_3 ?? 0}`)}
            {stat(`sponsor do-overs (${data.redos.perCourse} a course)`, `${data.redos.used} · ${data.redos.people} people`)}
          </View>
          {data.party.holes.some((h) => h.played > 0) && (
            <View style={{ gap: 2 }}>
              <View style={[styles.tr, styles.th]}>
                <Text style={[styles.cN, styles.thText]}>#</Text>
                <Text style={[styles.cName, styles.thText]}>Party hole</Text>
                <Text style={[styles.cNum, styles.thText]}>Par</Text>
                <Text style={[styles.cNum, styles.thText]}>Played</Text>
                <Text style={[styles.cNum, styles.thText]}>Avg</Text>
                <Text style={[styles.cNum, styles.thText]}>Aces</Text>
              </View>
              {data.party.holes.map((h) => (
                <View key={h.n} style={styles.tr}>
                  <Text style={styles.cN}>{h.n}</Text>
                  <Text style={styles.cName} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <Text style={styles.cNum}>{h.par}</Text>
                  <Text style={styles.cNum}>{h.played}</Text>
                  <Text style={[styles.cNum, h.avg != null && h.avg - h.par >= 1 && styles.over]}>{h.avg != null ? h.avg.toFixed(2) : '–'}</Text>
                  <Text style={styles.cNum}>{h.aces}</Text>
                </View>
              ))}
            </View>
          )}
          {data.holes.length > 0 && (
            <View style={{ gap: 2 }}>
              <Text style={styles.sub}>
                The holes, ever{hardest ? ` · hardest: ${hardest.n}, ${hardest.name}` : ''}
              </Text>
              <View style={[styles.tr, styles.th]}>
                <Text style={[styles.cN, styles.thText]}>#</Text>
                <Text style={[styles.cName, styles.thText]}>Hole</Text>
                <Text style={[styles.cNum, styles.thText]}>Par</Text>
                <Text style={[styles.cNum, styles.thText]}>Played</Text>
                <Text style={[styles.cNum, styles.thText]}>Avg</Text>
                <Text style={[styles.cNum, styles.thText]}>Aces</Text>
              </View>
              {data.holes.map((h) => {
                const over = h.avg != null ? h.avg - h.par : null;
                const isHardest = hardest?.n === h.n;
                return (
                  <View key={h.n} style={[styles.tr, isHardest && styles.trHard]}>
                    <Text style={styles.cN}>{h.n}</Text>
                    <Text style={styles.cName} numberOfLines={1}>
                      {h.name}
                    </Text>
                    <Text style={styles.cNum}>{h.par}</Text>
                    <Text style={styles.cNum}>{h.played}</Text>
                    <Text style={[styles.cNum, over != null && over >= 1 && styles.over]}>{h.avg != null ? h.avg.toFixed(2) : '–'}</Text>
                    <Text style={styles.cNum}>{h.aces}</Text>
                  </View>
                );
              })}
            </View>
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
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    tr: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3, paddingHorizontal: 4, borderRadius: 6 },
    th: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: withAlpha(colors.text, 0.2), borderRadius: 0 },
    thText: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    trHard: { backgroundColor: withAlpha('#f0a030', 0.2) },
    cN: { width: 20, fontSize: 12.5, color: withAlpha(colors.text, 0.6), textAlign: 'right' },
    cName: { flex: 1, fontSize: 13, color: colors.text },
    cNum: { width: 44, fontSize: 12.5, color: colors.text, textAlign: 'right' },
    over: { color: '#c46a00', fontFamily: font.headingSemibold },
  });
}
