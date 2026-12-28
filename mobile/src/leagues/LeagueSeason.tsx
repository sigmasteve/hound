import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { color as C, font, withAlpha, type Palette } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import { seenSeasonMoment, shortDay, tierOf, type LeagueChampion, type LeagueSeason, type SeasonMoment } from './leaguesApi';

// Moon seasons and Diamond's champion on the League screen (0523; LG1-LG2 on
// the design canvas): the season strip (a bar a week, when it ends), the
// champion card in Diamond, the season's end as a moment once, and your
// seasons' badges.

const MOON = '#b3a9f3';

export function MoonIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={12} cy={12} r={9} fill="#e9e4ff" stroke={MOON} strokeWidth={1.5} />
      <Circle cx={9} cy={10} r={1.6} fill="#c9c1f5" />
      <Circle cx={14.5} cy={14} r={2.1} fill="#c9c1f5" />
    </Svg>
  );
}

export function SeasonStrip({ s }: { s: LeagueSeason }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const before = s.week <= 0;
  const best = s.best ? tierOf(s.best) : null;
  return (
    <View style={styles.strip} accessibilityLabel={before ? `${s.name} season starts ${s.starts ?? ''}` : `${s.name} season, week ${s.week} of ${s.weeks}`}>
      <View style={styles.stripHead}>
        <MoonIcon />
        <Text style={styles.stripName}>{s.name} season</Text>
        <Text style={styles.stripEnds}>{before && s.starts ? `starts ${shortDay(s.starts)}` : `ends ${shortDay(s.ends)}`}</Text>
      </View>
      {!before && (
        <View style={styles.bars}>
          {Array.from({ length: s.weeks }, (_, i) => (
            <View key={i} style={[styles.bar, { backgroundColor: i < s.week ? MOON : withAlpha(colors.text, 0.12) }]} />
          ))}
        </View>
      )}
      <Text style={styles.sub}>
        {before
          ? `Seasons end on a full moon. Then everyone goes ${s.drop} ${s.drop === 1 ? 'tier' : 'tiers'} back.`
          : `Week ${s.week} of ${s.weeks}.${best ? ` Your best this season: ${best.emoji} ${best.name}.` : ''}`}
      </Text>
    </View>
  );
}

export function ChampionCard({ c }: { c: LeagueChampion }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[styles.card, { borderColor: withAlpha(C.gold, 0.6), backgroundColor: withAlpha(C.gold, 0.08) }]}>
      <Text style={styles.cardTitle}>
        👑 {c.me ? 'Diamond champion: you' : c.name ? `Diamond champion: ${c.name}` : 'Win Diamond, wear the crown'}
      </Text>
      <Text style={styles.sub}>
        {c.me
          ? 'The crown sits on your name all week. Finish 1st again to keep it.'
          : `1st in Diamond on Sunday gets the crown for a week${c.bones > 0 ? ` and ${c.bones.toLocaleString()} Bones` : ''}.`}
      </Text>
      <View style={styles.chips}>
        <Text style={[styles.chip, { color: '#5aa9ff', backgroundColor: withAlpha('#5aa9ff', 0.15) }]}>
          {c.weeks} {c.weeks === 1 ? 'week' : 'weeks'} in Diamond
        </Text>
        {c.times > 0 && <Text style={[styles.chip, { color: '#c98a12', backgroundColor: withAlpha(C.gold, 0.18) }]}>Champion ×{c.times}</Text>}
      </View>
    </View>
  );
}

