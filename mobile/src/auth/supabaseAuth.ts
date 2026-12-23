import type { Session } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';
import { signInWithGoogleNative, signOutGoogleNative } from './googleSignIn';
import { initialsFor } from './initials';
import { forgetThisDevice } from '../notifications/pushToken';
import type { AuthProviderId, AuthUser, SignUpInput } from './types';
import { lastUser, saveUser } from './userCache';
import { isNetworkError } from '../offline/network';
import { HAS_APPLE_NATIVE } from '../health/nativeBuild';

// Used instead of mockAuth.ts whenever a Supabase project is configured
// (see src/lib/supabase.ts / AuthContext.tsx). Every export here matches
// mockAuth.ts's signature so AuthContext.tsx and every screen are
// unaffected by which one is active.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

// `profiles` is populated by a DB trigger on signup (see
// supabase/migrations/0001_challenges_schema.sql), so this is the one
// place that turns "a Supabase auth user" into the AuthUser shape the rest
// of the app renders.
export async function userFromSession(session: Session, provider: AuthProviderId = 'email'): Promise<AuthUser> {
  const client = requireClient();
  const fallbackEmail = session.user.email ?? '';
  const { data, error } = await client
    .from('profiles')
    // Not email: other people's addresses aren't readable
    // (0092_hide_private_profile_columns.sql), and yours is in the session.
    .select('name, initials, is_admin, username, use_username, organization_id, org_role')
    .eq('id', session.user.id)
    .single();
  // No connection (offline mode, 0271): the profile kept from last time.
  if (!data && error && isNetworkError(error)) {
    const kept = await lastUser(session.user.id);
    if (kept) return kept;
  }
  if (!data) {
    // The trigger runs in the same transaction as the auth.users insert,
    // so this really only happens if it hasn't landed yet (rare, but
    // possible right after a signUp response) — fall back to what the
    // session itself already knows rather than surfacing an error here.
    const name = fallbackEmail.split('@')[0] || 'Hound user';
    return { id: session.user.id, name, email: fallbackEmail, initials: initialsFor(name), provider, isAdmin: false };
  }
  const user: AuthUser = {
    id: session.user.id,
    name: data.name,
    email: fallbackEmail,
    initials: data.initials,
    provider,
    isAdmin: data.is_admin ?? false,
    username: data.username,
    useUsername: data.use_username ?? false,
    organizationId: data.organization_id,
    orgRole: data.org_role as AuthUser['orgRole'],
    needsName: !hasSignUpName(session.user.user_metadata),
  };
  saveUser(user);
  return user;
}

// Whether sign-up gave the account a name: email sign-up sends `name`,
// Google and Apple fill `name` or `full_name`. Supabase shows "-" for
// none. setMyName fills `name` in, so this is true once someone has
// told Hound what to call them.
function hasSignUpName(meta: Record<string, unknown> | undefined): boolean {
  return ['name', 'full_name', 'display_name'].some((k) => {
    const v = meta?.[k];
    return typeof v === 'string' && v.trim() !== '' && v.trim() !== '-';
  });
}

// GoTrue's own message for a banned account ("User is banned") is easy to
// miss buried among the more common "invalid credentials" copy shown
// elsewhere — the structured 'user_banned' error code (see admin_ban_user,
// mobile/supabase/migrations/0031_admin_ban_user.sql) is the reliable way
// to detect it and show something clearer than passing the raw message
// through.
function authErrorMessage(error: { message: string; code?: string }): string {
  if (error.code === 'user_banned') {
    return 'This account has been suspended. Contact support if you think this is a mistake.';
  }
  return error.message;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  const client = requireClient();
  // Trimmed: the iPhone's keyboard suggestion and autofill put a space after
  // the address, and the server looks the email up exactly as sent, so
  // "name@gmail.com " was "Invalid login credentials" with the right password
  // (Dec 2026). Sign-up and Forgot password already trimmed.
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(authErrorMessage(error));
  return userFromSession(data.session, 'email');
}

export async function signUpWithEmail({ name, email, password }: SignUpInput): Promise<AuthUser> {
  const client = requireClient();
  const { data, error } = await client.auth.signUp({ email: email.trim(), password, options: { data: { name } } });
  if (error) throw new Error(error.message);
  if (!data.session) {
    // Email confirmation is on for this project — there's no session yet,
    // so there's nothing to sign the user into until they confirm and log
    // in for real.
    throw new Error('Check your email to confirm your account, then log in.');
  }
  return userFromSession(data.session, 'email');
}

// Facebook and Apple go through Supabase's generic OAuth redirect flow —
// an in-app browser tab to that provider's own consent screen. Google
// gets a different, better path below (the real native account picker);
// see mobile/README.md "Google Sign-In (native)" for why Google alone is
// worth the extra setup.
const SUPABASE_WEB_OAUTH_PROVIDER: Record<'facebook' | 'apple', 'facebook' | 'apple'> = {
  facebook: 'facebook',
  apple: 'apple',
};

