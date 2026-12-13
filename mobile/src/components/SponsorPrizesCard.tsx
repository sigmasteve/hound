import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon, GiftIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { isSupabaseConfigured } from '../lib/supabase';
import { sponsorColor, type ChallengeSponsor } from '../challenges/globalChallenges';
import { getChallengeSponsorPrizes, getMySponsorPrizes, noteSponsorPrize, prizeWho, type MyPrize, type PrizeLine } from '../sponsors/sponsorPrizes';

// A Global's prizes from its sponsor (0391), picture first: a gift and one
// line a prize ("1st · $100 gift card"). Once the Global has paid its
// places, what you won takes its place: the prize, your code to copy and
// "Use it" to their page. Shows nothing for a Global with none.
export function SponsorPrizesCard({ challengeId, sponsor }: { challengeId: string; sponsor: ChallengeSponsor | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [lines, setLines] = useState<PrizeLine[]>([]);
  const [mine, setMine] = useState<MyPrize[]>([]);
  const [copied, setCopied] = useState<number | null>(null);
  const noted = useRef(new Set<number>());

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let live = true;
    getChallengeSponsorPrizes(challengeId)
      .then((l) => {
        if (!live) return;
        setLines(l);
        if (l.length) getMySponsorPrizes(challengeId).then((m) => live && setMine(m), () => {});
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [challengeId]);

  useEffect(() => {
    for (const m of mine) {
      if (!noted.current.has(m.id)) {
        noted.current.add(m.id);
        if (!m.seen) noteSponsorPrize(m.id, 'seen');
      }
    }
  }, [mine]);

  if (lines.length === 0) return null;
  const tint = sponsor ? sponsorColor(sponsor) : colors.amber;

  const copy = (m: MyPrize) => {
    if (!m.code) return;
    Clipboard.setStringAsync(m.code).catch(() => {});
    noteSponsorPrize(m.id, 'copy');
    setCopied(m.id);
    setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 2000);
  };
  const use = (m: MyPrize) => {
    if (!m.link) return;
    noteSponsorPrize(m.id, 'visit');
    Linking.openURL(m.link).catch(() => {});
  };

  if (mine.length > 0) {
    return (
      <Card style={[styles.card, { borderColor: withAlpha(tint, 0.5), backgroundColor: withAlpha(tint, 0.08) }]} elevated={false}>
        <View style={styles.head}>
          <GiftIcon size={22} color={tint} weight="fill" />
          <Text style={styles.won}>{mine.some((m) => !m.everyone) ? 'You won' : 'For playing'}</Text>
          {!!mine[0].sponsor && <Text style={styles.from}>from {mine[0].sponsor}</Text>}
        </View>
        {mine.map((m) => (
          <View key={m.id} style={styles.prize}>
            <Text style={styles.prizeTitle}>
              {m.title}
              {!m.everyone && m.place != null ? <Text style={styles.place}>{`  #${m.place}`}</Text> : null}
            </Text>
            {m.code ? (
              <View style={styles.codeRow}>
                <Pressable onPress={() => copy(m)} style={[styles.codeBox, { borderColor: withAlpha(tint, 0.6) }]} accessibilityRole="button" accessibilityLabel={`Your code ${m.code}. Copy it.`}>
                  <Text style={styles.code} selectable numberOfLines={1}>
                    {m.code}
                  </Text>
                  {copied === m.id ? <CheckIcon size={18} color={colors.green} weight="bold" /> : <CopyIcon size={18} color={withAlpha(colors.text, 0.6)} />}
                </Pressable>
                {!!m.link && (
                  <Pressable onPress={() => use(m)} style={[styles.use, { backgroundColor: tint }]} accessibilityRole="link" accessibilityLabel={`Use it on ${m.sponsor ?? 'their'} site`}>
                    <Text style={styles.useText}>Use it ›</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <Text style={styles.detail}>Your code is on its way. Check back soon.</Text>
            )}
            {!!m.detail && <Text style={styles.detail}>{m.detail}</Text>}
          </View>
        ))}
      </Card>
    );
  }

  return (
    <Card style={styles.card} elevated={false}>
      <View style={styles.head}>
        <GiftIcon size={20} color={tint} weight="fill" />
        <Text style={styles.label}>{sponsor?.name ? `From ${sponsor.name}` : 'Sponsor prizes'}</Text>
      </View>
      {lines.map((p) => (
        <View key={p.id} style={styles.line} accessibilityLabel={`${prizeWho(p)}: ${p.title}`}>
          <Text style={styles.who}>{prizeWho(p)}</Text>
          <Text style={styles.what} numberOfLines={2}>
            {p.title}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 8, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { flex: 1, fontSize: 11, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), textTransform: 'uppercase' },
    won: { fontFamily: font.heading, fontSize: 18, color: colors.text },
    from: { flex: 1, fontSize: 14, color: withAlpha(colors.text, 0.65) },
    line: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
    who: { width: 132, fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.7) },
    what: { flex: 1, fontSize: 15, color: colors.text },
    prize: { gap: 6, paddingTop: 2 },
    prizeTitle: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    place: { fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.55) },
    codeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    codeBox: {
      flex: 1,
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      backgroundColor: colors.surface,
    },
    code: { flex: 1, fontFamily: font.heading, fontSize: 17, letterSpacing: 1, color: colors.text },
    use: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    useText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#fff' },
    detail: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
  });
}
