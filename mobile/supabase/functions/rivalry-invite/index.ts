// Rivalries (0411): the emails a captain sends, and the sign-in their link
// gives.
//
//   { action: 'send', side, nudge? }   the captain, signed in: emails every
//       invite on their side not sent yet (or, nudge, every one not joined
//       and not sent in the last day), through Resend, with a button that
//       opens Hound signed in (https://houndchallenge.net/j/<token>) and the
//       side's team code for anyone who'd rather type it.
//   { action: 'signin', token }        anyone (the app, signed out, after
//       the link opened it): makes the account for the invited email if
//       there isn't one yet and returns a one-time sign-in for it, which the
//       app redeems with supabase.auth.verifyOtp({ token_hash, type:
//       'email' }). rivalry_invite_for_signin refuses an email that was on
//       Hound before the invite (they sign in as they always do), a link
//       over 30 days old or used 10 times, and a rivalry that's over.
//
// The tokens never reach a phone: rivalry_invites_to_send is service only
// and this function checks the caller captains the side.
//
// Deploy: supabase functions deploy rivalry-invite --no-verify-jwt
// (signin is called signed out). Uses RESEND_API_KEY, as send-invite-email.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
};
const SITE = 'https://houndchallenge.net';
const APP_STORE = 'https://apps.apple.com/app/id6816764199?pt=15499&ct=rivalry-email&mt=8';
const PLAY = 'https://play.google.com/store/apps/details?id=app.hound.mobile&referrer=utm_source%3Dhound%26utm_campaign%3Drivalry-email';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function oneLine(value: unknown, max = 60): string {
  const cleaned = String(value ?? '')
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > max ? cleaned.slice(0, max - 1) + '…' : cleaned;
}

const COLORS: Record<string, string> = {
  red: '#d94b4b', green: '#2e9e5b', blue: '#3b74d9', orange: '#e8772e',
  purple: '#8a5cd6', teal: '#1f9e9a', gold: '#c99a1d', navy: '#2b3f73',
};

type Batch = {
  invites: { id: number; email: string; name: string | null; token: string; nudge: boolean }[];
  rivalry: string; side: string; code: string; color: string; starts_on: string;
  others: string | null; captain: string | null; teammates: number;
};

function prettyCode(code: string): string {
  return code.slice(0, 3) + '-' + code.slice(3);
}

