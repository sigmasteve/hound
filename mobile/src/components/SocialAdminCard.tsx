import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Fitness → Together (0433): the switches (recordings
// shared by default, comments, chats, push previews, the privacy zone, a
// group's size), who's sharing, the feed, cheers, comments, chats, and
// reports to act on. Chat messages are stored encrypted; a report shows the
// one message reported. Test accounts left out.

export interface SocialOverview {
  config: { shareDefault: boolean; commentsOn: boolean; chatsOn: boolean; pushPreview: boolean; privacyM: number; maxGroup: number };
  sharing: { turnedOn: number; turnedOff: number; recordings7d: number };
  feed: { openers7d: number; opens7d: number; recordingOpens7d: number; listOpens7d: number; inviteTaps7d: number };
  cheers: { n7d: number; people7d: number };
  comments: { n7d: number; people7d: number };
  chats: { dm: number; group: number; club: number; messages7d: number; senders7d: number; byKind7d: Record<string, number>; pushOff: number };
  safety: { reportsOpen: number; reports30d: number; blocks: number };
  reports: { id: string; kind: 'comment' | 'message'; reason: string | null; at: string; reporter: string; author: string; text: string }[];
}

const n = (v: any) => Number(v ?? 0);

function parse(d: any): SocialOverview {
  const c = d?.config ?? {};
  return {
    config: {
      shareDefault: c.share_default !== false,
      commentsOn: c.comments_on !== false,
      chatsOn: c.chats_on !== false,
      pushPreview: c.push_preview !== false,
      privacyM: n(c.privacy_m),
      maxGroup: n(c.max_group),
    },
    sharing: { turnedOn: n(d?.sharing?.turned_on), turnedOff: n(d?.sharing?.turned_off), recordings7d: n(d?.sharing?.recordings_7d) },
    feed: {
      openers7d: n(d?.feed?.openers_7d),
      opens7d: n(d?.feed?.opens_7d),
      recordingOpens7d: n(d?.feed?.recording_opens_7d),
      listOpens7d: n(d?.feed?.list_opens_7d),
      inviteTaps7d: n(d?.feed?.invite_taps_7d),
    },
    cheers: { n7d: n(d?.cheers?.n_7d), people7d: n(d?.cheers?.people_7d) },
    comments: { n7d: n(d?.comments?.n_7d), people7d: n(d?.comments?.people_7d) },
    chats: {
      dm: n(d?.chats?.dm),
      group: n(d?.chats?.group),
      club: n(d?.chats?.club),
      messages7d: n(d?.chats?.messages_7d),
      senders7d: n(d?.chats?.senders_7d),
      byKind7d: (d?.chats?.by_kind_7d ?? {}) as Record<string, number>,
      pushOff: n(d?.chats?.push_off),
    },
    safety: { reportsOpen: n(d?.safety?.reports_open), reports30d: n(d?.safety?.reports_30d), blocks: n(d?.safety?.blocks) },
    reports: ((d?.reports ?? []) as any[]).map((r) => ({
      id: String(r.id),
      kind: r.kind,
      reason: r.reason ?? null,
      at: String(r.at),
      reporter: String(r.reporter?.name ?? '?'),
      author: String(r.author?.name ?? '?'),
      text: String(r.text ?? '(removed)'),
    })),
  };
}

async function call(fn: string, args?: Record<string, unknown>): Promise<any> {
  if (!supabase) throw new Error('Not connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data;
}

export async function getSocialOverview(): Promise<SocialOverview> {
  return parse(await call('admin_social_overview'));
}

// Seen, tapbacks, replies and deletes in chats (0435, Rd1-Rd7).
export interface ChatExtras {
  receiptsDefault: boolean;
  receiptsOn: number;
  receiptsOff: number;
  turnedOff: number;
  taps7d: Record<string, number>;
  reactions7d: number;
  replies7d: number;
  deletedOwn7d: number;
  removed7d: number;
}
function parseExtras(d: any): ChatExtras {
  return {
    receiptsDefault: d?.receipts_default !== false,
    receiptsOn: n(d?.receipts_on),
    receiptsOff: n(d?.receipts_off),
    turnedOff: n(d?.turned_off),
    taps7d: (d?.taps_7d ?? {}) as Record<string, number>,
    reactions7d: n(d?.reactions_7d),
    replies7d: n(d?.replies_7d),
    deletedOwn7d: n(d?.deleted_own_7d),
    removed7d: n(d?.removed_7d),
  };
}

// Translate in chats (0460, Tr1-Tr5).
export interface TranslateOverview {
  enabled: boolean;
  perDay: number;
  model: string;
  today: { made: number; reused: number; people: number };
  week: { made: number; reused: number; people: number; atLimit: number };
  autoChats: number;
  pairs: { from: string; to: string; n: number }[];
  taps: Record<string, number>;
  cost30d: number;
}
function parseTranslate(d: any): TranslateOverview {
  const part = (x: any) => ({ made: n(x?.made), reused: n(x?.reused), people: n(x?.people) });
  return {
    enabled: d?.config?.enabled !== false,
    perDay: n(d?.config?.per_day),
    model: String(d?.config?.model ?? 'claude-haiku-5-5'),
    today: part(d?.today),
    week: { ...part(d?.week), atLimit: n(d?.week?.at_limit) },
    autoChats: n(d?.auto_chats),
    pairs: ((d?.pairs_7d ?? []) as any[]).map((p) => ({ from: String(p.from), to: String(p.to), n: n(p.n) })),
    taps: (d?.taps_7d ?? {}) as Record<string, number>,
    cost30d: Number(d?.cost_30d ?? 0),
  };
}
const MODELS: [string, string][] = [
  ['claude-haiku-5-5', 'Haiku'],
  ['claude-sonnet-5-5', 'Sonnet'],
  ['claude-opus-5-5', 'Opus'],
];

// The fold's line, shown without opening it.
export function socialSummary(o: SocialOverview): string {
  const flag = o.safety.reportsOpen > 0 ? ` · ${o.safety.reportsOpen} to review` : '';
  return `${o.feed.openers7d} opened the feed · ${o.chats.senders7d} chatting (7 days)${flag}`;
}

export function SocialAdminCard({ onLoaded }: { onLoaded?: (o: SocialOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<SocialOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [x, setX] = useState<ChatExtras | null>(null);
  const [t, setT] = useState<TranslateOverview | null>(null);

  const load = useCallback(() => {
    // A server before 0435 has no extras: the card shows without them.
    call('admin_chat_extras_overview')
      .then((d) => setX(parseExtras(d)))
      .catch(() => setX(null));
    // A server before 0460 has no Translate: the card shows without it.
    call('admin_chat_translate_overview')
      .then((d) => setT(parseTranslate(d)))
      .catch(() => setT(null));
    getSocialOverview()
      .then((d) => {
        setO(d);
        setErr(null);
        onLoaded?.(d);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
  }, [onLoaded]);
  useFocusEffect(load);

  const setConfig = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      const d = parse(await call('admin_set_social_config', { p: patch }));
      setO(d);
      onLoaded?.(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const setReceiptsDefault = async (on: boolean) => {
    setBusy(true);
    try {
      setX(parseExtras(await call('admin_set_receipts_default', { p_on: on })));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const setTranslate = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      setT(parseTranslate(await call('admin_set_chat_translate_config', { p: patch })));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const resolve = async (id: string, remove: boolean) => {
    setBusy(true);
    try {
      await call('admin_resolve_social_report', { p_id: id, p_remove: remove });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const sw = (label: string, sub: string, value: boolean, key: string) => (
    <View style={styles.swRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={(v) => setConfig({ [key]: v })}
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
        {value}
        {unit}
      </Text>
      <Pressable disabled={busy || value + by > max} onPress={() => setConfig({ [key]: value + by })} style={styles.stepBtn}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
  const stat = (v: number | string, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const kinds = Object.entries(o.chats.byKind7d)
    .map(([k, v]) => `${k} ${v}`)
    .join(' · ');

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        <Text style={styles.h}>Switches</Text>
        {sw(
          'Share recordings by default',
          `Friends see walks, runs, hikes and rides recorded in Hound, for anyone who hasn't chosen. ${o.sharing.turnedOn} turned it on themselves, ${o.sharing.turnedOff} off.`,
          o.config.shareDefault,
          'share_default',
        )}
        {sw('Comments', 'On recordings and news in the Friends feed.', o.config.commentsOn, 'comments_on')}
        {sw('Chats', 'One-on-one, groups of friends and club chats.', o.config.chatsOn, 'chats_on')}
        {sw('Show the message in chat pushes', 'Off: a push says only who wrote ("New message").', o.config.pushPreview, 'push_preview')}
        {step('Hide the start and finish of a route', o.config.privacyM, 'privacy_m', 100, 0, 2000, ' m')}
        {step('People in a group chat', o.config.maxGroup, 'max_group', 5, 5, 100, '')}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.h}>Last 7 days</Text>
        <View style={styles.stats}>
          {stat(o.feed.openers7d, 'opened the feed')}
          {stat(o.sharing.recordings7d, 'recordings shared')}
          {stat(o.feed.recordingOpens7d, 'recordings opened')}
          {stat(o.feed.listOpens7d, 'friends list opens')}
        </View>
        <View style={styles.stats}>
          {stat(o.cheers.n7d, `cheers by ${o.cheers.people7d}`)}
          {stat(o.comments.n7d, `comments by ${o.comments.people7d}`)}
          {stat(o.feed.inviteTaps7d, 'invite taps')}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.h}>Chats</Text>
        <View style={styles.stats}>
          {stat(o.chats.dm, 'one-on-one')}
          {stat(o.chats.group, 'groups')}
          {stat(o.chats.club, 'club chats')}
        </View>
        <View style={styles.stats}>
          {stat(o.chats.messages7d, `messages by ${o.chats.senders7d} (7 days)`)}
          {stat(o.chats.pushOff, 'turned chat pushes off')}
        </View>
        {!!kinds && <Text style={styles.sub}>By kind: {kinds}</Text>}
        {x && (
          <>
            <View style={styles.swRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Read receipts on for new people</Text>
                <Text style={styles.sub}>
                  “Seen” for anyone who hasn't chosen. {x.receiptsOn} have them on, {x.receiptsOff} off ({x.turnedOff} turned them off).
                </Text>
              </View>
              <Switch
                value={x.receiptsDefault}
                disabled={busy}
                onValueChange={setReceiptsDefault}
                trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
                ios_backgroundColor={withAlpha(colors.text, 0.3)}
              />
            </View>
            <View style={styles.stats}>
              {stat(x.taps7d.seen_open ?? 0, '“Seen by” opened')}
              {stat(x.taps7d.seen_nudge ?? 0, 'nudges from it')}
              {stat(x.reactions7d, `tapbacks (${x.taps7d.double_tap ?? 0} double-taps)`)}
            </View>
            <View style={styles.stats}>
              {stat(x.replies7d, 'replies')}
              {stat(x.deletedOwn7d, `deleted by their writer (${x.taps7d.undo ?? 0} undone)`)}
              {stat(x.removed7d, 'removed by an organizer or admin')}
            </View>
          </>
        )}
        <Text style={styles.sub}>Messages are stored encrypted (AES-256, the key in Supabase Vault). Only a reported message shows here.</Text>
      </View>

      {t && (
        <View style={{ gap: 6 }}>
          <Text style={styles.h}>Translate in chats</Text>
          <View style={styles.swRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Translate in chats</Text>
              <Text style={styles.sub}>Translate under messages in another language, and Always translate a chat. Claude translates on the server.</Text>
            </View>
            <Switch
              value={t.enabled}
              disabled={busy}
              onValueChange={(v) => setTranslate({ enabled: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          <View style={styles.swRow}>
            <Text style={[styles.label, { flex: 1 }]}>A person a day</Text>
            <Pressable disabled={busy || t.perDay - 50 < 0} onPress={() => setTranslate({ per_day: t.perDay - 50 })} style={styles.stepBtn}>
              <Text style={styles.stepTxt}>−</Text>
            </Pressable>
            <Text style={styles.stepVal}>{t.perDay}</Text>
            <Pressable disabled={busy || t.perDay + 50 > 5000} onPress={() => setTranslate({ per_day: t.perDay + 50 })} style={styles.stepBtn}>
              <Text style={styles.stepTxt}>+</Text>
            </Pressable>
          </View>
          <View style={styles.swRow}>
            <Text style={[styles.label, { flex: 1 }]}>Model</Text>
            {MODELS.map(([id, label]) => (
              <Pressable
                key={id}
                disabled={busy}
                onPress={() => setTranslate({ model: id })}
                style={[styles.btn, { borderWidth: 1, borderColor: t.model === id ? colors.accent : colors.divider }]}
              >
                <Text style={[styles.btnTxt, { color: t.model === id ? colors.accent : colors.text }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.stats}>
            {stat(t.today.made + t.today.reused, `today by ${t.today.people}`)}
            {stat(t.week.made + t.week.reused, `7 days by ${t.week.people}`)}
            {stat(`${t.week.made + t.week.reused ? Math.round((100 * t.week.reused) / (t.week.made + t.week.reused)) : 0}%`, 'kept and reused')}
          </View>
          <View style={styles.stats}>
            {stat(t.autoChats, 'chats on Always')}
            {stat(t.week.atLimit, 'hit the day’s limit (7 days)')}
            {stat(`$${t.cost30d.toFixed(2)}`, 'cost, 30 days')}
          </View>
          {t.pairs.length > 0 && (
            <Text style={styles.sub}>Languages (7 days): {t.pairs.map((p) => `${p.from} → ${p.to} ${p.n}`).join(' · ')}</Text>
          )}
          <Text style={styles.sub}>
            Taps (7 days): Translate {t.taps.tap ?? 0} · See original {t.taps.original ?? 0} · offer shown {t.taps.offer_shown ?? 0}, yes {t.taps.offer_yes ?? 0}, not now{' '}
            {t.taps.offer_no ?? 0} · Always on {t.taps.auto_on ?? 0}, off {t.taps.auto_off ?? 0} · picked a language {t.taps.lang_pick ?? 0} · on comments: Translate {t.taps.comment_tap ?? 0}, See original {t.taps.comment_original ?? 0}
          </Text>
        </View>
      )}

      <View style={{ gap: 6 }}>
        <Text style={styles.h}>
          Reports · {o.safety.reportsOpen} open · {o.safety.reports30d} in 30 days · {o.safety.blocks} blocks
        </Text>
        {o.reports.length === 0 ? (
          <Text style={styles.sub}>Nothing to review.</Text>
        ) : (
          o.reports.map((r) => (
            <View key={r.id} style={styles.report}>
              <Text style={styles.label}>
                {r.author} · {r.kind === 'comment' ? 'a comment' : 'a chat message'}
              </Text>
              <Text style={styles.quote}>“{r.text}”</Text>
              <Text style={styles.sub}>
                Reported by {r.reporter}
                {r.reason ? `: ${r.reason}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <Pressable disabled={busy} onPress={() => resolve(r.id, true)} style={[styles.btn, { backgroundColor: colors.amber }]}>
                  <Text style={styles.btnTxt}>Remove it</Text>
                </Pressable>
                <Pressable disabled={busy} onPress={() => resolve(r.id, false)} style={[styles.btn, { borderWidth: 1, borderColor: colors.divider }]}>
                  <Text style={[styles.btnTxt, { color: colors.text }]}>Keep it</Text>
                </Pressable>
              </View>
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
    label: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    stepBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
    stepTxt: { fontSize: 18, color: colors.text },
    stepVal: { minWidth: 56, textAlign: 'center', fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, flexBasis: '30%', padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.heading, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    report: { padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.divider, gap: 2 },
    quote: { fontSize: 13.5, color: colors.text },
    btn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
    btnTxt: { fontSize: 13, fontFamily: font.headingSemibold, color: '#1d1405' },
    err: { fontSize: 12.5, color: colors.amber },
  });
}
