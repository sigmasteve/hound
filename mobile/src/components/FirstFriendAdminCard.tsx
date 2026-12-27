import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Everyone's first friend (0480). Every new account starts as friends with the
// default friend (profiles.is_default_friend, 0034). Those automatic friends
// can't start a pair streak, a chat or a challenge invite with them, don't see
// their walks and runs, and their pushes to them are held, until the default
// friend starts something with them or marks them a real friend here.
// Admin → Overview → Status → Everyone's first friend: who it is, and (for the
// default friend) every friend with Real on or off, the ones they've played,
// chatted or paired with suggested first.

interface Friend {
  id: string;
  name: string;
  username: string | null;
  real: boolean;
  played: boolean;
  chatted: boolean;
  paired: boolean;
  suggested: boolean;
}
export interface FirstFriendOverview {
  defaults: { id: string; name: string; username: string | null; test: boolean; me: boolean }[];
  meDefault: boolean;
  friends: Friend[];
}

function parse(d: any): FirstFriendOverview {
  return {
    defaults: ((d?.defaults ?? []) as any[]).map((p) => ({
      id: String(p.id),
      name: String(p.name ?? ''),
      username: p.username ?? null,
      test: !!p.test,
      me: !!p.me,
    })),
    meDefault: !!d?.me_default,
    friends: ((d?.friends ?? []) as any[]).map((f) => ({
      id: String(f.id),
      name: String(f.name ?? ''),
      username: f.username ?? null,
      real: !!f.real,
      played: !!f.played,
      chatted: !!f.chatted,
      paired: !!f.paired,
      suggested: !!f.suggested,
    })),
  };
}

export function firstFriendSummary(o: FirstFriendOverview): string {
  const who = o.defaults.map((d) => (d.me ? 'You' : d.name || d.username || 'Someone')).join(', ') || 'Nobody';
  if (!o.meDefault) return `${who} ${o.defaults.length === 1 ? 'is' : 'are'} everyone\u2019s first friend`;
  const real = o.friends.filter((f) => f.real).length;
  const sug = o.friends.filter((f) => f.suggested).length;
  return `You \u00b7 ${real} real of ${o.friends.length}${sug ? ` \u00b7 ${sug} to look at` : ''}`;
}

type Show = 'suggested' | 'real' | 'auto' | 'all';
const SHOWS: { key: Show; label: string }[] = [
  { key: 'suggested', label: 'Suggested' },
  { key: 'real', label: 'Real' },
  { key: 'auto', label: 'Automatic' },
  { key: 'all', label: 'All' },
];

