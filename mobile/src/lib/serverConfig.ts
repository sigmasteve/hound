import { Platform } from 'react-native';

// Which Hound server this copy of the app talks to. On a phone it's the build's
// own (EXPO_PUBLIC_SUPABASE_*, from the EAS environment), as it always was.
//
// On the web one deployment answers at two addresses (Steve, Dec 2026: "I
// really need a way to modify staging admin from the web, especially with copy
// and pasting URLs into admin"): app.houndchallenge.net is production, and an
// address starting with "staging" (staging.houndchallenge.net, added to the
// same Vercel project) is the staging database, from
// EXPO_PUBLIC_STAGING_SUPABASE_* in Vercel's settings. No second project and no
// second build, so no extra deployments; each address keeps its own sign-in
// (the browser stores it by address), so the two never mix. If the staging
// settings are missing, the staging address shows Hound isn't configured
// rather than ever falling back to production.
//
// The staging settings are only read on the web, so a phone's bundle never
// holds staging's address (scripts/publish-update.sh checks it).

export function isStagingWebHost(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return /^staging[.-]/i.test(window.location.hostname);
}

const stagingWeb = isStagingWebHost();

export const SUPABASE_URL: string | undefined = stagingWeb
  ? process.env.EXPO_PUBLIC_STAGING_SUPABASE_URL
  : process.env.EXPO_PUBLIC_SUPABASE_URL;

export const SUPABASE_KEY: string | undefined = stagingWeb
  ? process.env.EXPO_PUBLIC_STAGING_SUPABASE_PUBLISHABLE_KEY
  : process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
