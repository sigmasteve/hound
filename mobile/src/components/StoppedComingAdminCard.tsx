import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BellSlashIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Avatar } from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import type { AdminUserSummary } from '../admin/adminApi';
import { getStoppedComing, type StoppedComing, type StreakHow } from '../admin/personPage';

// People → Growth → Stopped coming (0529): people who opened Hound on 3 or
// more days in the 4 weeks before the last week (or two) and not since, most
// regular first. Opens are Return rates' (0509). A row opens their page.

const QUIETS = [7, 14] as const;
const LAST_DID: Record<Exclude<StreakHow, null | 'freeze'>, string> = { move: 'moved', game: 'played', fast: 'fasted' };

function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function StoppedComingAdminCard({
  onLoaded,
  onOpenUser,
}: {
  onLoaded?: (o: StoppedComing) => void;
  onOpenUser?: (u: AdminUserSummary) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [quiet, setQuiet] = useState<(typeof QUIETS)[number]>(7);
  const [data, setData] = useState<StoppedComing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getStoppedComing(quiet)
      .then((o) => {
        setData(o);
        setError(null);
        if (quiet === 7) loaded.current?.(o);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load who stopped coming.'));
  }, [quiet]);
  useFocusEffect(load);

  const people = data ? (all ? data.people : data.people.slice(0, 15)) : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={[text.h4, { flex: 1 }]}>Stopped coming</Text>
        {QUIETS.map((q) => (
          <Pressable
            key={q}
            onPress={() => setQuiet(q)}
            style={[styles.chip, quiet === q && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: quiet === q }}
          >
            <Text style={[styles.chipText, quiet === q && { color: '#fff' }]}>{q} days</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>
        Opened Hound on 3 or more days in the 4 weeks before, and not in the last {quiet} days. Test accounts, the
        default friend and accounts made in Hound Legends are left out.
      </Text>
      {error ? (
        <Text style={[styles.note, { color: colors.amber }]}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={styles.bigRow}>
            <Text style={styles.big}>{data.count}</Text>
            <Text style={styles.note}>
              of {data.regulars} who were regulars{data.regulars > 0 ? ` (${Math.round((data.count / data.regulars) * 100)}%)` : ''}
            </Text>
          </View>
          {people.length === 0 ? (
            <Text style={styles.note}>Nobody. Everyone who came regularly has been back.</Text>
          ) : (
            people.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => onOpenUser?.(p)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`${p.displayName}, last open ${p.lastOpen ? shortDay(p.lastOpen) : 'unknown'}`}
              >
                <Avatar initials={p.displayInitials} tint={TINT_A} size={32} fontSize={12} frameId={p.frameId} backgroundId={p.backgroundId} iconId={p.iconId} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.displayName}
                  </Text>
                  <Text style={styles.note} numberOfLines={2}>
                    Opened {p.daysBefore} days
                    {p.lastKept?.how && p.lastKept.how !== 'freeze' ? ` · ${LAST_DID[p.lastKept.how]} ${shortDay(p.lastKept.day)}` : ''}
                    {p.best ? ` · best streak ${p.best}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text style={styles.side}>{p.lastOpen ? shortDay(p.lastOpen) : '–'}</Text>
                  {!p.push && <BellSlashIcon size={13} color={withAlpha(colors.text, 0.5)} />}
                </View>
              </Pressable>
            ))
          )}
          {data.people.length > 15 && (
            <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button">
              <Text style={styles.more}>{all ? 'Show fewer' : `Show all ${data.people.length}`}</Text>
            </Pressable>
          )}
          <Text style={styles.note}>“Opened 17 days” counts the 4 weeks before they went quiet. The date is their last open. A bell with a line through it: no push reaches them, so only email can.</Text>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    big: { fontFamily: font.heading, fontSize: 28, color: colors.text },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.1),
    },
    name: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    side: { fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: withAlpha(colors.text, 0.08),
    },
    chipOn: { backgroundColor: colors.accent },
    chipText: { fontSize: 12, fontFamily: font.heading, color: colors.text },
    more: { fontSize: 13, fontFamily: font.heading, color: colors.accent },
  });
}
