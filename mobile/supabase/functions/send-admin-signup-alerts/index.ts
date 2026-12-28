// Signup alerts for admins — see 0077_admin_signup_alerts.sql.
//   'signup'  one new user just signed up (from the profiles trigger)
//   'digest'  everyone who signed up in the last 24 hours (pg_cron,
//             once a day; sends nothing if there were none)
//   'test'    a signed-in admin checking alerts reach their own phone
//             (Admin → Signup alerts → Send me a test)
//   'batch'   0521: people whose app is now known (or not after 10 minutes),
//             from admin_signup_tick every minute: { people: [{ id, app, how }] }.
//             The title names the app; how 'group' is launch week's one alert
//             split by app. Marks them done (admin_signup_sent) only once Expo
//             took it, so a failed send goes again. 'signup' stays for 0077's
//             trigger until 0521 runs.
// Each admin chooses which of the first two they get
// (profiles.admin_signup_push / admin_signup_digest). A failure here
// never affects the signup itself: the calling side swallows it.
//
// Deploy with the Supabase CLI:
//   supabase functions deploy send-admin-signup-alerts

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000;
const DIGEST_NAMES_SHOWN = 5;

type Kind = 'signup' | 'digest' | 'test' | 'batch';
const KINDS: Kind[] = ['signup', 'digest', 'test', 'batch'];

interface PushMessage {
  title: string;
  body: string;
  data: Record<string, unknown>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function tokensFor(supabase: SupabaseClient, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const { data } = await supabase.from('device_push_tokens').select('expo_push_token').in('user_id', userIds);
  return (data ?? []).map((r: { expo_push_token: string }) => r.expo_push_token);
}

async function adminsWith(supabase: SupabaseClient, column: 'admin_signup_push' | 'admin_signup_digest'): Promise<string[]> {
  const { data } = await supabase.from('profiles').select('id').eq('is_admin', true).eq(column, true);
  return (data ?? []).map((r: { id: string }) => r.id);
}

// True when Expo took every batch.
async function send(tokens: string[], message: PushMessage): Promise<boolean> {
  const messages = tokens.map((to) => ({ to, sound: 'default', ...message }));
  let ok = true;
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => null);
    // One failed batch shouldn't stop the rest — same as the other jobs.
    if (!res || !res.ok) ok = false;
  }
  return ok;
}

function listNames(names: string[]): string {
  const shown = names.slice(0, DIGEST_NAMES_SHOWN);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  if (shown.length <= 2) return shown.join(' and ');
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

async function totalUsers(supabase: SupabaseClient): Promise<number | null> {
  // Without test accounts (0319: Google Play's pre-launch robots); before
  // 0319 has run, everyone.
  const counted = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('is_test', false);
  if (!counted.error) return counted.count ?? null;
  const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true });
  return count ?? null;
}


// ── 0521: alerts that name the app ──

type App = 'hound' | 'legends' | null;
type How = 'one' | 'group' | 'unknown';

interface Person {
  id: string;
  name: string;
  initials: string;
  username: string | null;
  email: string | null;
  created_at: string;
  app: App;
  phone: string | null;
  name_default: boolean;
  opened_both: boolean;
}

interface Batch {
  people: Person[];
  total: number;
  legends: number;
}

interface AdminPrefs {
  id: string;
  hound: boolean;
  legends: boolean;
}

const n = (x: number) => x.toLocaleString('en-US');
const isRelay = (email: string | null) => !!email && /@privaterelay\.appleid\.com$/i.test(email);

// What a person is called in an alert: their name unless it's a default
// ("Hound user", the start of their email), their username, the phone. Never
// an Apple relay address.
export function whoLine(p: Person): string {
  const parts: string[] = [];
  if (!p.name_default && p.name) parts.push(p.name);
  if (p.username) parts.push(`@${p.username}`);
  if (parts.length === 0) parts.push(p.email && !isRelay(p.email) ? p.email : p.name || 'Someone new');
  if (p.phone) parts.push(p.phone);
  return parts.join(' · ');
}

// The short form, for lists.
export function shortName(p: Person): string {
  if (!p.name_default && p.name) return p.name;
  if (p.username) return `@${p.username}`;
  return p.name || 'someone';
}

// One person's alert.
export function oneMessage(p: Person, total: number, legends: number): PushMessage {
  const data = {
    type: 'admin_signup',
    userId: p.id,
    name: p.name,
    initials: p.initials,
    email: p.email,
    createdAt: p.created_at,
    app: p.app,
  };
  if (p.app === 'legends') {
    return { title: 'New Legends player 🐾', body: `${whoLine(p)} · ${n(total)} users · ${n(legends)} from Legends`, data };
  }
  if (p.app === 'hound') {
    return { title: 'New Hound user 🎉', body: `${whoLine(p)} · that’s ${n(total)} users`, data };
  }
  return { title: 'New Hound account', body: `${whoLine(p)} · hasn’t opened either app yet · ${n(total)} users`, data };
}