function emailFor(b: Batch, inv: Batch['invites'][number]) {
  const side = oneLine(b.side, 30);
  const rivalry = oneLine(b.rivalry);
  const captain = oneLine(b.captain ?? 'Your captain', 30);
  const first = oneLine((inv.name ?? '').split(' ')[0], 30);
  const vs = b.others ? oneLine(b.others, 80) : 'the other side';
  const color = COLORS[b.color] ?? '#e8772e';
  const link = `${SITE}/j/${inv.token}`;
  const starts = new Date(b.starts_on + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const subject = inv.nudge
    ? `${side} needs you: ${b.teammates} are in`
    : `${captain} put you on ${side} for ${rivalry}`;
  const lead = inv.nudge
    ? `${b.teammates} of your team are in already. Every step you take counts for ${side}.`
    : `${captain} put you on <b>${escapeHtml(side)}</b> against ${escapeHtml(vs)}. It starts ${escapeHtml(starts)}. Your team's score is its average, so everyone counts the same.`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f1ec;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1d1b18">
<div style="max-width:460px;margin:0 auto;padding:24px 16px">
  <div style="background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e2d8">
    <div style="background:${color};color:#fff;padding:18px 20px">
      <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">${escapeHtml(rivalry)}</div>
      <div style="font-size:24px;font-weight:700;margin-top:4px">${escapeHtml(side)}</div>
    </div>
    <div style="padding:20px">
      <p style="margin:0 0 12px;font-size:16px">${first ? `Hi ${escapeHtml(first)},` : 'Hi,'}</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.5">${lead}</p>
      <a href="${link}" style="display:block;text-align:center;background:#e8772e;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:14px;border-radius:12px">Join ${escapeHtml(side)}</a>
      <p style="margin:14px 0 0;font-size:13px;color:#6b655c;line-height:1.5">On your phone: tap the button, get Hound if you need it, then tap it again and you're in, no password.
      Or in Hound tap <b>Got a team code?</b> and enter <b style="font-family:ui-monospace,Menlo,monospace;letter-spacing:.06em">${escapeHtml(prettyCode(b.code))}</b>.</p>
      <p style="margin:14px 0 0;font-size:13px"><a href="${APP_STORE}" style="color:#3b74d9">App Store</a> · <a href="${PLAY}" style="color:#3b74d9">Google Play</a></p>
    </div>
  </div>
  <p style="font-size:11px;color:#8a8379;text-align:center;margin-top:14px">You got this because ${escapeHtml(captain)} added your email to ${escapeHtml(side)} on Hound. Not you? Ignore it and nothing happens.</p>
</div></body></html>`;
  const text = `${inv.nudge ? '' : `${captain} put you on ${side} for ${rivalry}. `}Join: ${link}\nOr in Hound tap "Got a team code?" and enter ${prettyCode(b.code)}.`;
  return { from: 'Hound <invites@houndchallenge.net>', to: [inv.email], subject, html, text };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === 'signin') {
      const token = String(body.token ?? '');
      if (!/^[a-f0-9]{20,64}$/.test(token)) return json({ error: 'That link doesn’t look right.' }, 400);
      const { data: inv, error } = await admin.rpc('rivalry_invite_for_signin', { p_token: token });
      if (error) throw error;
      if (!inv?.ok) return json({ ok: false, reason: inv?.reason ?? 'unknown' });
      const email = String(inv.email);
      // A new account for the invited email (confirmed: the link came to it),
      // named as the captain typed it so the wizard can skip asking.
      const created = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: inv.name ? { name: oneLine(inv.name) } : {},
      });
      if (created.error && !/already|registered|exists/i.test(created.error.message)) throw created.error;
      const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
      if (link.error) throw link.error;
      return json({ ok: true, token_hash: link.data.properties.hashed_token, type: 'email', email });
    }

    if (body.action === 'send') {
      const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
        auth: { persistSession: false },
      });
      const { data: { user } } = await caller.auth.getUser();
      if (!user) return json({ error: 'Sign in to do that.' }, 401);
      const side = String(body.side ?? '');
      // Checks the caller captains the side, and stamps the invites sent.
      const { data, error } = await admin.rpc('rivalry_invites_to_send', {
        p_caller: user.id, p_side: side, p_nudge: !!body.nudge,
      });
      if (error) return json({ error: error.message }, 403);
      const b = data as Batch;
      // Leave out addresses that bounced or marked Hound as spam (0437); each
      // one asked for is counted on Admin's Emails card.
      const ok = await Promise.all(
        b.invites.map((inv) =>
          admin
            .rpc('email_note', { p_kind: 'team_invite', p_email: inv.email, p_user: null })
            .then(({ data: okay, error: e }) => e || okay !== false),
        ),
      );
      b.invites = b.invites.filter((_, i) => ok[i]);
      let sent = 0;
      const failed: number[] = [];
      for (let i = 0; i < b.invites.length; i += 100) {
        const chunk = b.invites.slice(i, i + 100);
        const res = await fetch('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(chunk.map((inv) => emailFor(b, inv))),
        });
        if (res.ok) sent += chunk.length;
        else {
          console.error('Resend refused a batch', res.status, await res.text());
          failed.push(...chunk.map((c) => c.id));
        }
      }
      if (failed.length) await admin.rpc('rivalry_invites_unsend', { p_ids: failed });
      return json({ sent, failed: failed.length });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong. Try again in a minute.' }, 500);
  }
});
