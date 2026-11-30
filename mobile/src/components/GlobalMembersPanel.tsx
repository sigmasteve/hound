import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { Avatar } from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { getGlobalMembers, type AdminUserSummary, type GlobalMember } from '../admin/adminApi';

// Admin → Publish → a Global challenge → its members (0296; Steve, Nov
// 2026): everyone in it, most synced first, with how they joined, what
// they've synced and when they last opened Hound. A tap opens their page.

const HOW: Record<GlobalMember['how'], string> = {
  self: 'Joined',
  auto: 'Put in by Hound',
  power: 'Added as a power user',
};

function ago(iso: string | null): string {
  if (!iso) return 'never opened';
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return 'active just now';
  if (m < 24 * 60) return `active ${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / (24 * 60));
  return d === 1 ? 'active yesterday' : `active ${d} days ago`;
}

export function GlobalMembersPanel({
  challengeId,
  word,
  onOpenUser,
}: {
  challengeId: string;
  // "steps" or "Move points" (the challenge's own word).
  word: string;
  onOpenUser: (user: AdminUserSummary) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [members, setMembers] = useState<GlobalMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;
    getGlobalMembers(challengeId)
      .then((m) => live && setMembers(m))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the members.'));
    return () => {
      live = false;
    };
  }, [challengeId]);

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!members) return <ActivityIndicator color={colors.accent} />;
  if (members.length === 0) return <Text style={styles.small}>No one has joined yet.</Text>;

  const q = query.trim().toLowerCase();
  const shown = q
    ? members.filter((m) => [m.user.name, m.user.displayName, m.user.email].some((s) => s?.toLowerCase().includes(q)))
    : members;
  const counts = { self: 0, auto: 0, power: 0 };
  members.forEach((m) => (counts[m.how] += 1));
  const synced = members.filter((m) => m.days > 0).length;

  return (
    <View style={styles.panel}>
      <Text style={styles.small}>
        {members.length} {members.length === 1 ? 'member' : 'members'} · {synced} synced so far · {counts.self} joined, {counts.auto} put in by Hound,{' '}
        {counts.power} added as power users
      </Text>
      {members.length > 8 && <TextField label="Find a member" value={query} onChangeText={setQuery} placeholder="Name or email" />}
      {shown.map((m, i) => (
        <Pressable key={m.user.id} onPress={() => onOpenUser(m.user)} style={styles.row} accessibilityRole="button" accessibilityLabel={`Open ${m.user.name}`}>
          <Text style={styles.rank}>{q ? '' : i + 1}</Text>
          <Avatar
            initials={m.user.displayInitials}
            tint={TINT_A}
            size={30}
            fontSize={11}
            frameId={m.user.frameId}
            backgroundId={m.user.backgroundId}
            iconId={m.user.iconId}
          />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {m.user.name}
              {m.user.displayName !== m.user.name ? ` (${m.user.displayName})` : ''}
            </Text>
            <Text style={styles.small} numberOfLines={1}>
              {HOW[m.how]} {new Date(m.joinedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {ago(m.user.lastActiveAt)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.total}>{m.total.toLocaleString()}</Text>
            <Text style={styles.small}>
              {m.days === 0 ? 'nothing yet' : `${word} · ${m.days} ${m.days === 1 ? 'day' : 'days'}`}
            </Text>
          </View>
          <CaretRightIcon size={13} color={withAlpha(colors.text, 0.4)} />
        </Pressable>
      ))}
      {q && shown.length === 0 && <Text style={styles.small}>No member matches “{query.trim()}”.</Text>}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    panel: { gap: 8, paddingLeft: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    rank: { width: 18, textAlign: 'right', fontSize: 12, color: withAlpha(colors.text, 0.5) },
    name: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    total: { fontSize: 14, fontFamily: font.heading, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    error: { fontSize: 13, color: colors.amber },
  });
}