// Launch week: one alert for everyone ready, split by app.
export function groupMessage(people: Person[], total: number): PushMessage {
  const by = (app: App) => people.filter((p) => p.app === app).map(shortName);
  const parts: string[] = [];
  const hound = by('hound');
  const legends = by('legends');
  const unknown = by(null);
  if (hound.length) parts.push(`${hound.length} Hound (${listNames(hound)})`);
  if (legends.length) parts.push(`${legends.length} Legends (${listNames(legends)})`);
  if (unknown.length) parts.push(`${unknown.length} not opened yet (${listNames(unknown)})`);
  return {
    title: `${people.length} new users 🎉`,
    body: `${parts.join(' · ')} · that’s ${n(total)} users`,
    data: { type: 'admin_signup_digest' },
  };
}

// The daily summary, split by app, with who opened both.
export function digestMessage(people: Person[], total: number): PushMessage | null {
  if (people.length === 0) return null;
  const by = (app: App) => people.filter((p) => p.app === app).map(shortName);
  const parts: string[] = [];
  const hound = by('hound');
  const legends = by('legends');
  const unknown = by(null);
  const both = people.filter((p) => p.opened_both).map(shortName);
  if (hound.length) parts.push(`Hound ${hound.length}: ${listNames(hound)}`);
  if (legends.length) parts.push(`Legends ${legends.length}: ${listNames(legends)}`);
  if (unknown.length) parts.push(`Not opened yet ${unknown.length}: ${listNames(unknown)}`);
  if (both.length) parts.push(`Tried both: ${listNames(both)}`);
  return {
    title: people.length === 1 ? '1 new user in the last day' : `${people.length} new users in the last day`,
    body: `${parts.join(' · ')} · ${n(total)} users in all.`,
    data: { type: 'admin_signup_digest' },
  };
}

// Whether an admin wants this person's alert: their switch for the app; one
// whose app isn't known yet goes to everyone with alerts on.
const wants = (a: AdminPrefs, p: Person) => (p.app === 'hound' ? a.hound : p.app === 'legends' ? a.legends : true);

