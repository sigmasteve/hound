import { supabase } from '../lib/supabase';

// Test accounts (0319): accounts Google Play's pre-launch report makes when
// its robot taps "Continue with Google" on Google's test phones. Marked
// ones are out of Globals, the user count, Admin's engagement, the step
// rank and People you may know.

export interface TestAccount {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  markedAt: string | null;
  platform: string | null;
  version: string | null;
}

export interface TestAccounts {
  marked: TestAccount[];
  // Not marked, but they look like a robot's: name.12345@gmail.com, no
  // steps ever (any age since 0443; it was the last 30 days).
  maybe: TestAccount[];
}

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

const row = (r: any): TestAccount => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  email: String(r.email ?? ''),
  createdAt: String(r.created_at),
  markedAt: r.marked_at ?? null,
  platform: r.platform ?? null,
  version: r.version ?? null,
});

export async function getTestAccounts(): Promise<TestAccounts> {
  const { data, error } = await client().rpc('admin_test_accounts');
  if (error) throw new Error(/admin_test_accounts/.test(error.message) ? 'Run 0319_test_accounts.sql first.' : error.message);
  const d = (data ?? {}) as { marked?: unknown[]; maybe?: unknown[] };
  return { marked: (d.marked ?? []).map(row), maybe: (d.maybe ?? []).map(row) };
}

export async function setTestAccount(userId: string, isTest: boolean): Promise<{ leftGlobals: number }> {
  const { data, error } = await client().rpc('admin_set_test_account', { p_user: userId, p_test: isTest });
  if (error) throw new Error(/admin_set_test_account/.test(error.message) ? 'Run 0319_test_accounts.sql first.' : error.message);
  return { leftGlobals: Number((data as { left_globals?: number })?.left_globals ?? 0) };
}

// Mark all (0443): several at once. How many changed and Globals they left.
export async function setTestAccounts(userIds: string[], isTest: boolean): Promise<{ changed: number; leftGlobals: number }> {
  const { data, error } = await client().rpc('admin_set_test_accounts', { p_users: userIds, p_test: isTest });
  if (error) throw new Error(/admin_set_test_accounts/.test(error.message) ? 'Run 0443_test_accounts_older.sql first.' : error.message);
  const d = (data ?? {}) as { changed?: number; left_globals?: number };
  return { changed: Number(d.changed ?? 0), leftGlobals: Number(d.left_globals ?? 0) };
}

// Null before 0319 has run.
export async function isTestAccount(userId: string): Promise<boolean | null> {
  const { data, error } = await client().rpc('admin_is_test_account', { p_user: userId });
  if (error) return null;
  return !!data;
}

export function testAccountsSummary(t: TestAccounts): string {
  const m = t.marked.length;
  const base = m === 0 ? 'No test accounts marked' : `${m} test account${m === 1 ? '' : 's'} marked`;
  return t.maybe.length > 0 ? `${base} · ${t.maybe.length} to check` : base;
}
