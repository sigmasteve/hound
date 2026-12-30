import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { StepFreshAdminSection } from './StepFreshAdminSection';
import { WalksAdminSection } from './WalksAdminSection';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getHealthCheckOverview,
  getHealthSyncExtra,
  getHealthSyncOverview,
  getHealthSyncPeople,
  healthSyncSummary,
  type HealthCheckOverview,
  type HealthSyncExtra,
  type HealthSyncOverview,
  type HealthSyncPeople,
  type HealthSyncRow,
} from '../admin/adminApi';

const PLATFORM: Record<string, string> = { android: 'Android', ios: 'iPhone', web: 'Web' };
const REASON: Record<string, string> = {
  ok: 'Synced',
  no_session: 'Signed out',
  no_health: 'No Health connected',
  cant_read: 'Health refused the read',
  failed: 'Failed',
  restricted: 'Phone won’t run it (battery saving, refresh off)',
  unavailable: 'Not available on the phone',
  rate_limited: 'Too many calls (rate limited)',
  no_permission: 'Not allowed',
  background: 'Refused in the background',
  history: 'Older than 30 days',
  error: 'Other error',
  locked: 'Phone locked',
  not_determined: 'No answer from Apple Health yet',
  skipped: 'Skipped (5 minutes since the last)',
  wake_refused: 'Apple Health wouldn’t wake Hound',
  wake_failed: 'Couldn’t ask Apple Health to wake Hound',
};
const ASK: Record<string, string> = {
  asked: 'Asked',
  answered: 'Answered',
  no_answer: 'Still no answer',
  gave_up: 'Stopped asking (three times)',
};
// The live check's problems (health/liveCheck.ts codes) and fixes.
const PROBLEM: Record<string, string> = {
  not_asked: 'Apple Health never asked on this phone',
  steps_off: 'No steps in 7 days, workouts read (Steps off)',
  steps_none: 'No steps in 7 days',
  steps_none_today: '0 steps today',
  ipad_none_today: 'iPad: nothing in Health today',
  ipad_none_7d: 'iPad: nothing in Health in 7 days',
  workouts_off: 'Workouts not allowed',
  workouts_hound_only: 'Only Hound’s own workouts',
  hc_missing: 'Health Connect not on the phone',
  hc_update: 'Health Connect needs an update',
  hc_no_steps: 'Health Connect: Steps not allowed',
  hc_partial: 'Health Connect: some types off',
  hc_no_writer: 'No app writing steps to Health Connect',
  hc_no_background: 'Background reading off',
  server_behind: 'Phone ahead of Hound (sent then)',
  server_none_today: 'Nothing reached Hound today',
};
const FIX: Record<string, string> = {
  allow: 'Allow',
  open_health: 'Open Health',
  open_hc: 'Open Health Connect',
  get_hc: 'Get Health Connect',
  ask_workouts: 'Ask for workouts',
  background: 'Allow in background',
  log: 'Log a workout',
};
const problemLabel = (c: string) => PROBLEM[c] ?? (c.startsWith('steps_') ? `Steps read failed: ${label(c.slice(6))}` : c);
const label = (r: string) => REASON[r] ?? r;
// What the person can do, by why they need to reconnect (0485).
const RECONNECT: Record<string, string> = {
  not_determined: 'Apple Health has no answer for Hound on this phone (a reinstall or a new phone)',
  no_permission: 'Steps aren’t allowed',
};
const reconnectFix = (platform: string) =>
  platform === 'android'
    ? 'Ask them to open Move → Health data and tap Open Health Connect, then allow Steps.'
    : 'Ask them to open Move → Health data and tap Allow.';
const plat = (p: string) => PLATFORM[p] ?? p;

