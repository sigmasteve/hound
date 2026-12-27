import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPasteInviteOverview, type PasteInviteOverview } from '../invites/pendingInvite';

// Admin → Overview → Status → Invites that survive the install (0484): an
// invite pasted on the welcome screen (the website copies it when Get Hound
// is tapped) or a link tapped signed out, used as they signed in. The last
// 30 days, test accounts left out.

const KIND: Record<string, string> = { friend: 'A friend', challenge: 'A challenge', club: 'A club' };
const HOW: Record<string, string> = { paste: 'Pasted', link: 'Link tapped' };

// The fold's one line: "9 used · 6 new people came in on one".
export function pasteInviteSummary(d: PasteInviteOverview): string {
  if (d.used === 0) return 'No invites used yet';
  return `${d.used} used · ${d.new_connected} new ${d.new_connected === 1 ? 'person' : 'people'} came in on one`;
}

export function PasteInviteAdminCard({ onLoaded }: { onLoaded?: (d: PasteInviteOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PasteInviteOverview | null | undefined>(undefined);

  const load = useCallback(() => {
    getPasteInviteOverview()
      .then((d) => {
        setData(d);
        if (d) onLoaded?.(d);
      })
      .catch(() => setData(null));
  }, [onLoaded]);
  useFocusEffect(load);

  const rows: [string, string][] = data
    ? [
        ['Invites used', `${data.used}`],
        ['Didn’t work (ended, full or mistyped)', `${data.failed}`],
        ['Took the fast lane (Health and a username)', `${data.lane}`],
        ...data.by_kind.map((k): [string, string] => [KIND[k.kind] ?? k.kind, `${k.used}`]),
        ...data.by_how.map((h): [string, string] => [HOW[h.how] ?? h.how, `${h.used}`]),
        [
          'New accounts that came in on an invite',
          `${data.new_connected} of ${data.new_people}${data.new_people > 0 ? ` (${Math.round((data.new_connected / data.new_people) * 100)}%)` : ''}`,
        ],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Invites that survive the install</Text>
      <Text style={styles.small}>
        Get Hound on an invite page copies the invite; Paste on the welcome screen keeps it, and it&rsquo;s used as they sign in. Last{' '}
        {data?.days ?? 30} days, test accounts left out.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0484_paste_invite.sql to see these numbers.</Text>
      ) : (
        rows.map(([k, v]) => (
          <View key={k} style={styles.row}>
            <Text style={styles.label}>{k}</Text>
            <Text style={styles.value}>{v}</Text>
          </View>
        ))
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}
