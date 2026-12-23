import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { StepFreshAdminSection } from './StepFreshAdminSection';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getHealthSyncExtra,
  getHealthSyncOverview,
  type HealthSyncExtra,
  type HealthSyncOverview,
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
};
const ASK: Record<string, string> = {
  asked: 'Asked',
  answered: 'Answered',
  no_answer: 'Still no answer',
  gave_up: 'Stopped asking (three times)',
};
const label = (r: string) => REASON[r] ?? r;
const plat = (p: string) => PLATFORM[p] ?? p;

function ago(iso: string | null): string {
  if (!iso) return '';
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

// Admin → Status → Health syncs (0457; Steve, Dec 2026: "do we log when
// something is blocked or refused"): each phone's background syncs and its
// refused or failed Health reads, counted on the phone, the last 7 days.
export function HealthSyncAdminCard({ onChanged }: { onChanged?: (o: HealthSyncOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<HealthSyncOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<HealthSyncExtra | null>(null);

  useFocusEffect(
    useCallback(() => {
      getHealthSyncExtra(7)
        .then(setExtra)
        .catch(() => {});
      getHealthSyncOverview(7)
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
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
              <Text style={styles.note}>
                On iOS: {extra.devices.iphone} iPhones · {extra.devices.ipad} iPads (an iPad counts no steps itself)
              </Text>
            </>
          )}

          <StepFreshAdminSection />

          <Text style={styles.head}>Refused or failed reads</Text>
          {data.refused.length ? table(data.refused, 'times') : <Text style={styles.note}>None.</Text>}

          {data.people.length > 0 && <Text style={styles.head}>Who</Text>}
          {data.people.map((p, i) => (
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