async function signInWithWebOAuth(provider: 'facebook' | 'apple'): Promise<AuthUser> {
  const client = requireClient();
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await client.auth.signInWithOAuth({
    provider: SUPABASE_WEB_OAUTH_PROVIDER[provider],
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw new Error(error.message);
  if (!data.url) throw new Error('Could not start sign-in.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new Error('Sign-in was cancelled.');

  // Supabase's OAuth redirect carries the session in the URL fragment
  // (#access_token=...), not the query string, so URLSearchParams needs
  // the hash handed to it directly.
  const hash = result.url.split('#')[1] ?? '';
  const params = new URLSearchParams(hash);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) {
    throw new Error(
      params.get('error_description') ?? 'Sign-in did not return a session — is this provider enabled in Supabase?',
    );
  }

  const { data: sessionData, error: sessionError } = await client.auth.setSession({ access_token, refresh_token });
  if (sessionError || !sessionData.session) throw new Error(sessionError?.message ?? 'Sign-in failed.');
  return userFromSession(sessionData.session, provider);
}

async function signInWithGoogle(): Promise<AuthUser> {
  const client = requireClient();
  // Hound on the web (app.houndchallenge.net): Google's own page, then back
  // to Hound signed in (the session comes in the address; lib/supabase.ts).
  // On a computer Hound sits in a frame of itself (web/webFrame.ts), and
  // Google won't show in a frame, so the whole tab goes.
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const top = window.top ?? window;
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: top.location.origin, skipBrowserRedirect: true },
    });
    if (error) throw new Error(error.message);
    if (!data.url) throw new Error('Could not start sign-in.');
    top.location.assign(data.url);
    return new Promise<AuthUser>(() => {});
  }
  const idToken = await signInWithGoogleNative();
  const { data, error } = await client.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error) throw new Error(error.message);
  return userFromSession(data.session, 'google');
}

// Apple's own sheet (1.4.1, `HAS_APPLE_NATIVE`): Face ID, then Supabase
// takes Apple's identity token (signInWithIdToken, as Google's). Supabase's
// Apple provider must list the app's bundle id (app.hound.mobile) under its
// Client IDs for the token to be accepted. Apple gives the name only on the
// first sign-in, so it's saved then.
async function signInWithAppleNative(): Promise<AuthUser> {
  const client = requireClient();
  // A lazy require: phones on 1.4.0 and older don't carry the module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Apple = require('expo-apple-authentication') as typeof import('expo-apple-authentication');
  if (!(await Apple.isAvailableAsync().catch(() => false))) return signInWithWebOAuth('apple');
  let cred: import('expo-apple-authentication').AppleAuthenticationCredential;
  try {
    cred = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
    });
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') throw new Error('Sign-in was cancelled.');
    throw e instanceof Error ? e : new Error('Sign in with Apple didn’t work. Try again.');
  }
  if (!cred.identityToken) throw new Error('Apple didn’t return a sign-in. Try again.');
  const { data, error } = await client.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken });
  if (error || !data.session) throw new Error(error?.message ?? 'Sign-in failed.');
  const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ').trim();
  if (name && !data.session.user.user_metadata?.full_name) {
    // The profile's name too (set_my_name, as the wizard's About does);
    // the account was made a moment ago without one.
    await client.rpc('set_my_name', { p_name: name }).then(() => {}, () => {});
    await client.auth.updateUser({ data: { full_name: name, name } }).catch(() => {});
    const { data: fresh } = await client.auth.getSession();
    if (fresh.session) return userFromSession(fresh.session, 'apple');
  }
  return userFromSession(data.session, 'apple');
}

export async function signInWithProvider(provider: Exclude<AuthProviderId, 'email'>): Promise<AuthUser> {
  if (provider === 'google') return signInWithGoogle();
  if (provider === 'apple' && HAS_APPLE_NATIVE) return signInWithAppleNative();
  return signInWithWebOAuth(provider);
}

export async function signOut(): Promise<void> {
  const client = requireClient();
  // While still signed in: this phone stops getting this person's pushes
  // and reminders (H7 in the security review). Never blocks signing out.
  await forgetThisDevice();
  await signOutGoogleNative();
  const { error } = await client.auth.signOut();
  if (error) throw new Error(error.message);
}

// Points at the website's own reset-password page (site/reset-password.html)
// rather than a custom URL scheme — the app has no App Store listing yet,
// so an email client can't be relied on to hand a hound:// link back to
// it the way a universal link would, and the site already has the same
// Supabase client wired up (see site/reset-password.js). That page's URL
// has to be added to this Supabase project's Redirect URLs allow list
// (Authentication → URL Configuration) or GoTrue silently falls back to
// the project's plain Site URL instead.
const RESET_PASSWORD_URL = 'https://houndchallenge.net/reset-password.html';

export async function resetPasswordForEmail(email: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: RESET_PASSWORD_URL });
  if (error) throw new Error(error.message);
}
