import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { APP_VERSION } from '../lib/appVersion';

// What the phone's Health reads and background syncs did, counted on the
// phone and sent in a batch (0457, note_health_sync; Steve, Dec 2026: "Is
// there a way or do we log when something is blocked or refused"). Admin →
// Overview → Status → Health syncs. Counts a day, never one row a read, so a
// refused read every 10 minutes is one row with its count.
//
//   bg_run      a background sync: ok, no_session, cant_read, failed
//   bg_setup    the phone wouldn't schedule one: restricted, unavailable, failed
//   bg_access   Android, once a day: granted, missing, unsupported
//   read_failed a refused or failed Health read, by reason (reasonOf)
//   health_ask  iPhone: Apple Health asked again for a Hound with no
//               decision on Steps (0474): asked, answered, no_answer,
//               gave_up (three asks and still none)
//   bg_wake     iPhone 1.4.1: Apple Health woke Hound for new steps or a
//               workout (0514): ok, cant_read, no_session, no_health,
//               failed, skipped (within 5 minutes of the last), error

export type SyncKind =
  | 'bg_run'
  | 'bg_setup'
  | 'bg_access'
  | 'read_failed'
  | 'health_ask'
  | 'live_check'
  | 'live_fix'
  | 'bg_wake'
  | 'walk_prompt';

interface Row {
  day: string;
  kind: SyncKind;
  reason: string;
  n: number;
  bg_n: number;
  at: string;
  detail?: string;
}

const KEY = 'hound.healthSyncLog.v1';
let rows: Map<string, Row> | null = null;
let loading: Promise<Map<string, Row>> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let sending: Promise<void> | null = null;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function load(): Promise<Map<string, Row>> {
  if (rows) return Promise.resolve(rows);
  loading ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      const list = raw ? (JSON.parse(raw) as Row[]) : [];
      rows ??= new Map(list.map((r) => [`${r.day}|${r.kind}|${r.reason}`, r]));
      return rows;
    })
    .catch(() => (rows ??= new Map()));
  return loading;
}

function save(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (rows) AsyncStorage.setItem(KEY, JSON.stringify([...rows.values()].slice(-200))).catch(() => {});
  }, 500);
}

// Health Connect's and HealthKit's errors, sorted into a few reasons.
// HealthKit's own codes first (0474; Dec 2026, every iPhone refusal read
// "Other error"): 5 is no decision on access yet, 6 a locked phone.
export function reasonOf(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  const hk = /com\.apple\.healthkit\D+Code=(\d+)/i.exec(msg)?.[1];
  if (hk === '5') return 'not_determined';
  if (hk === '6') return 'locked';
  if (hk === '4') return 'no_permission';
  if (/quota|rate.?limit|too many/i.test(msg)) return 'rate_limited';
  // Health Connect's "must be in foreground" is a SecurityException, so it
  // goes before the permission check (0485: it was filed as Not allowed).
  if (/background|foreground/i.test(msg)) return 'background';
  if (/30 days|history|older than/i.test(msg)) return 'history';
  if (/permission|security|not authori[sz]ed|denied/i.test(msg)) return 'no_permission';
  if (/not available|unavailable|not installed|service/i.test(msg)) return 'unavailable';
  return 'error';
}

// Count one. `what` is the data type ("Steps") for a read.
export function noteHealthSync(kind: SyncKind, reason: string, what?: string, error?: unknown): void {
  if (Platform.OS === 'web') return;
  const msg = error instanceof Error ? error.message : error != null ? String(error) : '';
  const detail = [what, msg].filter(Boolean).join(': ').slice(0, 300) || undefined;
  const bg = AppState.currentState !== 'active';
  void load().then((m) => {
    const day = today();
    const k = `${day}|${kind}|${reason}`;
    const r = m.get(k);
    if (r) {
      r.n += 1;
      if (bg) r.bg_n += 1;
      r.at = new Date().toISOString();
      if (detail) r.detail = detail;
    } else {
      m.set(k, { day, kind, reason, n: 1, bg_n: bg ? 1 : 0, at: new Date().toISOString(), detail });
    }
    save();
  });
}

// A refused or failed read, with its error.
export function noteReadFailed(what: string, error: unknown): void {
  noteHealthSync('read_failed', reasonOf(error), what, error);
}

// Once a day is enough for an answer that rarely changes (bg_access).
export async function noteOncePerDay(kind: SyncKind, reason: string): Promise<void> {
  const m = await load();
  const day = today();
  if ([...m.values()].some((r) => r.day === day && r.kind === kind)) return;
  noteHealthSync(kind, reason);
}

// Send what's been counted and forget it. A server without 0457 keeps them
// for next time (capped at 200 rows on the phone).
export function flushHealthSync(): Promise<void> {
  if (sending) return sending;
  sending = (async () => {
    if (!supabase) return;
    const m = await load();
    if (m.size === 0) return;
    const batch = [...m.values()].slice(0, 100).map((r) => ({ ...r }));
    const { error } = await supabase.rpc('note_health_sync', {
      p_rows: batch,
      p_platform: Platform.OS,
      p_version: APP_VERSION,
    });
    if (error) return;
    // What was counted while sending stays for the next batch.
    for (const b of batch) {
      const k = `${b.day}|${b.kind}|${b.reason}`;
      const cur = m.get(k);
      if (!cur) continue;
      cur.n -= b.n;
      cur.bg_n = Math.max(0, cur.bg_n - b.bg_n);
      if (cur.n <= 0) m.delete(k);
    }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    await AsyncStorage.setItem(KEY, JSON.stringify([...m.values()])).catch(() => {});
  })()
    .catch(() => {})
    .finally(() => {
      sending = null;
    });
  return sending;
}
