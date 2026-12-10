import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import type { RootStackParamList } from '../navigation/types';
import { dateWords, getSponsorIndex, type SponsorIndexRow } from '../sponsors/sponsorReport';

// Admin → Overview → Games → Sponsor reports (0370): every sponsor in one
// list, each opening its full report (its games and its Globals) with
// Share PDF. A sponsor whose game or Global ended without a report sent
// says so first.

export function sponsorReportsSummary(rows: SponsorIndexRow[]): string {
  const active = rows.filter((r) => !r.archived);
  const live = active.reduce((a, r) => a + (r.live > 0 ? 1 : 0), 0);
  const due = rows.filter((r) => r.due).length;
  return `${active.length} ${active.length === 1 ? 'sponsor' : 'sponsors'} · ${live} live${due ? ` · ${due} ${due === 1 ? 'report' : 'reports'} to send` : ''}`;
}

export function SponsorReportsCard({ onChanged }: { onChanged?: (rows: SponsorIndexRow[]) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [rows, setRows] = useState<SponsorIndexRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  useFocusEffect(
    useCallback(() => {
      getSponsorIndex()
        .then((r) => {
          setRows(r);
          setError(null);
          changed.current?.(r);
        })
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not load them.'));
    }, []),
  );

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={text.h4}>Sponsor reports</Text>
      <Text style={styles.note}>
        Each sponsor’s report: every game it’s on and every Global it sponsors, for any dates, with what they paid and Share PDF to send them.
      </Text>
      <Pressable onPress={() => navigation.navigate('SponsorFinance')} style={styles.finance} accessibilityRole="button">
        <Text style={styles.financeText}>Sponsor finances: paid, owed and their value</Text>
        <CaretRightIcon size={16} color={colors.accentActive} />
      </Pressable>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !rows ? (
        <ActivityIndicator color={colors.accent} />
      ) : rows.length === 0 ? (
        <Text style={styles.note}>No sponsors yet. Add one in Publish → Sponsors.</Text>
      ) : (
        rows.map((r) => (
          <Pressable
            key={r.id}
            onPress={() => navigation.navigate('SponsorReport', { sponsorId: r.id })}
            style={[styles.row, r.archived && { opacity: 0.55 }]}
            accessibilityRole="button"
            accessibilityLabel={`${r.name} report`}
          >
            {r.logo ? <Image source={{ uri: r.logo }} style={styles.logo} /> : <View style={[styles.logo, { backgroundColor: r.color }]} />}
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {r.name}
                {r.archived ? ' (archived)' : ''}
              </Text>
              {r.due ? (
                <Text style={[styles.line, { color: colors.amber }]} numberOfLines={1}>
                  Report to send: {r.due.name} ended {dateWords(r.due.endedAt)}
                </Text>
              ) : null}
              <Text style={styles.line} numberOfLines={1}>
                {r.live > 0 ? `${r.live} live · ` : ''}
                {r.views7d.toLocaleString()} seen this week · {r.taps7d} taps
                {r.lastSent ? ` · sent ${dateWords(r.lastSent)}` : ''}
              </Text>
            </View>
            <CaretRightIcon size={16} color={withAlpha(colors.text, 0.45)} />
          </Pressable>
        ))
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    logo: { width: 34, height: 34, borderRadius: 8 },
    finance: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.12) },
    financeText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.accentActive },
    name: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    line: { fontSize: 12.5, color: withAlpha(colors.text, 0.62) },
  });
}