export function SeasonMomentBody({ m, onClose }: { m: SeasonMoment; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const best = tierOf(m.best);
  const now = tierOf(m.tier);
  const [card, setCard] = useState<ShareContent | null>(null);
  const close = () => {
    seenSeasonMoment(m.id).catch(() => {});
    onClose();
  };
  return (
    <View style={[styles.moment, { borderColor: withAlpha(MOON, 0.7) }]}>
      <Text style={styles.kicker}>FULL MOON · SEASON OVER</Text>
      <View style={styles.badge} accessibilityLabel={`${m.name} season badge: ${best.name}`}>
        <MoonIcon size={56} />
        <Text style={styles.badgeTier}>{best.emoji}</Text>
      </View>
      <Text style={styles.title}>
        {m.name} season: {best.name}
      </Text>
      <Text style={styles.line}>Your best tier this season. The badge stays with your seasons.</Text>
      {m.bones > 0 && <Text style={styles.bones}>+{m.bones.toLocaleString()} Bones</Text>}
      {m.next && (
        <Text style={styles.line}>
          {m.next.name} starts now. You start in {now.emoji} {now.name}, {m.next.weeks} weeks to climb.
        </Text>
      )}
      <View style={styles.buttons}>
        <Pressable
          onPress={() =>
            setCard({
              kind: 'moment',
              eyebrow: `${m.name.toUpperCase()} SEASON`,
              emoji: best.emoji,
              title: `${best.name} this season`,
              sub: `${m.weeks} ${m.weeks === 1 ? 'week' : 'weeks'} in Hound's leagues`,
              stats: m.bones > 0 ? [{ v: `+${m.bones.toLocaleString()}`, l: 'Bones', color: C.gold }] : [],
              celebrate: m.best >= 3,
              line: `I finished the ${m.name} season in ${best.name} on Hound ${best.emoji}`,
            })
          }
          style={[styles.btn, styles.btnSoft]}
          accessibilityRole="button"
        >
          <Text style={[styles.btnText, { color: colors.text }]}>Share</Text>
        </Pressable>
        <Pressable onPress={close} style={[styles.btn, { backgroundColor: ACT_ORANGE }]} accessibilityRole="button">
          <Text style={[styles.btnText, { color: '#fff' }]}>Got it</Text>
        </Pressable>
      </View>
      {card && <ShareSheet content={card} onClose={() => setCard(null)} onShared={() => seenSeasonMoment(m.id, true).catch(() => {})} />}
    </View>
  );
}

export function YourSeasons({ seasons }: { seasons: { name: string; best: number }[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.cardTitle}>Your seasons</Text>
      <View style={styles.chips}>
        {seasons.map((s) => (
          <View key={s.name} style={styles.seasonChip} accessibilityLabel={`${s.name}: ${tierOf(s.best).name}`}>
            <MoonIcon size={16} />
            <Text style={styles.seasonText}>
              {tierOf(s.best).emoji} {s.name}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    strip: { borderRadius: 16, borderWidth: 1.5, borderColor: withAlpha(MOON, 0.45), backgroundColor: withAlpha(MOON, 0.08), padding: 12, gap: 8 },
    stripHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stripName: { fontSize: 14.5, fontFamily: font.heading, color: colors.text },
    stripEnds: { marginLeft: 'auto', fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    bars: { flexDirection: 'row', gap: 4 },
    bar: { flex: 1, height: 8, borderRadius: 4 },
    sub: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    card: { borderRadius: 16, borderWidth: 1.5, padding: 12, gap: 6 },
    cardTitle: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { fontSize: 12, fontFamily: font.headingSemibold, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
    moment: { borderRadius: 24, borderWidth: 2, padding: 20, gap: 8, alignItems: 'center', backgroundColor: colors.surface },
    kicker: { fontSize: 11.5, letterSpacing: 1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    badge: { alignItems: 'center', justifyContent: 'center', width: 88, height: 88, borderRadius: 44, backgroundColor: withAlpha(MOON, 0.15) },
    badgeTier: { position: 'absolute', bottom: 2, right: 6, fontSize: 26 },
    title: { fontSize: 22, lineHeight: 28, fontFamily: font.heading, color: colors.text, textAlign: 'center' },
    line: { fontSize: 14.5, lineHeight: 20, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
    bones: { fontSize: 17, fontFamily: font.heading, color: '#c98a12' },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' },
    btn: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    btnSoft: { backgroundColor: withAlpha(colors.text, 0.08) },
    btnText: { fontSize: 16, fontFamily: font.heading },
    seasonChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: withAlpha(MOON, 0.12) },
    seasonText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
  });
}
