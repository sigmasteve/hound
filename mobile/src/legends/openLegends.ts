import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '../lib/supabase';

// Opening Hound Legends, the separate game app, from Hound (0510).
//
// Try the game's own link first: houndgame:// (houndgame-staging:// from Hound
// Staging, so each opens its own game). Linking.openURL fails on both iPhone
// and Android when nothing on the phone handles the scheme, so no Info.plist
// or <queries> entry is needed and this works on 1.3.0 by update (canOpenURL
// would need the scheme listed in a native build). Without the game: its
// download link for this phone (Admin -> Hound Game -> Versions), else the
// Legends page on the website.
//
// Paths the game reads (its project, Dec 2026): call/flag | call/crates |
// call/play with ?from=<user id> (checked against hg_friends there). "auth/"
// is the game's sign-in; never send people there.

export type LegendsOpened = 'game' | 'download' | 'site';

export const LEGENDS_SITE = 'https://houndchallenge.net/legends';

export function legendsScheme(): string {
  return Constants.expoConfig?.scheme === 'hound-staging' ? 'houndgame-staging' : 'houndgame';
}

export async function legendsLinks(): Promise<{ ios: string | null; android: string | null } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('legends_links');
  if (error || !data) return null;
  const d = data as { ios?: string | null; android?: string | null };
  return { ios: d.ios ?? null, android: d.android ?? null };
}

export async function openLegends(path = ''): Promise<LegendsOpened> {
  if (Platform.OS !== 'web') {
    try {
      await Linking.openURL(`${legendsScheme()}://${path}`);
      return 'game';
    } catch {
      // Not on this phone.
    }
    const links = await legendsLinks().catch(() => null);
    const link = Platform.OS === 'android' ? links?.android : links?.ios;
    if (link) {
      try {
        await Linking.openURL(link);
        return 'download';
      } catch {
        // A TestFlight link without TestFlight: the website instead.
      }
    }
  }
  await Linking.openURL(LEGENDS_SITE).catch(() => {});
  return 'site';
}

// A friend's call (send-social-push's game_call): open the game on that call
// and tell Admin the tap happened and where it went.
export async function openGameCall(data: Record<string, unknown>): Promise<void> {
  const game = typeof data.game === 'string' && ['flag', 'crates', 'play'].includes(data.game) ? data.game : 'play';
  const from = typeof data.fromUserId === 'string' ? `?from=${encodeURIComponent(data.fromUserId)}` : '';
  const opened = await openLegends(`call/${game}${from}`);
  if (supabase && typeof data.callId === 'string') {
    await supabase.rpc('note_game_call_tap', { p_call: data.callId, p_opened: opened }).then(
      () => {},
      () => {},
    );
  }
}
