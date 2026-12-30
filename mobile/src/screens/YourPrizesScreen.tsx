import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon, GiftIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { BackRow } from '../components/HomeButton';
import { PrizeCheckSheet } from '../components/PrizeSheets';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { expiryText, getMyPrizes, noteSponsorPrize, prizeWho, type MyPrize } from '../sponsors/sponsorPrizes';

// Your prizes (0532, GV5): every sponsor prize you've won, newest first,
// each with its code to copy and Use it, or Get my code until the one-time
// 18+ tick. Codes stay here after a challenge's page is gone.
export function YourPrizesScreen({ onBack, onOpenChallenge }: { onBack: () => void; onOpenChallenge: (id: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [prizes, setPrizes] = useState<MyPrize[] | null>(null);
  const [check, setCheck] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const load = useCallback(() => {
    getMyPrizes()
      .then((p) => setPrizes(p?.prizes ?? []))
      .catch(() => setPrizes((x) => x ?? []));
  }, []);
  useFocusEffect(load);

  const copy = (m: MyPrize) => {
    if (!m.code) return;
    Clipboard.setStringAsync(m.code).catch(() => {});
    noteSponsorPrize(m.id, 'copy');
    setCopied(m.id);
    setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 2000);
  };
  const open = (m: MyPrize, url: string | null) => {
    if (!url) return;
    noteSponsorPrize(m.id, 'visit');
    Linking.openURL(url).catch(() => {});
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <BackRow label="Back" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Your prizes</Text>
        {prizes == null ? (
          <ActivityIndicator color={colors.accent} />
        ) : prizes.length === 0 ? (
          <View style={styles.empty}>
            <GiftIcon size={48} color={withAlpha(colors.text, 0.35)} weight="duotone" />
            <Text style={styles.muted}>Prizes from a Global’s sponsor land here when you win one.</Text>
          </View>
        ) : (
          prizes.map((m) => {
            const tint = m.color || colors.amber;
            const isLink = m.kind === 'card' && !!m.code && /^https:\/\//.test(m.code);
            const exp = expiryText(m.expires, m.kind);
            const gone = !!m.expires && new Date(`${m.expires}T23:59:59`).getTime() < Date.now();
            return (
              <Card key={m.id} elevated={false} style={[styles.card, { borderColor: withAlpha(tint, 0.45), opacity: gone ? 0.55 : 1 }]}>
                <View style={styles.head}>
                  <View style={[styles.giftBall, { backgroundColor: withAlpha(tint, 0.15) }]}>
                    <GiftIcon size={22} color={tint} weight="fill" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.prizeTitle}>{m.title}</Text>
                    <Pressable onPress={() => m.challengeId && onOpenChallenge(m.challengeId)} accessibilityRole="link">
                      <Text style={styles.muted} numberOfLines={1}>
                        {[m.sponsor, m.goal != null ? 'goal reached' : m.place != null && !m.everyone ? prizeWho({ everyone: false, from: m.place, to: m.place }) : 'for playing', m.challenge].filter(Boolean).join(' · ')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
                {m.check ? (
                  <Pressable onPress={() => setCheck(true)} style={[styles.btn, { backgroundColor: tint }]} accessibilityRole="button">
                    <LockSimpleIcon size={16} color="#fff" weight="bold" />
                    <Text style={styles.btnText}>Get my code</Text>
                  </Pressable>
                ) : m.code ? (
                  <View style={styles.row}>
                    {!isLink && (
                      <Pressable onPress={() => copy(m)} style={[styles.codeBox, { borderColor: withAlpha(tint, 0.6) }]} accessibilityRole="button" accessibilityLabel={`Your code ${m.code}. Copy it.`}>
                        <Text style={styles.code} selectable numberOfLines={1}>
                          {m.code}
                        </Text>
                        {copied === m.id ? <CheckIcon size={18} color={colors.green} weight="bold" /> : <CopyIcon size={18} color={withAlpha(colors.text, 0.6)} />}
                      </Pressable>
                    )}
                    {(isLink || !!m.link) && !gone && (
                      <Pressable onPress={() => open(m, isLink ? m.code : m.link)} style={[styles.btn, { backgroundColor: tint }, isLink && { flex: 1 }]} accessibilityRole="link">
                        <Text style={styles.btnText}>{isLink ? 'Open my gift card ›' : m.kind === 'ship' ? 'Claim it ›' : 'Use it ›'}</Text>
                      </Pressable>
                    )}
                  </View>
                ) : (
                  <Text style={styles.muted}>Your code is on its way. Check back soon.</Text>
                )}
                {(!!exp || !!m.detail) && <Text style={styles.muted}>{[gone ? 'Expired' : exp, m.detail].filter(Boolean).join(' · ')}</Text>}
              </Card>
            );
          })
        )}
      </ScrollView>
      {check && (
        <PrizeCheckSheet
          onClose={() => setCheck(false)}
          onRules={() => {}}
          onDone={(p) => {
            setCheck(false);
            if (p) setPrizes(p.prizes);
            else load();
          }}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 12, paddingBottom: 48 },
    title: { fontFamily: font.heading, fontSize: 26, color: colors.text },
    empty: { alignItems: 'center', gap: 10, paddingVertical: 40 },
    muted: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    card: { gap: 10, borderWidth: 1 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    giftBall: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
    prizeTitle: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    codeBox: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed' },
    code: { flex: 1, fontFamily: font.heading, fontSize: 17, letterSpacing: 1, color: colors.text },
    btn: { minHeight: 44, flexDirection: 'row', gap: 6, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    btnText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#fff' },
  });
}
