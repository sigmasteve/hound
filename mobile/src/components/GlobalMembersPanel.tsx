import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { TextField } from './TextField';
import { Avatar } from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { Button } from './Button';
import { addGlobalMember, getGlobalMembers, searchUsers, type AdminUserSummary, type GlobalMember } from '../admin/adminApi';

// Admin → Publish → a Global challenge → its members (0296; Steve, Nov
// 2026): everyone in it, most synced first, with how they joined, what
// they've synced and when they last opened Hound. A tap opens their page.
// While it's running, "Add a person" finds someone by name and adds them.

const HOW: Record<GlobalMember['how'], string> = {
  self: 'Joined',
  auto: 'Put in by Hound',
  power: 'Added as a power user',
  admin: 'Added by an admin',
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
  open,
  onOpenUser,
  onChanged,
}: {
  challengeId: string;
  // Still running: people can be added.
  open: boolean;
  // Someone was added (the "N joined" count changes).
  onChanged: () => void;
  // "steps" or "Move points" (the challenge's own word).
  word: string;
  onOpenUser: (user: AdminUserSummary) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [members, setMembers] = useState<GlobalMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // Add a person: the search, its results, the push switch, who's being added.
  const [find, setFind] = useState('');
  const [found, setFound] = useState<AdminUserSummary[] | null>(null);
  const [push, setPush] = useState(true);
  const [adding, setAdding] = useState<string | null>(null);

  const load = useCallback(() => {
    let live = true;
    getGlobalMembers(challengeId)
      .then((m) => live && setMembers(m))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the members.'));
    return () => {
      live = false;
    };
  }, [challengeId]);
  useEffect(load, [load]);

  // Search as they type (a short wait so each letter isn't a request).
  useEffect(() => {
    const q = find.trim();
    if (q.length < 2) {
      setFound(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      searchUsers(q, 0, 8)
        .then((r) => live && setFound(r))
        .catch(() => live && setFound([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [find]);

  const add = (u: AdminUserSummary) => {
    setAdding(u.id);
    addGlobalMember(challengeId, u.id, push)
      .then(() => {
        setFind('');
        setFound(null);
        load();
        onChanged();
      })
      .catch((e) => Alert.alert(`Couldn’t add ${u.name}`, e instanceof Error ? e.message : 'Try again.'))
      .finally(() => setAdding(null));
  };

  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!members) return <ActivityIndicator color={colors.accent} />;
  const memberIds = new Set(members.map((m) => m.user.id));
  const addSection = open && (
    <View style={styles.addBox}>
      <TextField label="Add a person" value={find} onChangeText={setFind} placeholder="Name, username or email" autoCapitalize="none" />
      <View style={styles.pushRow}>
        <Text style={[styles.small, { flex: 1 }]}>Send them a push (“You’re in …”)</Text>
        <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={push} onValueChange={setPush} />
      </View>
      {found?.map((u) => (
        <View key={u.id} style={styles.row}>
          <Avatar initials={u.displayInitials} tint={TINT_A} size={28} fontSize={10} frameId={u.frameId} backgroundId={u.backgroundId} iconId={u.iconId} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {u.name}
              {u.displayName !== u.name ? ` (${u.displayName})` : ''}
            </Text>
            <Text style={styles.small} numberOfLines={1}>
              {u.email} · {ago(u.lastActiveAt)}
            </Text>
          </View>
          {memberIds.has(u.id) ? (
            <Text style={styles.small}>In it</Text>
          ) : (
            <Button label={adding === u.id ? 'Adding…' : 'Add'} small variant="primary" disabled={adding !== null} onPress={() => add(u)} />
          )}
        </View>
      ))}
      {found && found.length === 0 && <Text style={styles.small}>No one matches “{find.trim()}”.</Text>}
    </View>
  );
  if (members.length === 0)
    return (
      <View style={styles.panel}>
        {addSection}
        <Text style={styles.small}>No one has joined yet.</Text>
      </View>
    );

  const q = query.trim().toLowerCase();
  const shown = q
    ? members.filter((m) => [m.user.name, m.user.displayName, m.user.email].some((s) => s?.toLowerCase().includes(q)))
    : members;
  const counts = { self: 0, auto: 0, power: 0, admin: 0 };
  members.forEach((m) => (counts[m.how] += 1));
  const synced = members.filter((m) => m.days > 0).length;

  return (
    <View style={styles.panel}>
      {addSection}
      <Text style={styles.small}>
        {members.length} {members.length === 1 ? 'member' : 'members'} · {synced} synced so far · {counts.self} joined, {counts.auto} put in by Hound,{' '}
        {counts.power} added as power users{counts.admin > 0 ? `, ${counts.admin} added by name` : ''}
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
    addBox: { gap: 6, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: withAlpha(colors.text, 0.15) },
    pushRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    rank: { width: 18, textAlign: 'right', fontSize: 12, color: withAlpha(colors.text, 0.5) },
    name: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    total: { fontSize: 14, fontFamily: font.heading, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    error: { fontSize: 13, color: colors.amber },
  });
}
