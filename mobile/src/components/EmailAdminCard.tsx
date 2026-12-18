import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Status → Emails (0437, the email cutback): what Resend
// sent today and this month against the plan's limits, what the rules held
// back (a push reached them, they've gone quiet, the address bounced, the cap),
// the switches and numbers, and the addresses that bounced or marked Hound as
// spam, each with Allow again. Test accounts left out.

export interface EmailOverview {
  config: {
    enabled: boolean;
    activeDays: number;
    winbackWeeks: number;
    pushFirst: boolean;
    dailyCap: number;
    monthlyCap: number;
    reserve: number;
    kinds: Record<string, boolean>;
  };
  today: number;
  month: number;
  todayByKind: Record<string, number>;
  week: Record<string, number>;
  days: { day: string; sent: number; held: number }[];
  quiet: number;
  gone: number;
  suppressed: number;
  suppressions: { email: string; reason: string; detail: string | null; at: string; events: number; relay: boolean; name: string | null }[];
}

const n = (v: any) => Number(v ?? 0);

function parse(d: any): EmailOverview {
  const c = d?.config ?? {};
  return {
    config: {
      enabled: c.enabled !== false,
      activeDays: n(c.active_days),
      winbackWeeks: n(c.winback_weeks),
      pushFirst: c.push_first !== false,
      dailyCap: n(c.daily_cap),
      monthlyCap: n(c.monthly_cap),
      reserve: n(c.reserve),
      kinds: (c.kinds ?? {}) as Record<string, boolean>,
    },
    today: n(d?.today),
    month: n(d?.month),
    todayByKind: (d?.today_by_kind ?? {}) as Record<string, number>,
    week: (d?.week ?? {}) as Record<string, number>,
    days: ((d?.days ?? []) as any[]).map((x) => ({ day: String(x.day), sent: n(x.sent), held: n(x.held) })),
    quiet: n(d?.quiet),
    gone: n(d?.gone),
    suppressed: n(d?.suppressed),
    suppressions: ((d?.suppressions ?? []) as any[]).map((s) => ({
      email: String(s.email),
      reason: String(s.reason),
      detail: s.detail ?? null,
      at: String(s.at),
      events: n(s.events),
      relay: !!s.relay,
      name: s.name ?? null,
    })),
  };
}

