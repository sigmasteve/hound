import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon, GiftIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { isSupabaseConfigured } from '../lib/supabase';
import { sponsorColor, type ChallengeSponsor } from '../challenges/globalChallenges';
import {
  dollars,
  eligibilityText,
  expiryText,
  getChallengeSponsorPrizes,
  getMySponsorPrizes,
  goalText,
  noteSponsorPrize,
  prizeWho,
  type MyPrize,
  type PrizeLine,
} from '../sponsors/sponsorPrizes';
import { PrizeCheckSheet, PrizeMoment, PrizeRulesSheet } from './PrizeSheets';

// A Global's prizes from its sponsor (0391), picture first. Goal prizes
// (0532, GV1) are a bar with a gift at each goal, your total on it; place
// prizes one line each ("1st · $100 gift card"). Under them who can win and
// "Official rules ›". What you've won sits on top: the code to copy and Use
// it, or "Get my code" until the one-time 18+ tick. A prize you haven't
// seen opens as its moment (GV2). Shows nothing for a Global with none.
export function SponsorPrizesCard({
  challengeId,
  sponsor,
  challengeName,
  startsAt,
  endsAt,
}: {
  challengeId: string;
  sponsor: ChallengeSponsor | null;
  challengeName?: string;
  startsAt?: string | null;
  endsAt?: string | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [lines, setLines] = useState<PrizeLine[]>([]);
  const [mine, setMine] = useState<MyPrize[]>([]);
  const [copied, setCopied] = useState<number | null>(null);
  const [sheet, setSheet] = useState<'check' | 'rules' | null>(null);
  const [moment, setMoment] = useState<MyPrize | null>(null);
  const shown = useRef(new Set<number>());

  const load = useCallback(() => {
    if (!isSupabaseConfigured) return () => {};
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
  useEffect(() => load(), [load]);

  // The newest prize you haven't seen yet opens as its moment, once.
  useEffect(() => {
    const fresh = mine.find((m) => !m.seen && !shown.current.has(m.id));
    if (fresh && !moment) {
      shown.current.add(fresh.id);
      setMoment(fresh);
    }
  }, [mine, moment]);

  if (lines.length === 0) return null;
  const tint = sponsor ? sponsorColor(sponsor) : colors.amber;
  const goals = lines.filter((l) => l.goal != null).sort((a, b) => (a.goal ?? 0) - (b.goal ?? 0));
  const places = lines.filter((l) => l.goal == null);
  const myTotal = goals[0]?.mine ?? null;
  const unit = goals[0]?.unit ?? null;
  const nextGoal = goals.find((g) => myTotal == null || myTotal < (g.goal ?? 0));
  const nextLine = nextGoal ? `${goalText(nextGoal.goal!, unit)} · ${nextGoal.title}` : null;

  const copy = (m: MyPrize) => {
    if (!m.code) return;
    Clipboard.setStringAsync(m.code).catch(() => {});
    noteSponsorPrize(m.id, 'copy');
    setCopied(m.id);
    setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 2000);
  };
  const open = (m: MyPrize) => {
    const isLink = m.kind === 'card' && !!m.code && /^https:\/\//.test(m.code);
    const url = isLink ? m.code : m.link;
    if (!url) return;
    noteSponsorPrize(m.id, 'visit');
    Linking.openURL(url).catch(() => {});
  };
  const max = goals.length ? Math.max(...goals.map((g) => g.goal ?? 0)) : 0;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / (max || 1)) * 100))}%` as const;

  return (
    <Card style={[styles.card, mine.length ? { borderColor: withAlpha(tint, 0.5), backgroundColor: withAlpha(tint, 0.06) } : {}]} elevated={false}>
      <View style={styles.head}>
        <GiftIcon size={20} color={tint} weight="fill" />
        <Text style={styles.label}>{sponsor?.name ? `Prizes from ${sponsor.name}` : 'Sponsor prizes'}</Text>
      </View>

      {mine.map((m) => {
        const isLink = m.kind === 'card' && !!m.code && /^https:\/\//.test(m.code);
        const exp = expiryText(m.expires, m.kind);
        return (
          <View key={m.id} style={styles.prize}>
            <Text style={styles.prizeTitle}>
              {m.title}
              <Text style={styles.place}>{m.goal != null ? '  ✓ reached' : m.place != null && !m.everyone ? `  #${m.place}` : ''}</Text>
            </Text>
            {m.check ? (
              <Pressable onPress={() => setSheet('check')} style={[styles.use, { backgroundColor: tint }]} accessibilityRole="button">
                <LockSimpleIcon size={16} color="#fff" weight="bold" />
                <Text style={styles.useText}>Get my code</Text>
              </Pressable>
            ) : m.code ? (
              <View style={styles.codeRow}>
                {!isLink && (
                  <Pressable onPress={() => copy(m)} style={[styles.codeBox, { borderColor: withAlpha(tint, 0.6) }]} accessibilityRole="button" accessibilityLabel={`Your code ${m.code}. Copy it.`}>
                    <Text style={styles.code} selectable numberOfLines={1}>
                      {m.code}
                    </Text>
                    {copied === m.id ? <CheckIcon size={18} color={colors.green} weight="bold" /> : <CopyIcon size={18} color={withAlpha(colors.text, 0.6)} />}
                  </Pressable>
                )}
                {(isLink || !!m.link) && (
                  <Pressable onPress={() => open(m)} style={[styles.use, { backgroundColor: tint }, isLink && { flex: 1 }]} accessibilityRole="link">
                    <Text style={styles.useText}>{isLink ? 'Open my gift card ›' : m.kind === 'ship' ? 'Claim it ›' : 'Use it ›'}</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <Text style={styles.detail}>Your code is on its way. Check back soon.</Text>
            )}
            {(!!exp || !!m.detail) && <Text style={styles.detail}>{[exp, m.detail].filter(Boolean).join(' · ')}</Text>}
          </View>
        );
      })}

      {goals.length > 0 && (
        <View style={styles.goals} accessibilityLabel={`Goal prizes: ${goals.map((g) => `${prizeWho(g)}, ${g.title}`).join('; ')}`}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: pct(myTotal ?? 0), backgroundColor: tint }]} />
            {goals.map((g) => {
              const done = myTotal != null && myTotal >= (g.goal ?? 0);
              return (
                <View key={g.id} style={[styles.gift, { left: pct(g.goal ?? 0), backgroundColor: done ? tint : colors.surface, borderColor: tint }]}>
                  {done ? <CheckIcon size={13} color="#fff" weight="bold" /> : <GiftIcon size={13} color={tint} weight="fill" />}
                </View>
              );
            })}
          </View>
          <View style={styles.goalRow}>
            {goals.map((g) => (
              <View key={g.id} style={styles.goalCell}>
                <Text style={styles.goalNum}>{goalText(g.goal!, unit)}</Text>
                <Text style={styles.goalWhat} numberOfLines={2}>
                  {g.title}
                  {g.value != null ? ` · ${dollars(g.value)}` : ''}
                </Text>
              </View>
            ))}
          </View>
          {myTotal != null && (
            <Text style={styles.detail}>
              You: {goalText(Math.floor(myTotal * 10) / 10, unit)}
              {nextGoal ? ` · ${goalText(Math.ceil(((nextGoal.goal ?? 0) - myTotal) * 10) / 10, unit)} to the next` : ' · every goal reached'}
            </Text>
          )}
        </View>
      )}

      {places.map((p) => (
        <View key={p.id} style={styles.line} accessibilityLabel={`${prizeWho(p)}: ${p.title}`}>
          <Text style={styles.who}>{prizeWho(p)}</Text>
          <Text style={styles.what} numberOfLines={2}>
            {p.title}
            {p.value != null ? <Text style={styles.detail}>{`  ${dollars(p.value)}`}</Text> : null}
          </Text>
        </View>
      ))}

      <Pressable onPress={() => setSheet('rules')} style={styles.rulesRow} accessibilityRole="button" accessibilityLabel="Official rules">
        <Text style={styles.small}>{eligibilityText(lines)} · No purchase needed</Text>
        <Text style={[styles.small, { color: colors.accentActive }]}>Official rules ›</Text>
      </Pressable>

      {sheet === 'check' && (
        <PrizeCheckSheet
          onClose={() => setSheet(null)}
          onRules={() => setSheet('rules')}
          onDone={() => {
            setSheet(null);
            load();
          }}
        />
      )}
      {sheet === 'rules' && (
        <PrizeRulesSheet lines={lines} challengeName={challengeName ?? 'This challenge'} sponsorName={sponsor?.name ?? null} startsAt={startsAt} endsAt={endsAt} onClose={() => setSheet(null)} />
      )}
      {moment && !sheet && (
        <PrizeMoment
          prize={moment}
          next={moment.goal != null ? nextLine : null}
          onClose={() => setMoment(null)}
          onCheck={() => {
            setMoment(null);
            setSheet('check');
          }}
        />
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { flex: 1, fontSize: 11, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), textTransform: 'uppercase' },
    line: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
    who: { width: 132, fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.7) },
    what: { flex: 1, fontSize: 15, color: colors.text },
    prize: { gap: 6, paddingBottom: 4 },
    prizeTitle: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    place: { fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.55) },
    codeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    codeBox: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', backgroundColor: colors.surface },
    code: { flex: 1, fontFamily: font.heading, fontSize: 17, letterSpacing: 1, color: colors.text },
    use: { minHeight: 44, flexDirection: 'row', gap: 6, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    useText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#fff' },
    detail: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    goals: { gap: 8, paddingTop: 4 },
    track: { height: 10, borderRadius: 5, marginHorizontal: 12, marginVertical: 8, backgroundColor: withAlpha(colors.text, 0.1) },
    fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 5 },
    gift: { position: 'absolute', top: -8, width: 26, height: 26, marginLeft: -13, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    goalRow: { flexDirection: 'row', gap: 8 },
    goalCell: { flex: 1, gap: 2 },
    goalNum: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    goalWhat: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    rulesRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, paddingTop: 4, minHeight: 32, alignItems: 'center' },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
  });
}
