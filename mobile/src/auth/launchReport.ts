import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { appVersionFields, installSourceFields } from '../admin/appVersions';
import { getPushPermission } from '../notifications/pushPermission';
import { registerForPushNotifications, touchLastActive } from '../notifications/supabaseNotifications';
import { flushAppErrors } from '../diagnostics/appErrors';

// Everything an app open tells the server about this person, in one
// profile update. It used to be five separate writes to the same row
// (Roshan's database report, Nov 2026):
//   last_active_at          send-login-reminders: who used the app today
//   app_* / os_version      Admin → App versions (0076)
//   app_install_*           Android: Play or the website APK (0163)
//   push_permission         Admin, and who gets the push ask (0081)
//   time_zone               reminders in their own evening (0088)
// and, on its own (0350), the phone's region setting (en-CA → CA): with the
// time zone, Admin → Where people are.
// Then it registers the phone for push once notifications are allowed.
// Never throws: a failed report just leaves the last one in place.
export async function reportLaunch(userId: string): Promise<void> {
  if (!supabase) return;
  const fields: Record<string, unknown> = { last_active_at: new Date().toISOString() };
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timeZone) fields.time_zone = timeZone;
  } catch {
    // The last saved zone (or US Eastern) is used.
  }
  const [permission, install] = await Promise.all([getPushPermission(), installSourceFields()]);
  if (permission) fields.push_permission = permission;
  Object.assign(fields, appVersionFields(), install);

  try {
    const { error } = await supabase.from('profiles').update(fields).eq('id', userId);
    // One update is all or nothing. If it's refused, still record the
    // open, so today's login reminder doesn't go to someone who's here.
    if (error) await touchLastActive(userId);
  } catch {
    // Offline.
  }
  // Its own call, so a server without 0350 can't spoil the update above.
  const region = phoneRegion();
  if (region) Promise.resolve(supabase.rpc('note_region', { p_region: region })).catch(() => {});
  // iPhone or iPad (0474): an iPad counts no steps itself, so Admin and the
  // step checks can tell them apart. Its own call, like the region.
  const device = phoneDevice();
  if (device) Promise.resolve(supabase.rpc('note_device', { p_device: device })).catch(() => {});
  // The errors kept since the last open (Admin → Status → App errors, 0479).
  flushAppErrors().catch(() => {});
  if (permission === 'granted') await registerForPushNotifications(userId).catch(() => {});
}

// 'iphone' or 'ipad' on iOS; null elsewhere (app_platform says Android).
export function phoneDevice(): 'iphone' | 'ipad' | null {
  if (Platform.OS !== 'ios') return null;
  return (Platform as { isPad?: boolean }).isPad ? 'ipad' : 'iphone';
}

// The phone's region from its locale ("en-CA" → "CA", "zh-Hans-CN" → "CN").
export function phoneRegion(): string | null {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    const part = locale.split(/[-_]/).slice(1).find((x) => /^[A-Za-z]{2}$/.test(x));
    return part ? part.toUpperCase() : null;
  } catch {
    return null;
  }
}
