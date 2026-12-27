import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Status → Admins (0506; AD1-AD2): every admin, Owner,
// Active or Paused, and the last changes. Only an owner gets Pause, Resume and
// Remove. A pause turns profiles.is_admin off, so the server refuses every
// admin call from that account, not just these screens.

type Access = 'pause' | 'resume' | 'remove';

export interface AdminPerson {
  id: string;
  name: string;
  username: string | null;
  me: boolean;
  owner: boolean;
  paused: boolean;
  pausedAt: string | null;
  signIn: string | null;
  lastActiveAt: string | null;
}
export interface AdminsOverview {
  canChange: boolean;
  admins: AdminPerson[];
  log: { at: string; action: Access; byId: string | null; byName: string | null; targetName: string | null }[];
}

function parse(d: any): AdminsOverview {
  return {
    canChange: !!d?.can_change,
    admins: ((d?.admins ?? []) as any[]).map((a) => ({
      id: String(a.id),
      name: String(a.name ?? ''),
      username: a.username ?? null,
      me: !!a.me,
      owner: !!a.owner,
      paused: !!a.paused,
      pausedAt: a.paused_at ?? null,
      signIn: a.sign_in ?? null,
      lastActiveAt: a.last_active_at ?? null,
    })),
    log: ((d?.log ?? []) as any[]).map((l) => ({
      at: String(l.at),
      action: l.action as Access,
      byId: l.by ?? null,
      byName: l.by_name ?? null,
      targetName: l.target_name ?? null,
    })),
  };
}

export function adminsSummary(o: AdminsOverview): string {
  const active = o.admins.filter((a) => !a.paused).length;
  const paused = o.admins.length - active;
  return `${active} admin${active === 1 ? '' : 's'}${paused ? ` · ${paused} paused` : ''}`;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const stamp = (iso: string) =>
  `${day(iso)}, ${new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

function signInWords(s: string | null): string {
  if (!s) return '';
  const words = s.split(',').map((p) => (p === 'email' ? 'Email + password' : p === 'google' ? 'Google sign-in' : p === 'apple' ? 'Apple sign-in' : p));
  return words.join(' + ');
}

function lastIn(iso: string | null): string {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'last in today' : days === 1 ? 'last in yesterday' : `last in ${day(iso)}`;
}

const DONE: Record<Access, string> = { pause: 'paused', resume: 'resumed', remove: 'removed' };

export function AdminsAdminCard({ onLoaded }: { onLoaded?: (o: AdminsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<AdminsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    if (!supabase) return;
    Promise.resolve(supabase.rpc('admin_access_overview'))
      .then(({ data: d, error: e }) => {
        if (e) throw new Error(/admin_access_overview/.test(e.message) ? 'Run 0506_admin_access.sql first.' : e.message);
        const o = parse(d);
        setData(o);
        setError(null);
        loaded.current?.(o);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load the admins.'));
  }, []);
  useFocusEffect(load);

  const act = (a: AdminPerson, action: Access) => {
    if (!supabase) return;
    setBusy(a.id);
    Promise.resolve(supabase.rpc('admin_set_access', { p_user: a.id, p_action: action }))
      .then(({ error: e }) => {
        if (e) throw new Error(e.message);
        load();
      })
      .catch((e) => Alert.alert('Admins', e instanceof Error ? e.message : 'Couldn’t save that.'))
      .finally(() => setBusy(null));
  };

  const options = (a: AdminPerson) => {
    const who = a.name || a.username || 'This admin';
    Alert.alert(who, 'Pause turns admin off until you resume it. Remove takes it away; you’d add them back in the SQL Editor. Their account stays either way.', [
      { text: 'Pause admin', onPress: () => act(a, 'pause') },
      { text: 'Remove admin', style: 'destructive', onPress: () => act(a, 'remove') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const resume = (a: AdminPerson) => act(a, 'resume');

  const pill = (a: AdminPerson) => {
    const [label, fg, bg] = a.owner
      ? ['Owner', colors.accent, withAlpha(colors.accent, 0.18)]
      : a.paused
        ? ['Paused', colors.amber, withAlpha(colors.amber, 0.18)]
        : ['Active', colors.green, withAlpha(colors.green, 0.16)];
    return (
      <View style={[styles.pill, { backgroundColor: bg }]}>
        <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
      </View>
    );
  };

  const row = (a: AdminPerson) => {
    const sub = [a.me ? 'You' : '', signInWords(a.signIn), a.paused && a.pausedAt ? `paused ${day(a.pausedAt)}` : a.me ? '' : lastIn(a.lastActiveAt)]
      .filter(Boolean)
      .join(' · ');
    const canAct = !!data?.canChange && !a.me && !a.owner;
    return (
      <View key={a.id} style={styles.row}>
        <View style={[styles.avatar, { backgroundColor: a.paused ? withAlpha(colors.text, 0.15) : colors.accent }]}>
          <Text style={[styles.avatarText, a.paused && { color: withAlpha(colors.text, 0.55) }]}>{(a.name || a.username || '?').slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.value} numberOfLines={1}>
            {a.name || a.username || 'Someone'}
          </Text>
          {sub ? <Text style={styles.label}>{sub}</Text> : null}
        </View>
        {pill(a)}
        {canAct ? (
          busy === a.id ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Pressable
              onPress={() => (a.paused ? resume(a) : options(a))}
              style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={a.paused ? `Resume admin for ${a.name}` : `Pause or remove admin for ${a.name}`}
            >
              <Text style={styles.btnText}>{a.paused ? 'Resume' : '⋯'}</Text>
            </Pressable>
          )
        ) : null}
      </View>
    );
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Admins</Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View>{data.admins.map(row)}</View>
          {data.log.length > 0 ? (
            <View style={{ gap: 2 }}>
              <Text style={[styles.value, { fontSize: 13.5 }]}>Recent changes</Text>
              {data.log.slice(0, 8).map((l, i) => (
                <Text key={i} style={styles.label}>
                  {stamp(l.at)} · {l.byId && data.admins.find((a) => a.me)?.id === l.byId ? 'You' : l.byName || 'Someone'} {DONE[l.action]}{' '}
                  <Text style={[styles.label, { color: colors.text }]}>{l.targetName || 'someone'}</Text>
                </Text>
              ))}
            </View>
          ) : null}
          <Text style={styles.footNote}>
            {data.canChange
              ? 'A paused admin is a normal user everywhere: the server stops their admin checks, not just the screens. You can’t pause yourself or the last active admin.'
              : 'Only the owner can pause, resume or remove an admin.'}
          </Text>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    avatarText: { fontFamily: font.heading, fontSize: 15, color: '#fff' },
    label: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9 },
    pillText: { fontFamily: font.headingSemibold, fontSize: 11 },
    btn: { minHeight: 34, minWidth: 40, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: withAlpha(colors.text, 0.3) },
    btnText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
  });
}
