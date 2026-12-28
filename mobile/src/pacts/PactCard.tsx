import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CalendarStarIcon, ConfettiIcon, HandshakeIcon, PawPrintIcon, SnowflakeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { pactSpan, shortDate, type PactProgress, type PactState } from './pactApi';

// A pact on the Hound streak sheet and Pair streaks (NY2-NY4 on the design
// canvas): its two badges, seven paws for the days in a row, and the whole
// pact as a bar. Pictures first: the words are the name, the dates and who.

const GOLD = '#f2b84b';
const ICE = '#5aa9ff';

function wholeLabel(p: PactState): string {
  const [ys, ms, ds] = p.startsOn.split('-').map(Number);
  const [ye, me, de] = p.endsOn.split('-').map(Number);
  const lastOfMonth = new Date(ye, me, 0).getDate();
  if (ys === ye && ms === me && ds === 1 && de === lastOfMonth) {
    return `All of ${new Date(ys, ms - 1, 1).toLocaleDateString(undefined, { month: 'long' })}`;
  }
  return 'Every day';
}

export function PactCard({
  pact,
  pairId,
  onMakePact,
}: {
  pact: PactState;
  // On a pair's card: only that pair's progress.
  pairId?: string;
  onMakePact?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const seven = pact.stops.find((s) => s.days != null) ?? null;
  const whole = pact.stops.find((s) => s.days == null) ?? null;
  const need = seven?.days ?? 7;
  const started = pact.today >= pact.startsOn;
  const { total, sofar } = pactSpan(pact);

  const rows: { key: string; who: string; p: PactProgress }[] = pairId
    ? pact.pairs.filter((x) => x.id === pairId).map((x) => ({ key: x.id, who: `With ${x.name.split(' ')[0]}`, p: x }))
    : [{ key: 'solo', who: 'Your streak', p: pact.solo }, ...pact.pairs.map((x) => ({ key: x.id, who: `With ${x.name.split(' ')[0]}`, p: x }))];
  const best = rows.reduce<PactProgress | null>((a, r) => (!a || r.p.best > a.best ? r.p : a), null);

  const badge = (earned: boolean, Icon: typeof HandshakeIcon, label: string) => (
    <View style={styles.badge}>
      <View style={[styles.badgeDisc, earned ? { backgroundColor: GOLD, borderColor: GOLD } : { borderColor: withAlpha(GOLD, 0.55) }]}>
        <Icon size={22} color={earned ? '#2a1a00' : GOLD} weight={earned ? 'fill' : 'bold'} />
      </View>
      <Text style={[styles.badgeText, earned && { color: GOLD }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  return (
    <View style={[styles.card, { borderColor: withAlpha(GOLD, 0.45), backgroundColor: withAlpha(GOLD, 0.07) }]}>
      <View style={styles.head}>
        <ConfettiIcon size={22} color={GOLD} weight="fill" />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{pact.name}</Text>
          <Text style={styles.sub}>
            {shortDate(pact.startsOn)} to {shortDate(pact.endsOn)}
            {pact.line ? ` · ${pact.line}` : ''}
          </Text>
        </View>
        {seven && badge(seven.earned, HandshakeIcon, `${need} days`)}
        {whole && badge(whole.earned, CalendarStarIcon, wholeLabel(pact).replace(/^All of /, ''))}
      </View>

      {started &&
        rows.map((r) => {
          const filled = seven?.earned && r.p.best >= need ? need : Math.min(r.p.run, need);
          const held = r.p.days[r.p.days.length - 1] === 'held' || r.p.days[r.p.days.length - 2] === 'held';
          return (
            <View key={r.key} style={styles.pawRow}>
              <Text style={styles.who} numberOfLines={1}>
                {r.who}
              </Text>
              <View style={styles.paws}>
                {Array.from({ length: need }, (_, i) => (
                  <PawPrintIcon key={i} size={17} color={i < filled ? GOLD : withAlpha(colors.text, 0.2)} weight={i < filled ? 'fill' : 'regular'} />
                ))}
              </View>
              {held && <SnowflakeIcon size={14} color={ICE} weight="bold" />}
            </View>
          );
        })}

      {started && whole && best && (
        <View style={{ gap: 4 }}>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(sofar / total) * 100}%`, backgroundColor: best.allOk ? GOLD : withAlpha(colors.text, 0.25) }]} />
          </View>
          <Text style={styles.sub}>
            {wholeLabel(pact)}: {best.allOk ? `${sofar} of ${total}` : 'missed a day, the 7 still counts'}
          </Text>
        </View>
      )}

      {onMakePact && pact.asking && (
        <Pressable style={styles.btn} onPress={onMakePact} accessibilityRole="button">
          <HandshakeIcon size={17} color="#2a1a00" weight="bold" />
          <Text style={styles.btnText}>Make a pact with a friend</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { fontFamily: font.headingSemibold, fontSize: 15.5, color: colors.text },
    sub: { fontSize: 12, lineHeight: 16, color: withAlpha(colors.text, 0.62) },
    badge: { alignItems: 'center', gap: 3, width: 58 },
    badgeDisc: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontSize: 10.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    pawRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    who: { width: 86, fontSize: 12.5, color: withAlpha(colors.text, 0.8) },
    paws: { flexDirection: 'row', gap: 5 },
    barTrack: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4 },
    btn: { height: 40, borderRadius: 20, backgroundColor: GOLD, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    btnText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#2a1a00' },
  });
}
