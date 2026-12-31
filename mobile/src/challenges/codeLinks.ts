import { isStagingApp } from '../lib/appVersion';
import { getActiveRecording } from '../record/recorder';
import { noteRecordingLive } from '../record/recordApi';
import { openOverToday } from '../navigation/openOverToday';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { codeFrom } from './communityApi';
import { clubCodeFrom } from '../clubs/ClubJoinCard';
import { supabase } from '../lib/supabase';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import { globalIdFrom, keepInvite } from '../invites/pendingInvite';
import { holdForInvite } from '../home/dailySlot';

// A friend's, challenge's, club's or Global's link.
const INVITE_LINK = /(^hound(-staging)?:\/\/[fcg]\/|houndchallenge\.net\/[fcg]\/)/i;

// A community challenge link (K-04) opens Hound on that challenge's Join
// card: hound://c/<code> from the website's "Open in Hound" button, and
// houndchallenge.net/c/<code> itself where the app claims those links
// (iPhone universal links, from the build with associatedDomains). A
// friend's link (hound://f/<code>, houndchallenge.net/f/<code>: the QR on
// a share card or the Friends tab) asks to add them. Waits for the
// signed-in navigator, like a notification tap, and handles each link
// once.
export function useChallengeCodeLinks(
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>,
  signedIn: boolean,
  navReady: boolean,
  // Signed out (0484): a friend's, challenge's or club's link is kept on
  // the phone (invites/pendingInvite.ts) and used the moment they're in,
  // with the invited fast lane, instead of after the whole welcome.
  signedOut = false,
) {
  // Each link that arrives, numbered: a widget sends the same link every
  // tap, and each tap counts.
  const [link, setLink] = useState<{ url: string; n: number } | null>(null);
  const handled = useRef(0);

  useEffect(() => {
    const arrive = (u: string) => {
      // An invite comes before Today's pop-ups and tours (dailySlot.ts).
      if (INVITE_LINK.test(u)) holdForInvite();
      setLink((l) => ({ url: u, n: (l?.n ?? 0) + 1 }));
    };
    Linking.getInitialURL()
      .then((u) => u && arrive(u))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => arrive(e.url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!link || !signedOut || handled.current >= link.n) return;
    if (!INVITE_LINK.test(link.url)) return;
    handled.current = link.n;
    void keepInvite(link.url, 'link');
  }, [link, signedOut]);

  useEffect(() => {
    if (!link || !signedIn || !navReady || !navigationRef.isReady()) return;
    if (handled.current >= link.n) return;
    handled.current = link.n;
    const url = link.url;
    // The widgets (1.3.0): the Fasting widget, and "Log activity" on the
    // Hound widget. Each tap is noted for Admin → Apple Watch.
    const widget = /^hound(-staging)?:\/\/(fasting|move\/log)/i.exec(url);
    if (widget) {
      const fasting = widget[2].toLowerCase() === 'fasting';
      if (/[?&]from=widget/.test(url)) noteWidgetTap(fasting ? 'fasting' : 'activity');
      // With Today right under it, so Back is one tap home.
      if (fasting) openOverToday(navigationRef, 'Fasting');
      else openOverToday(navigationRef, 'Move', { log: true });
      return;
    }
    // The recording's Live Activity on the iPhone's Lock Screen (0332).
    if (/^hound(-staging)?:\/\/record/i.test(url)) {
      if (/[?&]from=live/.test(url)) {
        getActiveRecording()
          .then((r) => r && noteRecordingLive(r.sessionId, 'tap'))
          .catch(() => {});
      }
      openOverToday(navigationRef, 'Record');
      return;
    }
    if (/(^hound(-staging)?:\/\/f\/|houndchallenge\.net\/f\/)/i.test(url)) {
      const code = friendCodeFrom(url);
      if (code) void askToAddFriend(code);
      return;
    }
    // A Global's link (0543, houndchallenge.net/g/<id>): its invite with
    // Join, which goes straight on to the page's goal pick for a goal each.
    const global = globalIdFrom(url);
    if (global) {
      openOverToday(navigationRef, 'GlobalInvite', { challengeId: global });
      return;
    }
    if (!/(^hound(-staging)?:\/\/c\/|houndchallenge\.net\/c\/)/i.test(url)) return;
    // A club's code is 6 characters (0185), a challenge's 7.
    const code = codeFrom(url) ?? clubCodeFrom(url);
    if (code) openOverToday(navigationRef, 'JoinCode', { code });
  }, [link, signedIn, navReady, navigationRef]);
}

// The code in a friend link: the last part of the path, without any
// query or fragment a messaging app tacks on.
export function friendCodeFrom(url: string): string | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  const code = path.slice(path.lastIndexOf('/') + 1);
  return /^[A-Za-z0-9_-]{4,32}$/.test(code) ? code : null;
}

// "Add Sam as a friend?", then add them, the same as entering their code
// on the Friends tab.
async function askToAddFriend(code: string) {
  let name = 'this person';
  try {
    const { data } = (await supabase?.rpc('friend_code_owner_name', { code })) ?? {};
    const row = Array.isArray(data) ? data[0] : null;
    if (row?.name) name = row.name;
  } catch {
    // The name is only for the question; the add still works without it.
  }
  Alert.alert(`Add ${name} as a friend?`, 'From their Hound invite link.', [
    { text: 'Not now', style: 'cancel' },
    {
      text: 'Add friend',
      onPress: () => {
        supabaseFriendsProvider
          .addFriendByCode(code)
          .then(() => Alert.alert("You're now friends!", `${name === 'this person' ? 'They' : name} will show on your Together tab.`))
          .catch((e) => Alert.alert("Couldn't add them", e instanceof Error ? e.message : 'Try again.'));
      },
    },
  ]);
}

// A widget tap, for Admin (0274). Never in the way: no answer needed.
function noteWidgetTap(kind: 'fasting' | 'activity') {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_widget_tap', { p_kind: kind })).catch(() => {});
}

// The link to share for a Global (Admin → a Global → Share an invite link).
// houndchallenge.net reads production, so a staging copy's challenge isn't
// there: the staging app shares a hound-staging:// link instead, which opens
// only in Hound Staging.
export function globalInviteLink(challengeId: string): string {
  if (isStagingApp()) return `hound-staging://g/${challengeId}`;
  return `https://houndchallenge.net/g/${challengeId}`;
}
