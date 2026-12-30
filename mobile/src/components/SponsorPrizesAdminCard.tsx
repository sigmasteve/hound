import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPrizesOverview, type PrizesOverview } from '../sponsors/sponsorPrizes';

// Admin → Overview → Games → Sponsor prizes (0391): every Global with
// prizes from its sponsor, how many won, saw, copied their code and opened
// the sponsor's page, and any Global short of codes. The prizes themselves
// are set on the Global's sponsor button (Publish → Challenges) or in Create.
export function SponsorPrizesAdminCard({ onChanged }: { onChanged?: (o: PrizesOverview | null) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<PrizesOverview | null | undefined>(undefined);

  useEffect(() => {
    getPrizesOverview()
      .then((v) => {
        setO(v);
        onChanged?.(v);
      })
      .catch(() => setO(null));
  }, [onChanged]);

  if (o === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!o || o.globals.length === 0) {
    return (
      <Text style={styles.note}>
        No Global has sponsor prizes yet. Add them on a Global’s sponsor button (Publish → Challenges) or in Create: a gift card for the top places with a code each, or one code for everyone who plays.
      </Text>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.totals}>
        {(
          [
            ['Won', o.won],
            ['Saw it', o.seen],
            ['Copied', o.copied],
            ['Opened', o.visited],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={styles.total}>
            <Text style={styles.big}>{v.toLocaleString()}</Text>
            <Text style={styles.small}>{k}</Text>
          </View>
        ))}
      </View>
      {o.globals.map((g) => (
        <View key={g.id} style={styles.row}>
          <Text style={styles.name}>
            {g.name}
            {g.sponsor ? <Text style={styles.sponsor}>{`  ${g.sponsor}`}</Text> : null}
          </Text>
          <Text style={styles.note} numberOfLines={2}>
            {g.titles}
          </Text>
          <Text style={styles.note}>
            {g.given
              ? `Given · ${g.won} won · ${g.seen} saw · ${g.copied} copied · ${g.visited} opened`
              : `Ends ${new Date(g.endsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${g.codesLeft} ${g.codesLeft === 1 ? 'code' : 'codes'} ready`}
          </Text>
          {(g.goals ?? 0) > 0 && <Text style={styles.note}>{`${g.goals} goal ${g.goals === 1 ? 'prize' : 'prizes'}, given as people reach them`}</Text>}
          {(g.waiting ?? 0) > 0 && <Text style={styles.note}>{`${g.waiting} ${g.waiting === 1 ? 'winner hasn’t' : 'winners haven’t'} ticked 18+ yet, so no code shows`}</Text>}
          {g.short > 0 && (
            <Text style={[styles.note, { color: colors.amber }]}>
              {g.given ? `${g.short} ${g.short === 1 ? 'winner is' : 'winners are'} waiting for a code: add them on its sponsor button` : `${g.short} more ${g.short === 1 ? 'code' : 'codes'} needed for its places`}
            </Text>
          )}
        </View>
      ))}
      {o.taxPeople && o.taxPeople.length > 0 && (
        <View style={styles.row}>
          <Text style={styles.name}>{`$2,000 or more in prizes, ${o.taxYear ?? new Date().getFullYear()}`}</Text>
          {o.taxPeople.map((t) => (
            <Text key={t.userId} style={styles.note}>{`${t.name} · $${(t.cents / 100).toLocaleString()}`}</Text>
          ))}
          <Text style={styles.note}>Prizes past $600 a year need a 1099 from whoever gives them (usually the brand). Hound has no address or tax number for these people: ask your accountant before reaching out.</Text>
        </View>
      )}
      <Text style={styles.note}>The sponsor’s report has these counts too. Who won is here only, never on the report.</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    totals: { flexDirection: 'row', gap: 8 },
    total: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    big: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    row: { gap: 3, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    name: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    sponsor: { fontFamily: font.body, fontSize: 13, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
  });
}