async function call(fn: string, args?: Record<string, unknown>): Promise<any> {
  if (!supabase) throw new Error('Not connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data;
}

// The fold's line, shown without opening it.
export function emailSummary(o: EmailOverview): string {
  const held = Object.entries(o.week)
    .filter(([k]) => k !== 'sent' && k !== 'winback')
    .reduce((t, [, v]) => t + v, 0);
  const bounced = o.suppressed > 0 ? ` · ${o.suppressed} blocked` : '';
  return `${o.today} of ${o.config.dailyCap} today · ${held} held back this week${bounced}`;
}

const KIND_LABEL: Record<string, string> = {
  login_reminder: '9 PM "Hound hasn’t seen you"',
  stale_alert: '6 PM "Hasn’t synced" alert',
  standings: '8 PM standings',
  invite: 'Invites to Hound',
  challenge_invite: 'Challenge invites',
  friend_request: 'Friend requests',
  team_invite: 'Team invites',
};
const STATUS_LABEL: Record<string, string> = {
  sent: 'sent',
  winback: '"misses you" (weekly)',
  push: 'a push reached them',
  inactive: 'gone quiet',
  bounced: 'address blocked',
  cap: 'over the cap',
  off: 'switched off',
  test: 'test accounts',
};

export function EmailAdminCard({ onLoaded }: { onLoaded?: (o: EmailOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<EmailOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call('admin_email_overview')
      .then((d) => {
        const p = parse(d);
        setO(p);
        setErr(null);
        onLoaded?.(p);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
  }, [onLoaded]);
  useFocusEffect(load);

  const save = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    try {
      const p = parse(await call(fn, args));
      setO(p);
      onLoaded?.(p);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const setConfig = (patch: Record<string, unknown>) => save('admin_set_email_config', { p: patch });
  const allow = (email: string, label: string) =>
    Alert.alert('Allow emails again?', label, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Allow', onPress: () => save('admin_email_unsuppress', { p_email: email }) },
    ]);

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_email_overview') ? 'Run 0437 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const sw = (label: string, sub: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.swRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        {!!sub && <Text style={styles.sub}>{sub}</Text>}
      </View>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={onChange}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  const step = (label: string, value: number, key: string, by: number, min: number, max: number, unit: string) => (
    <View style={styles.swRow}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Pressable disabled={busy || value - by < min} onPress={() => setConfig({ [key]: value - by })} style={styles.stepBtn}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>
        {value.toLocaleString()}
        {unit}
      </Text>
      <Pressable disabled={busy || value + by > max} onPress={() => setConfig({ [key]: value + by })} style={styles.stepBtn}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
  const stat = (v: number | string, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{typeof v === 'number' ? v.toLocaleString() : v}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const bar = (used: number, cap: number) => (
    <View style={styles.track}>
      <View
        style={[
          styles.fill,
          { width: `${Math.min(100, cap > 0 ? (used / cap) * 100 : 0)}%`, backgroundColor: used >= cap ? colors.amber : colors.accent },
        ]}
      />
    </View>
  );
  const relayCount = o.suppressions.filter((s) => s.relay).length;
  const weekRows = Object.entries(o.week).sort((a, b) => b[1] - a[1]);
  const kinds = Object.entries(o.todayByKind).sort((a, b) => b[1] - a[1]);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text style={styles.h}>Today and this month</Text>
        <Text style={styles.label}>
          {o.today.toLocaleString()} of {o.config.dailyCap.toLocaleString()} today
        </Text>
        {bar(o.today, o.config.dailyCap)}
        <Text style={styles.label}>
          {o.month.toLocaleString()} of {o.config.monthlyCap.toLocaleString()} this month
        </Text>
        {bar(o.month, o.config.monthlyCap)}
        {kinds.length > 0 && <Text style={styles.sub}>Today: {kinds.map(([k, v]) => `${KIND_LABEL[k] ?? k} ${v}`).join(' · ')}</Text>}
        <Text style={styles.sub}>Days are UTC. Sign-in links sent by Supabase aren’t counted here.</Text>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.h}>Last 7 days</Text>
        <View style={styles.stats}>
          {weekRows.length === 0 ? (
            <Text style={styles.sub}>Nothing yet. The daily emails log here once 0437 is run and the functions deployed.</Text>
          ) : (
            weekRows.map(([k, v]) => <React.Fragment key={k}>{stat(v, STATUS_LABEL[k] ?? k)}</React.Fragment>)
          )}
        </View>
        <View style={styles.stats}>
          {stat(o.quiet, `quiet over ${o.config.activeDays} days`)}
          {stat(o.gone, 'past the weekly "misses you"')}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={styles.h}>Rules</Text>
        {sw(
          'Cut back the daily emails',
          'Off: the 9 PM, 6 PM and 8 PM emails go to everyone with email on, as before (blocked addresses still skipped).',
          o.config.enabled,
          (v) => setConfig({ enabled: v }),
        )}
        {sw('Push first', 'Someone a push reaches gets the push, not the email too.', o.config.pushFirst, (v) => setConfig({ push_first: v }))}
        {step('Stop after this long away', o.config.activeDays, 'active_days', 1, 1, 90, ' days')}
        {step('Then "Hound misses you" weekly for', o.config.winbackWeeks, 'winback_weeks', 1, 0, 12, ' wks')}
        {step('Daily limit (your Resend plan)', o.config.dailyCap, 'daily_cap', 50, 50, 100000, '')}
        {step('Monthly limit', o.config.monthlyCap, 'monthly_cap', 500, 500, 3000000, '')}
        {step('Kept for invites each day', o.config.reserve, 'reserve', 5, 0, 1000, '')}
        <Text style={styles.sub}>
          The daily emails stop at the limit less what’s kept for invites; invites and friend requests are never held back, only skipped for a
          blocked address.
        </Text>
        {(['login_reminder', 'stale_alert', 'standings'] as const).map((k) => (
          <React.Fragment key={k}>
            {sw(KIND_LABEL[k], '', o.config.kinds[k] !== false, (v) => setConfig({ kinds: { [k]: v } }))}
          </React.Fragment>
        ))}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.h}>Blocked addresses · {o.suppressed}</Text>
        <Text style={styles.sub}>
          Bounced or marked as spam, from Resend’s webhook (deploy resend-webhook and add it in Resend). Hound sends them nothing more.
        </Text>
        {relayCount > 0 && (
          <Pressable
            disabled={busy}
            onPress={() =>
              Alert.alert(
                'Allow Apple’s relay addresses again?',
                `${relayCount} privaterelay.appleid.com addresses bounced, likely before houndchallenge.net was registered with Apple. Allow them all again?`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Allow all', onPress: () => save('admin_email_unsuppress', { p_email: '*relay' }) },
                ],
              )
            }
            style={styles.linkBtn}
            accessibilityRole="button"
          >
            <Text style={[styles.link, { color: colors.accentActive }]}>Allow all {relayCount} Apple relay addresses again ›</Text>
          </Pressable>
        )}
        {o.suppressions.length === 0 ? (
          <Text style={styles.sub}>None.</Text>
        ) : (
          o.suppressions.map((s) => (
            <View key={s.email} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label} numberOfLines={1}>
                  {s.name ? `${s.name} · ` : ''}
                  {s.email}
                </Text>
                <Text style={styles.sub} numberOfLines={2}>
                  {s.reason === 'complained' ? 'Marked as spam' : 'Bounced'}
                  {s.events > 1 ? ` ×${s.events}` : ''} · {new Date(s.at).toLocaleDateString()}
                  {s.detail ? ` · ${s.detail}` : ''}
                </Text>
              </View>
              <Pressable disabled={busy} onPress={() => allow(s.email, s.email)} style={styles.btn} accessibilityRole="button">
                <Text style={[styles.btnTxt, { color: colors.text }]}>Allow</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>
      {err && <Text style={styles.err}>{err}</Text>}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    swRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    label: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    stepBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
    stepTxt: { fontSize: 18, color: colors.text },
    stepVal: { minWidth: 64, textAlign: 'center', fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, flexBasis: '30%', padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.heading, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    track: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4 },
    btn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    btnTxt: { fontSize: 13, fontFamily: font.headingSemibold },
    linkBtn: { minHeight: 36, justifyContent: 'center' },
    link: { fontSize: 14, fontFamily: font.headingSemibold },
    err: { fontSize: 12.5, color: colors.amber },
  });
}
