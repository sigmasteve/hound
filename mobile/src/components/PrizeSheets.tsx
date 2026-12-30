import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CheckSquareIcon, CopyIcon, GiftIcon, SquareIcon, XIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';
import {
  confirmPrizes,
  countryName,
  dollars,
  expiryText,
  noteSponsorPrize,
  prizeWho,
  type MyPrize,
  type MyPrizes,
  type PrizeLine,
} from '../sponsors/sponsorPrizes';

// The sheets around a sponsor prize (0532, GV2-GV4 on the design canvas):
// the one-time 18+ tick, the official rules, and the moment a prize lands.

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
            <XIcon size={18} color={withAlpha(colors.text, 0.5)} />
          </Pressable>
          {children}
        </View>
      </View>
    </Modal>
  );
}

// "I'm 18 or older" and the rules, once (Steve: a plain tick, no
// birthdate, no address). The country is the phone's, shown, not asked.
export function PrizeCheckSheet({ onDone, onClose, onRules }: { onDone: (p: MyPrizes | null) => void; onClose: () => void; onRules: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [adult, setAdult] = useState(false);
  const [rules, setRules] = useState(false);
  const [country, setCountry] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc('my_country').then(
      ({ data }) => setCountry((data as { name?: string | null } | null)?.name ?? null),
      () => {},
    );
  }, []);

  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      onDone(await confirmPrizes());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That didn’t go through. Try again.');
      setBusy(false);
    }
  };

  const Box = ({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) => (
    <Pressable onPress={() => set(!on)} style={styles.tick} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      {on ? <CheckSquareIcon size={26} color={colors.accentActive} weight="fill" /> : <SquareIcon size={26} color={withAlpha(colors.text, 0.5)} />}
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );

  return (
    <Sheet onClose={onClose}>
      <View style={styles.center}>
        <GiftIcon size={44} color={colors.amber} weight="duotone" />
        <Text style={styles.title}>Before your first prize</Text>
      </View>
      <Box on={adult} set={setAdult}>
        <Text style={styles.tickText}>I’m 18 or older</Text>
      </Box>
      <Box on={rules} set={setRules}>
        <Text style={styles.tickText}>
          I agree to the{' '}
          <Text style={[styles.tickText, { color: colors.accentActive }]} onPress={onRules}>
            official rules
          </Text>
        </Text>
      </Box>
      {!!country && <Text style={styles.note}>Your phone says you’re in {country}. Some prizes are only for some countries.</Text>}
      {!!err && <Text style={[styles.note, { color: colors.amber }]}>{err}</Text>}
      <Button label={busy ? 'One moment…' : 'Get my code'} variant="primary" block disabled={!adult || !rules || busy} onPress={go} />
      <Text style={styles.note}>Under 18? You still play, and everything you do still counts. Prizes are for adults.</Text>
    </Sheet>
  );
}

// The official rules, made from the prize settings (GV4): who runs it, who
// can win, how, the prizes, no purchase, and that Apple and Google aren't
// involved (Apple asks for that line in the app).
export function PrizeRulesSheet({
  lines,
  challengeName,
  sponsorName,
  startsAt,
  endsAt,
  onClose,
}: {
  lines: PrizeLine[];
  challengeName: string;
  sponsorName: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null);
  const goals = lines.filter((l) => l.goal != null);
  const places = lines.filter((l) => l.goal == null);
  const where = Array.from(new Set(lines.flatMap((l) => l.countries ?? [])));
  const anywhere = lines.some((l) => !l.countries || l.countries.length === 0);
  const total = lines.every((l) => l.value != null) ? lines.reduce((s, l) => s + (l.value ?? 0), 0) : null;
  const sec = (h: string, t: string) => (
    <View style={{ gap: 3 }} key={h}>
      <Text style={styles.secHead}>{h}</Text>
      <Text style={styles.secText}>{t}</Text>
    </View>
  );
  return (
    <Sheet onClose={onClose}>
      <Text style={styles.title}>Official rules</Text>
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
        <Text style={styles.note}>
          {challengeName}
          {startsAt && endsAt ? ` · ${day(startsAt)} to ${day(endsAt)}` : ''}
        </Text>
        {sec('WHO RUNS IT', `W Consulting Services, LLC (Hound) runs this challenge.${sponsorName ? ` ${sponsorName} gives the prizes.` : ''}`)}
        {sec(
          'WHO CAN WIN',
          `People 18 or older${where.length ? (anywhere ? `; some prizes only in ${countryName(where.join(', '))}` : ` in ${countryName(where.join(', '))}`) : ''}. Test accounts can’t win. Where you are is read from your phone’s settings.`,
        )}
        {sec(
          'HOW TO WIN',
          [
            goals.length ? `Reach ${goals.map((g) => prizeWho({ ...g, unit: g.unit })).map((s) => s.replace(/^Reach /, '')).join(', ')} while the challenge runs, counted the way its page counts.` : '',
            places.some((p) => !p.everyone) ? 'Places are the final board when it ends. Tied players all win the place they share.' : '',
            places.some((p) => p.everyone) ? 'Everyone who moves in it wins the prize for playing.' : '',
          ]
            .filter(Boolean)
            .join(' '),
        )}
        {sec(
          'PRIZES',
          lines
            .map((l) => `${prizeWho(l)}: ${l.title}${l.value != null ? ` (${dollars(l.value)})` : ''}${l.kind === 'ship' ? ', mailed by the sponsor' : ''}${expiryText(l.expires, l.kind) ? `, ${expiryText(l.expires, l.kind)!.toLowerCase()}` : ''}`)
            .join(' · ') + (total != null && total > 0 ? `. Most a person can win: ${dollars(total)}.` : '.'),
        )}
        {sec('NO PURCHASE NEEDED', 'Buying anything in Hound never helps you win. Bones and Paw Coins can’t be turned into a prize.')}
        {sec('YOUR DETAILS', 'Hound never asks for your address. A mailed prize is claimed on the sponsor’s own page with your code. The sponsor sees counts only, never who you are or your health data.')}
        {sec('NOT APPLE OR GOOGLE', 'Apple and Google don’t sponsor this challenge and aren’t involved with it in any way.')}
        {sec('QUESTIONS', 'Write to support@houndchallenge.net.')}
      </ScrollView>
      <Button label="Done" block onPress={onClose} />
    </Sheet>
  );
}

