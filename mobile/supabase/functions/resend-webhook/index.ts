// Resend tells Hound when an email bounced or someone marked it as spam
// (0437, the email cutback). Each such address goes on email_suppressions, and
// every email Hound sends checks that list first, so a dead address stops
// using up the day's emails.
//
// Set up once:
//   1. Deploy with: supabase functions deploy resend-webhook --no-verify-jwt
//      (Resend can't sign in; its own signature is checked below instead).
//   2. Resend → Webhooks → Add endpoint:
//      https://<project>.supabase.co/functions/v1/resend-webhook
//      with the events email.bounced and email.complained.
//   3. Copy the endpoint's signing secret (whsec_...) into the function's
//      secrets as RESEND_WEBHOOK_SECRET.
// Requests without a good signature are refused.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const TOLERANCE_S = 5 * 60;

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// Resend signs with Svix: base64(HMAC-SHA256(secret, `${id}.${timestamp}.${body}`)),
// the header holding one or more "v1,<signature>" separated by spaces.
async function verified(secret: string, id: string, timestamp: string, header: string, body: string): Promise<boolean> {
  const ts = Number(timestamp);
  if (!id || !Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    b64ToBytes(secret.startsWith('whsec_') ? secret.slice(6) : secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  const expected = bytesToB64(mac);
  return header
    .split(' ')
    .map((part) => part.split(',')[1] ?? '')
    .some((sig) => sig.length === expected.length && sig === expected);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET');
  if (!secret) return new Response('Not set up', { status: 503 });

  const body = await req.text();
  const ok = await verified(
    secret,
    req.headers.get('svix-id') ?? '',
    req.headers.get('svix-timestamp') ?? '',
    req.headers.get('svix-signature') ?? '',
    body,
  );
  if (!ok) return new Response('Bad signature', { status: 401 });

  // deno-lint-ignore no-explicit-any
  let event: any;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response('Bad body', { status: 400 });
  }
  const type = String(event?.type ?? '');
  const data = event?.data ?? {};
  const to: string[] = Array.isArray(data.to) ? data.to : data.to ? [data.to] : [];

  let reason: 'bounced' | 'complained' | null = null;
  let detail: string | null = null;
  if (type === 'email.bounced') {
    // A soft bounce (a full mailbox for now) isn't a reason to stop for good.
    const bounceType = String(data.bounce?.type ?? '');
    if (bounceType.toLowerCase() !== 'transient') reason = 'bounced';
    detail = [data.bounce?.type, data.bounce?.subType, data.bounce?.message].filter(Boolean).join(' · ') || null;
  } else if (type === 'email.complained') {
    reason = 'complained';
    detail = 'Marked as spam';
  }
  if (!reason || to.length === 0) {
    return new Response(JSON.stringify({ ok: true, ignored: type }), { headers: { 'Content-Type': 'application/json' } });
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  for (const email of to) {
    const { error } = await supabase.rpc('email_suppress', { p_email: email, p_reason: reason, p_detail: detail });
    if (error) {
      console.error('email_suppress failed', error.message);
      return new Response('Try again', { status: 500 });
    }
  }
  return new Response(JSON.stringify({ ok: true, suppressed: to.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
