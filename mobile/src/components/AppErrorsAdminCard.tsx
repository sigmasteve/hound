import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Status → App errors (0479): the JavaScript errors phones
// sent (src/diagnostics/appErrors.ts), grouped by message, most people first:
// how often, who, which versions and screens, the latest stack; then each
// version's errors and the last ones in. Test accounts left out. Native crashes
// never reach JavaScript, so they aren't here.

interface Group {
  fingerprint: string;
  kind: string;
  message: string;
  stack: string | null;
  total: number;
  people: number;
  firstAt: string;
  lastAt: string;
  fatal: boolean;
  screens: string[];
  versions: string[];
  platforms: string[];
}

export interface AppErrorsOverview {
  days: number;
  total: number;
  people: number;
  fatal: number;
  today: number;
  todayPeople: number;
  byVersion: { version: string; platform: string; ota: string | null; total: number; people: number }[];
  groups: Group[];
  recent: { at: string; who: string; kind: string; message: string; screen: string | null; version: string | null; platform: string | null; times: number }[];
}

const n = (v: any) => Number(v ?? 0);
const strs = (v: any): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

function parse(d: any): AppErrorsOverview {
  return {
    days: n(d?.days),
    total: n(d?.total),
    people: n(d?.people),
    fatal: n(d?.fatal),
    today: n(d?.today),
    todayPeople: n(d?.today_people),
    byVersion: ((d?.by_version ?? []) as any[]).map((v) => ({
      version: String(v.version ?? '?'),
      platform: String(v.platform ?? '?'),
      ota: v.ota ?? null,
      total: n(v.total),
      people: n(v.people),
    })),
    groups: ((d?.groups ?? []) as any[]).map((g) => ({
      fingerprint: String(g.fingerprint),
      kind: String(g.kind),
      message: String(g.message ?? ''),
      stack: g.stack ?? null,
      total: n(g.total),
      people: n(g.people),
      firstAt: String(g.first_at),
      lastAt: String(g.last_at),
      fatal: !!g.fatal,
      screens: strs(g.screens),
      versions: strs(g.versions),
      platforms: strs(g.platforms),
    })),
    recent: ((d?.recent ?? []) as any[]).map((r) => ({
      at: String(r.at),
      who: String(r.who ?? 'Someone'),
      kind: String(r.kind),
      message: String(r.message ?? ''),
      screen: r.screen ?? null,
      version: r.version ?? null,
      platform: r.platform ?? null,
      times: n(r.times),
    })),
  };
}

// The fold's line, shown without opening it.
export function appErrorsSummary(o: AppErrorsOverview): string {
  if (o.total === 0) return `No app errors in ${o.days === 1 ? 'the last day' : `${o.days} days`}`;
  const today = o.today > 0 ? `${o.today} today (${o.todayPeople} ${o.todayPeople === 1 ? 'person' : 'people'})` : 'none today';
  return `${today} · ${o.total} in ${o.days} days · ${o.groups.length} kinds`;
}

const KIND: Record<string, string> = { render: 'Screen failed', js: 'Error', fatal: 'Closed the app' };
const RANGES = [1, 7, 30];