// The moment a prize lands (GV2): the gift, what it is, the code to copy,
// Use it (or Claim it for a mailed one), its expiry, and the next goal.
export function PrizeMoment({ prize, next, onClose, onCheck }: { prize: MyPrize; next?: string | null; onClose: () => void; onCheck: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [copied, setCopied] = useState(false);
  const tint = prize.color || colors.amber;
  const exp = expiryText(prize.expires, prize.kind);
  const isLink = prize.kind === 'card' && !!prize.code && /^https:\/\//.test(prize.code);
  useEffect(() => {
    if (!prize.seen) noteSponsorPrize(prize.id, 'seen');
  }, [prize.id, prize.seen]);
  const open = () => {
    const url = isLink ? prize.code! : prize.link;
    if (!url) return;
    noteSponsorPrize(prize.id, 'visit');
    Linking.openURL(url).catch(() => {});
  };
  return (
    <Sheet onClose={onClose}>
      <View style={styles.center}>
        <View style={[styles.giftBall, { backgroundColor: withAlpha(tint, 0.15) }]}>
          <GiftIcon size={46} color={tint} weight="duotone" />
        </View>
        <Text style={styles.title}>
          {prize.goal != null ? 'You reached it!' : prize.place != null ? `You finished #${prize.place}` : 'For playing'}
        </Text>
        <Text style={styles.big}>{prize.title}</Text>
        {!!prize.sponsor && <Text style={styles.note}>From {prize.sponsor}</Text>}
      </View>
      {prize.check ? (
        <Button label="Get my code" variant="primary" block onPress={onCheck} />
      ) : prize.code && !isLink ? (
        <Pressable
          onPress={() => {
            Clipboard.setStringAsync(prize.code!).catch(() => {});
            noteSponsorPrize(prize.id, 'copy');
            setCopied(true);
          }}
          style={[styles.codeBox, { borderColor: withAlpha(tint, 0.7) }]}
          accessibilityRole="button"
          accessibilityLabel={`Your code ${prize.code}. Copy it.`}
        >
          <Text style={styles.code} selectable numberOfLines={1}>
            {prize.code}
          </Text>
          {copied ? <CheckIcon size={20} color={colors.green} weight="bold" /> : <CopyIcon size={20} color={withAlpha(colors.text, 0.6)} />}
        </Pressable>
      ) : !prize.code ? (
        <Text style={styles.note}>Your code is on its way. It shows here and in Your prizes once it’s ready.</Text>
      ) : null}
      {!prize.check && (isLink || (prize.code && prize.link)) && (
        <Button label={isLink ? 'Open my gift card' : prize.kind === 'ship' ? `Claim it at ${prize.sponsor ?? 'their site'}` : `Use it at ${prize.sponsor ?? 'their site'}`} variant="primary" block onPress={open} />
      )}
      {!!exp && <Text style={[styles.note, { textAlign: 'center' }]}>{exp} · it stays in Your prizes</Text>}
      {!!next && (
        <View style={styles.next}>
          <GiftIcon size={18} color={tint} />
          <Text style={styles.secText}>Next: {next}</Text>
        </View>
      )}
    </Sheet>
  );
}

export function PrizeLoading() {
  const { colors } = useTheme();
  return <ActivityIndicator color={colors.accent} />;
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 36, gap: 12 },
    close: { position: 'absolute', top: 14, right: 16, zIndex: 2, padding: 4 },
    center: { alignItems: 'center', gap: 6 },
    giftBall: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: font.heading, fontSize: 20, color: colors.text, textAlign: 'center' },
    big: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text, textAlign: 'center' },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    tick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15) },
    tickText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    secHead: { fontSize: 11, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    secText: { fontSize: 14, lineHeight: 20, color: colors.text },
    codeBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed' },
    code: { flex: 1, fontFamily: font.heading, fontSize: 20, letterSpacing: 1.5, color: colors.text },
    next: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
  });
}