async function sendBatch(
  supabase: SupabaseClient,
  ready: { id: string; app: App; how: How }[],
): Promise<Response> {
  const { data: batch, error } = await supabase.rpc('admin_signup_batch_json', { p_ids: ready.map((r) => r.id) });
  if (error || !batch) return json({ error: error?.message ?? 'No batch' }, 500);
  const { people, total, legends } = batch as Batch;
  const howOf = new Map(ready.map((r) => [r.id, r.how]));

  const { data: adminRows } = await supabase
    .from('profiles')
    .select('id, admin_signup_hound, admin_signup_legends')
    .eq('is_admin', true)
    .eq('admin_signup_push', true);
  const admins: AdminPrefs[] = (adminRows ?? []).map(
    (r: { id: string; admin_signup_hound: boolean; admin_signup_legends: boolean }) => ({
      id: r.id,
      hound: r.admin_signup_hound !== false,
      legends: r.admin_signup_legends !== false,
    }),
  );

  // Each admin's alerts, then one send per distinct message.
  const outbox = new Map<string, { message: PushMessage; admins: string[]; ids: string[] }>();
  const add = (message: PushMessage, adminId: string, ids: string[]) => {
    const key = JSON.stringify(message);
    const entry = outbox.get(key) ?? { message, admins: [], ids };
    entry.admins.push(adminId);
    outbox.set(key, entry);
  };
  for (const a of admins) {
    const mine = people.filter((p) => p.id !== a.id && wants(a, p));
    const grouped = mine.filter((p) => howOf.get(p.id) === 'group');
    const single = mine.filter((p) => howOf.get(p.id) !== 'group');
    for (const p of single) add(oneMessage(p, total, legends), a.id, [p.id]);
    if (grouped.length === 1) add(oneMessage(grouped[0], total, legends), a.id, [grouped[0].id]);
    else if (grouped.length > 1) add(groupMessage(grouped, total), a.id, grouped.map((p) => p.id));
  }

  // A person is done once every alert that names them went (or none was wanted).
  const failed = new Set<string>();
  let recipients = 0;
  for (const { message, admins: to, ids } of outbox.values()) {
    const tokens = await tokensFor(supabase, to);
    if (tokens.length === 0) continue;
    recipients += tokens.length;
    if (!(await send(tokens, message))) ids.forEach((id) => failed.add(id));
  }
  const done = ready
    .filter((r) => !failed.has(r.id))
    .map((r) => ({ id: r.id, app: people.find((p) => p.id === r.id)?.app ?? null, how: r.how }));
  if (done.length) await supabase.rpc('admin_signup_sent', { p_people: done });
  return json({ sent: done.length, failed: failed.size, recipients });
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Postgres calls this with the service role key; a signed-in admin
  // can call it too (the test button). Anyone else gets 401.
  const authHeader = req.headers.get('Authorization') ?? '';
  const isServiceRole = authHeader === `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`;
  let callerAdminId: string | null = null;
  if (!isServiceRole) {
    const callerClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
    } = await callerClient.auth.getUser();
    const { data: callerProfile } = caller
      ? await supabase.from('profiles').select('is_admin').eq('id', caller.id).single()
      : { data: null };
    if (!caller || !callerProfile?.is_admin) return json({ error: 'Unauthorized' }, 401);
    callerAdminId = caller.id;
  }

  const body = (await req.json().catch(() => ({}))) as {
    kind?: Kind;
    user_id?: string;
    people?: { id: string; app: App; how: How }[];
  };
  if (!body.kind || !KINDS.includes(body.kind)) return json({ error: 'Missing or invalid kind' }, 400);

  if (body.kind === 'test') {
    if (!callerAdminId) return json({ error: 'The test is sent to the signed-in admin who asks for it.' }, 400);
    const tokens = await tokensFor(supabase, [callerAdminId]);
    if (tokens.length === 0) return json({ sent: false, reason: 'No registered device for your account' });
    await send(tokens, {
      title: 'Hound admin',
      body: 'Signup alerts are working — you’ll get one like this when someone new joins.',
      data: { type: 'admin_signup_digest' },
    });
    return json({ sent: true, recipients: tokens.length });
  }

  if (body.kind === 'batch') {
    if (!isServiceRole) return json({ error: 'Unauthorized' }, 401);
    if (!Array.isArray(body.people) || body.people.length === 0) return json({ sent: 0 });
    return sendBatch(supabase, body.people);
  }

  if (body.kind === 'signup') {
    if (!body.user_id) return json({ error: 'Missing user_id' }, 400);
    const { data: newUser } = await supabase
      .from('profiles')
      .select('id, name, initials, email, created_at')
      .eq('id', body.user_id)
      .single<{ id: string; name: string; initials: string; email: string; created_at: string }>();
    if (!newUser) return json({ sent: false, reason: 'Profile not found' }, 404);

    const admins = (await adminsWith(supabase, 'admin_signup_push')).filter((id) => id !== newUser.id);
    const tokens = await tokensFor(supabase, admins);
    if (tokens.length === 0) return json({ sent: false, reason: 'No admin devices with signup alerts on' });

    const total = await totalUsers(supabase);
    await send(tokens, {
      title: 'New Hound user 🎉',
      body: `${newUser.name} (${newUser.email}) just signed up${total ? ` — that’s ${total.toLocaleString('en-US')} users` : ''}.`,
      // Enough for the app to open this person's Admin page straight
      // from the notification (RootNavigator's notification handler).
      data: {
        type: 'admin_signup',
        userId: newUser.id,
        name: newUser.name,
        initials: newUser.initials,
        email: newUser.email,
        createdAt: newUser.created_at,
      },
    });
    return json({ sent: true, recipients: tokens.length });
  }

  // digest: 0521's split by app, else as before.
  const split = await supabase.rpc('admin_signup_digest_json');
  if (!split.error && split.data) {
    const { people, total } = split.data as Batch;
    const message = digestMessage(people, total);
    if (!message) return json({ sent: false, reason: 'No signups in the last day' });
    const digestTokens = await tokensFor(supabase, await adminsWith(supabase, 'admin_signup_digest'));
    if (digestTokens.length === 0) return json({ sent: false, reason: 'No admin devices with the daily summary on' });
    await send(digestTokens, message);
    return json({ sent: true, recipients: digestTokens.length, signups: people.length });
  }

  const since = new Date(Date.now() - DIGEST_WINDOW_MS).toISOString();
  const { data: recent } = await supabase
    .from('profiles')
    .select('name')
    .gte('created_at', since)
    .order('created_at', { ascending: true });
  const names = (recent ?? []).map((r: { name: string }) => r.name);
  if (names.length === 0) return json({ sent: false, reason: 'No signups in the last day' });

  const tokens = await tokensFor(supabase, await adminsWith(supabase, 'admin_signup_digest'));
  if (tokens.length === 0) return json({ sent: false, reason: 'No admin devices with the daily summary on' });

  const total = await totalUsers(supabase);
  await send(tokens, {
    title: names.length === 1 ? '1 new Hound user in the last day' : `${names.length} new Hound users in the last day`,
    body: `${listNames(names)}${total ? ` · ${total.toLocaleString('en-US')} users in all` : ''}.`,
    data: { type: 'admin_signup_digest' },
  });
  return json({ sent: true, recipients: tokens.length, signups: names.length });
});