function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function AppErrorsAdminCard({ onLoaded }: { onLoaded?: (o: AppErrorsOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [days, setDays] = useState(7);
  const [o, setO] = useState<AppErrorsOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(
    (d: number) => {
      if (!supabase) return;
      Promise.resolve(supabase.rpc('admin_app_errors_overview', { p_days: d }))
        .then(({ data, error }) => {
          if (error) throw new Error(error.message);
          const p = parse(data);
          setO(p);
          setErr(null);
          onLoaded?.(p);
        })
        .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
    },
    [onLoaded],
  );
  useFocusEffect(useCallback(() => load(days), [load, days]));

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_app_errors_overview') ? 'Run 0479 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const stat = (v: number, l: string, warn = false) => (
    <View style={styles.stat}>
      <Text style={[styles.statV, warn && v > 0 && { color: colors.amber }]}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.chips}>
        {RANGES.map((d) => (
          <Pressable
            key={d}
            onPress={() => setDays(d)}
            style={[styles.chip, d === days && { backgroundColor: withAlpha(colors.accent, 0.16), borderColor: colors.accent }]}
          >
            <Text style={[styles.chipTxt, { color: d === days ? colors.accent : colors.text }]}>
              {d === 1 ? 'Today' : `${d} days`}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.stats}>
        {stat(o.total, 'errors')}
        {stat(o.people, o.people === 1 ? 'person' : 'people')}
        {stat(o.fatal, 'closed the app', true)}
      </View>

      {o.total === 0 ? (
        <Text style={styles.sub}>Nothing came in. Phones send their errors the next time Hound opens.</Text>
      ) : (
        <>
          <Text style={styles.h}>What broke, most people first</Text>
          {o.groups.map((g) => {
            const isOpen = open === g.fingerprint;
            return (
              <Pressable key={g.fingerprint} onPress={() => setOpen(isOpen ? null : g.fingerprint)} style={styles.group}>
                <View style={styles.row}>
                  <Text style={[styles.tag, { color: g.fatal ? colors.amber : withAlpha(colors.text, 0.7) }]}>
                    {g.fatal ? KIND.fatal : KIND[g.kind] ?? g.kind}
                  </Text>
                  <Text style={styles.count}>
                    {g.total}× · {g.people} {g.people === 1 ? 'person' : 'people'} · {ago(g.lastAt)}
                  </Text>
                </View>
                <Text style={styles.msg} numberOfLines={isOpen ? undefined : 2} selectable={isOpen}>
                  {g.message}
                </Text>
                <Text style={styles.sub} numberOfLines={isOpen ? undefined : 1}>
                  {[g.screens.length ? `On ${g.screens.join(', ')}` : null, g.versions.join(', '), g.platforms.join(', ')]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {isOpen && (
                  <>
                    <Text style={styles.sub}>First seen {ago(g.firstAt)}</Text>
                    {!!g.stack && (
                      <Text style={styles.stack} selectable>
                        {g.stack}
                      </Text>
                    )}
                  </>
                )}
              </Pressable>
            );
          })}

          <Text style={styles.h}>By version</Text>
          {o.byVersion.map((v, i) => (
            <View key={i} style={styles.row}>
              <Text style={[styles.label, { flex: 1 }]}>
                {v.version} {v.platform === 'ios' ? 'iPhone' : v.platform === 'android' ? 'Android' : v.platform}
                {v.ota ? ` · update ${v.ota}` : ''}
              </Text>
              <Text style={styles.count}>
                {v.total} · {v.people} {v.people === 1 ? 'person' : 'people'}
              </Text>
            </View>
          ))}

          <Text style={styles.h}>Last in</Text>
          {o.recent.map((r, i) => (
            <View key={i} style={{ gap: 1 }}>
              <Text style={styles.label} numberOfLines={1}>
                {r.who} · {r.screen ?? '?'} · {ago(r.at)}
                {r.times > 1 ? ` · ${r.times}×` : ''}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {KIND[r.kind] ?? r.kind}: {r.message}
              </Text>
            </View>
          ))}
        </>
      )}
      <Text style={styles.sub}>
        JavaScript errors only. A native crash (the app closing with nothing here) still comes from the phone's crash
        files.
      </Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    label: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    chips: { flexDirection: 'row', gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    chipTxt: { fontSize: 13, fontFamily: font.headingSemibold },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, flexBasis: '30%', padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.heading, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    group: { gap: 4, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.04) },
    tag: { fontSize: 12, fontFamily: font.headingSemibold, flex: 1 },
    count: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    msg: { fontSize: 13.5, color: colors.text },
    stack: {
      fontSize: 11,
      color: withAlpha(colors.text, 0.75),
      backgroundColor: withAlpha(colors.text, 0.05),
      padding: 8,
      borderRadius: 6,
    },
    err: { fontSize: 12.5, color: colors.amber },
  });
}
