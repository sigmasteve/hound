import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { openOverToday } from '../navigation/openOverToday';
import { claimInvite, rivalryLinkFrom, signInWithInvite } from './rivalriesApi';

// Rivalry links (0411), signed in or out:
//   /j/<token> (a captain's email): signed out, signs in as the invited email
//     (the account is made on the first tap; RootNavigator then uses the
//     invite and takes the wizard's fast lane to the team). Signed in, puts
//     this account on the team (Apple's private email included) and opens it.
//   /r/<code> (a team code): opens Got a team code? with it filled in.
// hound://j/..., hound://r/..., and houndchallenge.net/j/..., /r/... where the
// phone hands the app those links.
export function useRivalryLinks(
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>,
  status: 'signedIn' | 'signedOut' | string,
  ready: boolean,
) {
  const [link, setLink] = useState<{ url: string; n: number } | null>(null);
  const handled = useRef(0);

  useEffect(() => {
    Linking.getInitialURL()
      .then((u) => u && rivalryLinkFrom(u) && setLink((l) => ({ url: u, n: (l?.n ?? 0) + 1 })))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => {
      if (rivalryLinkFrom(e.url)) setLink((l) => ({ url: e.url, n: (l?.n ?? 0) + 1 }));
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!link || !ready || !navigationRef.isReady()) return;
    if (status !== 'signedIn' && status !== 'signedOut') return;
    if (handled.current >= link.n) return;
    handled.current = link.n;
    const l = rivalryLinkFrom(link.url);
    if (!l) return;
    const nav = navigationRef.navigate as (n: string, p?: unknown) => void;
    if (l.code) {
      if (status === 'signedIn') openOverToday(navigationRef, 'TeamCode', { code: l.code });
      else nav('TeamCode', { code: l.code });
      return;
    }
    if (!l.token) return;
    if (status === 'signedIn') {
      claimInvite(l.token)
        .then((r) => openOverToday(navigationRef, 'Rivalry', { rivalryId: r.rivalry_id }))
        .catch((e) => Alert.alert('Couldn’t join the team', e instanceof Error ? e.message : 'Try again.'));
      return;
    }
    signInWithInvite(l.token)
      .then((r) => {
        if (r === 'ok') return;
        if (r === 'has_account') {
          Alert.alert('You’re on Hound already', 'Sign in the way you usually do and you’ll be put on your team.');
        } else {
          Alert.alert(
            r === 'over' ? 'That rivalry is over' : 'That link has run out',
            'Ask your captain for the team code, then tap “Got a team code?”.',
          );
        }
      })
      .catch((e) => Alert.alert('Couldn’t sign you in', e instanceof Error ? e.message : 'Try again.'));
  }, [link, status, ready, navigationRef]);
}