export function FirstFriendAdminCard({ onLoaded }: { onLoaded?: (o: FirstFriendOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<FirstFriendOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [show, setShow] = useState<Show>('suggested');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(40);

  const load = useCallback(() => {
    if (!supabase) return;
    Promise.resolve(supabase.rpc('admin_default_friend_overview'))
      .then(({ data, error }) => {
        if (error) throw new Error(error.message);
        const p = parse(data);
        setO(p);
        setErr(null);
        onLoaded?.(p);
        if (!p.friends.some((f) => f.suggested)) setShow((s) => (s === 'suggested' ? 'real' : s));
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
  }, [onLoaded]);
  useFocusEffect(load);

  const setReal = (ids: string[], real: boolean) => {
    if (!supabase || ids.length === 0) return;
    setBusy(true);
    Promise.resolve(supabase.rpc('default_friend_set_real', { p_friends: ids, p_real: real }))
      .then(({ error }) => {
        if (error) throw new Error(error.message);
        setO((cur) =>
          cur ? { ...cur, friends: cur.friends.map((f) => (ids.includes(f.id) ? { ...f, real, suggested: real ? false : f.played || f.chatted || f.paired } : f)) } : cur,
        );
      })
      .catch((e) => Alert.alert('Friends', e instanceof Error ? e.message : 'Couldn\u2019t save that.'))
      .finally(() => setBusy(false));
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_default_friend_overview') ? 'Run 0480 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const who = o.defaults.length
    ? o.defaults.map((d) => `${d.me ? 'You' : d.name || d.username}${d.test ? ' (test account)' : ''}`).join(', ')
    : 'Nobody';

  if (!o.meDefault) {
    return (
      <Card style={{ gap: 8, padding: 18 }} elevated={false}>
        <Text style={text.h4}>Everyone&rsquo;s first friend: {who}</Text>
        <Text style={styles.note}>
          Only the first friend can mark their real friends. To move the role, open a person&rsquo;s page and turn on Everyone&rsquo;s first friend.
        </Text>
      </Card>
    );
  }

  const ql = q.trim().toLowerCase();
  const list = o.friends.filter((f) => {
    if (ql && !`${f.name} ${f.username ?? ''}`.toLowerCase().includes(ql)) return false;
    if (ql) return true;
    if (show === 'suggested') return f.suggested;
    if (show === 'real') return f.real;
    if (show === 'auto') return !f.real;
    return true;
  });
  const suggested = o.friends.filter((f) => f.suggested).map((f) => f.id);
  const real = o.friends.filter((f) => f.real).length;
  const why = (f: Friend) =>
    [f.played && 'played a game together', f.chatted && 'chatted', f.paired && 'pair streak'].filter(Boolean).join(' \u00b7 ');

  return (
    <Card style={{ gap: 12, padding: 18 }} elevated={false}>
      <Text style={text.h4}>Everyone&rsquo;s first friend: {who}</Text>
      <Text style={styles.note}>
        Every new account starts as your friend. Until you mark them real, or start something with them yourself, they can&rsquo;t ask you for a pair streak,
        message you or invite you to a game, they don&rsquo;t see your walks and runs, their pokes and gifts don&rsquo;t push you, and you&rsquo;re left out of
        their pair matches. Friends you add by code, link or a request are real already.
      </Text>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statV}>{o.friends.length.toLocaleString()}</Text>
          <Text style={styles.statL}>friends</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statV}>{real.toLocaleString()}</Text>
          <Text style={styles.statL}>real</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statV, suggested.length > 0 && { color: colors.amber }]}>{suggested.length.toLocaleString()}</Text>
          <Text style={styles.statL}>suggested</Text>
        </View>
      </View>
      {suggested.length > 0 && (
        <Pressable
          disabled={busy}
          onPress={() =>
            Alert.alert('Mark them real', `Mark the ${suggested.length} you've played, chatted or paired with as real friends?`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Mark real', onPress: () => setReal(suggested, true) },
            ])
          }
          style={[styles.btn, { backgroundColor: colors.accent, opacity: busy ? 0.6 : 1 }]}
        >
          <Text style={[styles.btnText, { color: '#fff' }]}>Mark the {suggested.length} suggested real</Text>
        </Pressable>
      )}
      <TextInput
        value={q}
        onChangeText={(t) => {
          setQ(t);
          setLimit(40);
        }}
        placeholder="Search your friends"
        placeholderTextColor={withAlpha(colors.text, 0.4)}
        style={styles.search}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {!ql && (
        <View style={styles.chips}>
          {SHOWS.map((s) => (
            <Pressable
              key={s.key}
              onPress={() => {
                setShow(s.key);
                setLimit(40);
              }}
              style={[styles.chip, show === s.key && { backgroundColor: withAlpha(colors.accent, 0.18), borderColor: colors.accent }]}
            >
              <Text style={[styles.chipText, show === s.key && { color: colors.accent }]}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {list.length === 0 && <Text style={styles.note}>{ql ? 'Nobody matches that.' : 'Nobody here.'}</Text>}
      {list.slice(0, limit).map((f) => (
        <View key={f.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {f.name || f.username || 'Someone'}
              {f.username && f.name ? <Text style={styles.user}>{`  @${f.username}`}</Text> : null}
            </Text>
            {why(f) ? <Text style={styles.why}>{why(f)}</Text> : null}
          </View>
          <Text style={styles.realL}>Real</Text>
          <Switch
            value={f.real}
            disabled={busy}
            onValueChange={(v) => setReal([f.id], v)}
            trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
          />
        </View>
      ))}
      {list.length > limit && (
        <Pressable onPress={() => setLimit((l) => l + 80)} style={[styles.btn, styles.btnQuiet]}>
          <Text style={[styles.btnText, { color: colors.text }]}>Show more ({list.length - limit})</Text>
        </Pressable>
      )}
    </Card>
  );
}

// On a person's Admin page: make them everyone's first friend (or not). New
// accounts are friended by everyone who has it on, so a test account can take
// the role.
export function DefaultFriendSwitch({ userId, name }: { userId: string; name: string }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!supabase) return;
      Promise.resolve(supabase.rpc('admin_is_default_friend', { p_user: userId }))
        .then(({ data, error }) => setOn(error ? null : !!data))
        .catch(() => setOn(null));
    }, [userId]),
  );
  if (on === null) return null;
  const flip = (v: boolean) => {
    const go = () => {
      if (!supabase) return;
      setBusy(true);
      Promise.resolve(supabase.rpc('admin_set_default_friend', { p_user: userId, p_on: v }))
        .then(({ error }) => {
          if (error) throw new Error(error.message);
          setOn(v);
        })
        .catch((e) => Alert.alert('First friend', e instanceof Error ? e.message : 'Couldn\u2019t save that.'))
        .finally(() => setBusy(false));
    };
    Alert.alert(
      v ? 'Make them everyone\u2019s first friend?' : 'Stop being everyone\u2019s first friend?',
      v
        ? `Every new account from now on starts as friends with ${name}. People who are already friends stay friends.`
        : `New accounts won't start as friends with ${name}. Friends they already have stay.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: v ? 'Turn on' : 'Turn off', onPress: go },
      ],
    );
  };
  return (
    <Card style={{ gap: 8, padding: 18 }} elevated={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[text.h4, { flex: 1 }]}>Everyone&rsquo;s first friend</Text>
        <Switch value={on} onValueChange={flip} disabled={busy} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
      </View>
      <Text style={styles.note}>
        Every new account starts as their friend. Automatic friends can&rsquo;t ask them for things or see their walks until they&rsquo;re marked real (Admin →
        Status → Everyone&rsquo;s first friend).
      </Text>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    err: { fontSize: 12.5, color: colors.amber },
    note: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    stats: { flexDirection: 'row', gap: 10 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontFamily: font.heading, fontSize: 18, color: colors.text },
    statL: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    btn: { minHeight: 40, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    btnQuiet: { borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    btnText: { fontFamily: font.headingSemibold, fontSize: 14 },
    search: {
      minHeight: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.text, 0.25),
      color: colors.text,
      fontSize: 15,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.25) },
    chipText: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.75) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    name: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    user: { fontFamily: font.body, fontSize: 12.5, color: withAlpha(colors.text, 0.5) },
    why: { fontSize: 12, color: withAlpha(colors.text, 0.55), marginTop: 2 },
    realL: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
  });
}
