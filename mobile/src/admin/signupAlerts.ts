import { supabase } from '../lib/supabase';

// An admin's own signup-alert choices — see 0077_admin_signup_alerts.sql
// and supabase/functions/send-admin-signup-alerts.

export interface SignupAlertPrefs {
  instant: boolean;
  digest: boolean;
  // 0521: which app's sign-ups each alert is for. Null before 0521 runs.
  hound: boolean | null;
  legends: boolean | null;
}

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export async function getSignupAlertPrefs(userId: string): Promise<SignupAlertPrefs> {
  const client = requireClient();
  const both = await client
    .from('profiles')
    .select('admin_signup_push, admin_signup_digest, admin_signup_hound, admin_signup_legends')
    .eq('id', userId)
    .single();
  if (!both.error) {
    const d = both.data;
    return { instant: !!d.admin_signup_push, digest: !!d.admin_signup_digest, hound: d.admin_signup_hound !== false, legends: d.admin_signup_legends !== false };
  }
  const { data, error } = await client.from('profiles').select('admin_signup_push, admin_signup_digest').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return { instant: !!data.admin_signup_push, digest: !!data.admin_signup_digest, hound: null, legends: null };
}

export async function setSignupAlertPrefs(userId: string, prefs: SignupAlertPrefs): Promise<void> {
  const { error } = await requireClient()
    .from('profiles')
    .update({
      admin_signup_push: prefs.instant,
      admin_signup_digest: prefs.digest,
      ...(prefs.hound === null ? {} : { admin_signup_hound: prefs.hound }),
      ...(prefs.legends === null ? {} : { admin_signup_legends: prefs.legends }),
    })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

// Sends one alert to this admin's own devices, to check it all works.
export async function sendTestSignupAlert(): Promise<{ sent: boolean; reason?: string }> {
  const { data, error } = await requireClient().functions.invoke('send-admin-signup-alerts', { body: { kind: 'test' } });
  if (error) {
    const context = (error as { context?: Response }).context;
    const detail = await context
      ?.clone()
      .json()
      .then((b) => (typeof b?.error === 'string' ? b.error : null))
      .catch(() => null);
    throw new Error(detail ?? error.message);
  }
  return (data as { sent: boolean; reason?: string }) ?? { sent: false };
}

// A person's Admin page (0521): which app they joined, and whether they've opened both.
export type JoinedApp = 'hound' | 'legends' | null;
export async function getJoinedApp(userId: string): Promise<{ app: JoinedApp; both: boolean } | null> {
  const { data, error } = await requireClient().rpc('admin_signup_app_of', { p_user: userId });
  if (error || !data) return null;
  const d = data as { app: JoinedApp; both: boolean };
  return { app: d.app ?? null, both: !!d.both };
}