function ago(iso: string | null): string {
  if (!iso) return '';
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

// Admin → Status → Health syncs (0457; Steve, Dec 2026: "do we log when
// something is blocked or refused"): each phone's background syncs and its
// refused or failed Health reads, counted on the phone, the last 7 days.
export function HealthSyncAdminCard({
  onChanged,
  onLine,
}: {
  onChanged?: (o: HealthSyncOverview) => void;
  onLine?: (line: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<HealthSyncOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<HealthSyncExtra | null>(null);
  const [checks, setChecks] = useState<HealthCheckOverview | null>(null);
  const [people, setPeople] = useState<HealthSyncPeople | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getHealthSyncExtra(7)
        .then(setExtra)
        .catch(() => {});
      getHealthCheckOverview(7)
        .then(setChecks)
        .catch(() => {});
      const sorted = getHealthSyncPeople(7).catch(() => null);
      sorted.then(setPeople);
      getHealthSyncOverview(7)
        .then(async (d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
          const p = await sorted;
          onLine?.(
            p
              ? p.reconnect.length
                ? `${p.reconnect.length} need${p.reconnect.length === 1 ? 's' : ''} to reconnect Health`
                : 'No one needs to reconnect Health'
              : healthSyncSummary(d),
          );
        })
        .catch((e) =>
          setError(
            e instanceof Error && /admin_health_sync_overview/.test(e.message)
              ? 'Run 0457_health_sync_log.sql to see this.'
              : e instanceof Error
                ? e.message
                : 'Could not load.',
          ),
        );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const table = (rows: HealthSyncRow[], unit: string) =>
    rows.map((r, i) => (
      <View key={`${r.platform}-${r.reason}`} style={[styles.row, i > 0 && styles.divider]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{label(r.reason)}</Text>
          <Text style={styles.sub}>
            {plat(r.platform)} · {r.people} {r.people === 1 ? 'person' : 'people'}
            {r.inBackground ? ` · ${r.inBackground} in the background` : ''}
          </Text>
        </View>
        <Text style={[styles.count, r.reason === 'ok' && { color: colors.text }]}>
          {r.count.toLocaleString()} {unit}
        </Text>
      </View>
    ));

  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={styles.note}>
        What phones’ Health reads and background syncs did in the last 7 days, counted on the phone and sent with the next
        sync. Test accounts left out.
      </Text>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <Text style={styles.note}>
            {data.reporting} phones reported
            {data.byPlatform.length ? ` (${data.byPlatform.map((p) => `${plat(p.platform)} ${p.people}`).join(', ')})` : ''}.
          </Text>

          {people && (
            <>
              <Text style={styles.head}>Needs to reconnect</Text>
              {people.reconnect.length === 0 ? (
                <Text style={styles.note}>
                  No one. Everyone below is a phone that was locked or closed; their steps come when they open Hound.
                </Text>
              ) : (
                people.reconnect.map((p, i) => (
                  <View key={p.userId} style={[styles.person, i > 0 && styles.divider]}>
                    <View style={styles.rowTop}>
                      <Text style={[styles.name, { flex: 1 }]}>
                        {p.name}
                        {p.username ? <Text style={styles.sub}> @{p.username}</Text> : null}
                      </Text>
                      <Text style={styles.sub}>
                        {plat(p.platform)}
                        {p.version ? ` ${p.version}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.sub, { color: colors.amber }]}>{RECONNECT[p.why] ?? label(p.why)}</Text>
                    <Text style={styles.sub}>
                      Since {ago(p.since)}
                      {p.openedAt ? ` · opened Hound ${ago(p.openedAt)}` : ''}
                    </Text>
                    <Text style={styles.sub}>{reconnectFix(p.platform)}</Text>
                  </View>
                ))
              )}
              <Text style={styles.note}>
                Nothing to do: {people.locked.people} iPhone{people.locked.people === 1 ? '' : 's'} locked when Hound
                tried (Apple keeps Health shut while locked; it catches up when they open Hound) ·{' '}
                {people.background.people} Android phone{people.background.people === 1 ? '' : 's'} refused because
                Hound wasn’t open (until the build after 1.4.0)
                {people.reconnected ? ` · ${people.reconnected} reconnected since` : ''}.
              </Text>
            </>
          )}

          <Text style={styles.head}>Background syncs</Text>
          {data.bgRuns.length ? table(data.bgRuns, 'runs') : <Text style={styles.note}>None reported yet.</Text>}

          <Text style={styles.head}>Android: allowed to read in the background</Text>
          <Text style={styles.note}>
            {data.bgAccess.granted} yes · {data.bgAccess.missing} no
            {data.bgAccess.granted + data.bgAccess.missing === 0 ? ' (asked from the build after 1.4.0)' : ''}
          </Text>

          {extra && (
            <>
              <Text style={styles.head}>iPhone: Apple Health asked again</Text>
              <Text style={styles.note}>
                For a Hound with no answer on Steps (a reinstall, a new phone).{' '}
                {extra.asks.length
                  ? extra.asks.map((a) => `${ASK[a.reason] ?? a.reason} ${a.times} (${a.people})`).join(' · ')
                  : 'None yet.'}
              </Text>
              <Text style={styles.head}>iPhone 1.4.1: Apple Health woke Hound</Text>
              <Text style={styles.note}>
                For new steps or a workout, with Hound closed (at most hourly for steps; a locked phone can’t be read).{' '}
                {extra.wakes.length
                  ? extra.wakes.map((a) => `${label(a.reason)} ${a.times} (${a.people})`).join(' · ')
                  : 'None yet.'}
              </Text>
              <Text style={styles.head}>Apple Watch 1.4.1: steps sent from the wrist</Text>
              <Text style={styles.note}>
                {extra.watchSteps && extra.watchSteps.sends > 0
                  ? `${extra.watchSteps.sends} sends from ${extra.watchSteps.people} ${extra.watchSteps.people === 1 ? 'watch' : 'watches'} · ${extra.watchSteps.raises} raised someone’s steps (${extra.watchSteps.raisedPeople} people)`
                  : 'None yet.'}
              </Text>
              <Text style={styles.note}>
                On iOS: {extra.devices.iphone} iPhones · {extra.devices.ipad} iPads (an iPad counts no steps itself)
              </Text>
            </>
          )}

          {checks && (
            <>
              <Text style={styles.head}>Live check (welcome page and Health data)</Text>
              <Text style={styles.note}>
                {checks.people} people checked.{' '}
                {['welcome', 'health_data'].map((place) => {
                  const rows = checks.checks.filter((c) => c.place === place);
                  const sum = (t: string) => rows.filter((c) => c.tone === t).reduce((a, c) => a + c.times, 0);
                  return `${place === 'welcome' ? 'Welcome' : 'Health data'}: ${sum('ok')} green, ${sum('warn')} amber, ${sum('bad')} red. `;
                })}
              </Text>
              <Text style={styles.note}>
                {checks.problems.length
                  ? checks.problems.map((p) => `${problemLabel(p.code)} (${plat(p.platform)}) ${p.people}`).join(' · ')
                  : 'No problems found.'}
              </Text>
              {checks.fixes.length > 0 && (
                <Text style={styles.note}>Fixes tapped: {checks.fixes.map((f) => `${FIX[f.fix] ?? f.fix} ${f.times} (${f.people})`).join(' · ')}</Text>
              )}
            </>
          )}
          <StepFreshAdminSection />
          <WalksAdminSection />

          <Text style={styles.head}>Refused or failed reads</Text>
          {data.refused.length ? table(data.refused, 'times') : <Text style={styles.note}>None.</Text>}

          {people && people.other.length > 0 && <Text style={styles.head}>Other problems</Text>}
          {people?.other.map((p, i) => (
            <View key={p.userId} style={[styles.person, i > 0 && styles.divider]}>
              <View style={styles.rowTop}>
                <Text style={[styles.name, { flex: 1 }]}>{p.name}</Text>
                <Text style={styles.sub}>
                  {plat(p.platform)}
                  {p.version ? ` ${p.version}` : ''} · {ago(p.lastAt)}
                </Text>
              </View>
              <Text style={styles.sub}>
                {label(p.why)} · {p.times.toLocaleString()} times
              </Text>
              {p.detail ? (
                <Text style={styles.detail} numberOfLines={2}>
                  {p.detail}
                </Text>
              ) : null}
            </View>
          ))}

          {/* A server without 0485: everyone, as before. */}
          {people === null && data.people.length > 0 && <Text style={styles.head}>Who</Text>}
          {(people === null ? data.people : []).map((p, i) => (
            <View key={p.userId} style={[styles.person, i > 0 && styles.divider]}>
              <View style={styles.rowTop}>
                <Text style={[styles.name, { flex: 1 }]}>{p.name}</Text>
                <Text style={styles.sub}>
                  {plat(p.platform)}
                  {p.version ? ` ${p.version}` : ''} · {ago(p.lastAt)}
                </Text>
              </View>
              <Text style={styles.sub}>
                {p.refused} refused · background {p.bgOk} ok, {p.bgSkipped} skipped
                {p.topReason ? ` · mostly ${label(p.topReason).toLowerCase()}` : ''}
                {p.bgAccess ? ` · background access ${p.bgAccess === 'granted' ? 'yes' : 'no'}` : ''}
              </Text>
              {p.lastDetail ? (
                <Text style={styles.detail} numberOfLines={2}>
                  {p.lastDetail}
                </Text>
              ) : null}
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    head: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text, marginTop: 4 },
    error: { fontSize: 12.5, color: colors.amber },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    person: { paddingVertical: 8, gap: 2 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    name: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    detail: { fontSize: 11.5, color: withAlpha(colors.text, 0.5) },
    count: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.amber },
  });
}
