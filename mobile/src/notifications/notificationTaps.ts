import { noteRaceChase } from '../race3d/raceChaseApi';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { StackActions, type NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { openOverToday } from '../navigation/openOverToday';
import { markBroadcastOpened } from '../admin/broadcastApi';
import { noteRecordingLive } from '../record/recordApi';
import { noteBoardPushOpen } from '../rank/moveBoardApi';
import { openStreakSheet } from '../houndStreak/useHoundStreak';
import { noteWorldPushOpen } from '../world/worldApi';
import { noteStreak } from '../fasting/fastingApi';
import { noteGameLevel } from '../challenges/gameLevels';
import { noteIdea } from '../ideas/ideasApi';
import { noteStepFresh } from '../health/stepFreshness';
import { openGameCall } from '../legends/openLegends';

// Where tapping a push takes you. Pushes without one of these types just
// open the app, as before.
//   admin_signup         → that new person's Admin page
//   admin_signup_digest  → the Admin screen
//   friend_request       → the Friends tab (Accept/Decline is at the top)
//   friend_accepted      → the new friend's profile
//   nudge / reaction     → the challenge it came from; a nudge from a
//                          friend's page opens Today, which lists it
//   trash_talk           → the challenge whose wall it's on
//   bounty_posted /
//   bounty_claimed       → Today, which lists bounties
//   yard_pawprint /
//   yard_treat           → the Kennel, whose Yard lists visitors
//   gift                 → the Kennel, where the gift is waiting
//   club_post            → the club's page (0185), with its Join button
//   club_invite          → the Clubs tab, where the invite waits (0187)
//   pack_fun             → that Pack Activity (0192)
//   hoops / horse        → that game's challenge (0195, 0196)
//   game_levels          → New challenge, after a level that opened games (0421)
//   game_call            → Hound Legends itself, on the friend's call (0510);
//                          its download link or page without it
//   broadcast            → a push from Hound (0228): the Global challenge
//                          it invites to (with Join), or Today; the tap is
//                          counted for Admin
function routeFor(data: Record<string, unknown> | undefined): (() => [keyof RootStackParamList, any]) | null {
  if (!data) return null;
  if (data.type === 'admin_signup' && typeof data.userId === 'string') {
    return () => [
      'AdminUserDetail',
      {
        userId: data.userId,
        name: String(data.name ?? 'New user'),
        initials: String(data.initials ?? '?'),
        frameId: null,
        backgroundId: null,
        iconId: null,
        email: String(data.email ?? ''),
        lastActiveAt: null,
        createdAt: String(data.createdAt ?? new Date().toISOString()),
      },
    ];
  }
  if (data.type === 'admin_signup_digest') return () => ['Admin', undefined];
  if (data.type === 'friend_request') return () => ['Main', { tab: 'friends' }];
  // Together (0433): a chat message opens the chat; a comment opens the
  // recording it's on, or the Friends feed.
  if (data.type === 'chat' && typeof data.chatId === 'string') return () => ['Chat', { chatId: data.chatId }];
  if (data.type === 'social_comment' && typeof data.item === 'string') {
    const item = data.item;
    if (item.startsWith('rec:')) return () => ['SocialRecording', { sessionId: item.slice(4), comment: true }];
    return () => ['Main', { tab: 'friends' }];
  }
  if (data.type === 'friend_accepted' && typeof data.friendshipId === 'string' && typeof data.friendUserId === 'string') {
    return () => [
      'FriendDetail',
      {
        friendshipId: data.friendshipId,
        friendUserId: data.friendUserId,
        friendName: String(data.friendName ?? 'Your friend'),
        friendInitials: String(data.friendInitials ?? '?'),
        friendFrameId: (data.friendFrameId as string | null) ?? null,
        friendBackgroundId: (data.friendBackgroundId as string | null) ?? null,
        friendIconId: (data.friendIconId as string | null) ?? null,
      },
    ];
  }
  if (data.type === 'trash_talk' && typeof data.challengeId === 'string') {
    return () => ['ChallengeDetail', { challengeId: data.challengeId, tab: 'talk' }];
  }
  if (data.type === 'bounty_posted' || data.type === 'bounty_claimed') return () => ['Main', { tab: 'home' }];
  if (data.type === 'yard_pawprint' || data.type === 'yard_treat' || data.type === 'gift') return () => ['Kennel', undefined];
  // Bones from Hound (0219): Your look, where the balance is.
  if (data.type === 'bones_given') return () => ['Locker', undefined];
  if (data.type === 'club_post' && typeof data.clubId === 'string') return () => ['Club', { clubId: data.clubId }];
  if (data.type === 'club_invite') return () => ['Main', { tab: 'clubs' }];
  // A club you were in was deleted by its owner (0268).
  if (data.type === 'club_closed') return () => ['Main', { tab: 'clubs' }];
  if ((data.type === 'hoops' || data.type === 'horse' || data.type === 'golf' || data.type === 'derby' || data.type === 'shootout' || data.type === 'football' || data.type === 'bout' || data.type === 'titlebout') && typeof data.challengeId === 'string') {
    return () => ['ChallengeDetail', { challengeId: data.challengeId }];
  }
  // Added to a Global by Hound (0288, power users).
  if (data.type === 'global_added' && typeof data.challengeId === 'string') {
    return () => ['ChallengeDetail', { challengeId: data.challengeId }];
  }
  if (data.type === 'broadcast') {
    if (typeof data.challengeId === 'string') return () => ['GlobalInvite', { challengeId: data.challengeId }];
    return () => ['Main', { tab: 'home' }];
  }
  if (data.type === 'pack_fun' && typeof data.packId === 'string') return () => ['PackFun', { packId: data.packId }];
  // Fasting (0261): a pack fast's push opens it; the rest (a cheer, the
  // phone's own goal and check-in reminders) open Fasting.
  // Movement snacks' own nudge, and Move together's pushes (0275).
  if (data.type === 'move_snack') return () => ['MoveSnack', { source: 'nudge' }];
  if (data.type === 'move') {
    if (typeof data.packId === 'string') return () => ['MoveTogether', { packId: data.packId }];
    return () => ['Move', undefined];
  }
  // A recording's live notification (0332): tapped, or Finish.
  if (data.type === 'recording') {
    if (typeof data.sessionId === 'string') noteRecordingLive(data.sessionId, 'tap');
    return () => ['Record', undefined];
  }
  if (data.type === 'fasting') {
    if (typeof data.packId === 'string') return () => ['FastingPack', { packId: data.packId }];
    // The night-before nudge (0415): the ladder, and counted.
    if (data.streak === true) {
      noteStreak('nudge_open');
      return () => ['Fasting', { ladder: true }];
    }
    return () => ['Fasting', undefined];
  }
  // The Move board's and Fetch Trail's pushes (0359): the Move board opens
  // Today, where the check-in and today's board are; a beaten score opens
  // the trail, with the score to beat over it.
  if (data.type === 'move_board') return () => ['Main', { tab: 'home' }];
  // Someone beat your ghost (0372): their run, ready to race back.
  if (data.type === 'fetch_trail') return () => ['FetchTrail', typeof data.ghost === 'string' ? { ghost: data.ghost } : undefined];
  // Walk Around the World (0402): the pack reached a big country; its page
  // shows the moment.
  if (data.type === 'world' && typeof data.challengeId === 'string') return () => ['ChallengeDetail', { challengeId: data.challengeId }];
  // The chase in a Most steps race (0471): tagged, caught, held off.
  if (data.type === 'race_chase' && typeof data.challenge_id === 'string') return () => ['ChallengeDetail', { challengeId: data.challenge_id }];
  // Extended distance (0423): the month's push and the finish open the challenge.
  if (data.type === 'extended' && typeof data.challengeId === 'string') return () => ['ChallengeDetail', { challengeId: data.challengeId }];
  // Bone Pile (0390): passed, waved at, dared, given a Dig, or a friend's ask.
  // Rivalries (0413): the lead changing, the evening's standing, the result.
  if (data.type === 'rivalry' && typeof data.rivalryId === 'string') return () => ['Rivalry', { rivalryId: data.rivalryId }];
  // Ideas for Hound (0438): an idea you hearted shipped; its card on the board.
  if (data.type === 'ideas') return () => ['Ideas', typeof data.idea_id === 'string' ? { ideaId: data.idea_id } : undefined];
  // The Hound streak (0458): today isn't kept yet. Today, with the streak's sheet open.
  if (data.type === 'hound_streak') return () => ['Main', { tab: 'home' }];
  // Pair streaks (0439): asked to pair up, your turn, or a streak ending tonight.
  if (data.type === 'pair') return () => ['PairStreaks', undefined];
  // Weekly leagues (0440): a step from the line on Sunday, or the week's result.
  if (data.type === 'league') return () => ['League', { from: 'push' }];
  // A level that opened games (0421): New challenge, where they now show.
  if (data.type === 'game_levels') return () => ['Create', {}];
  if (data.type === 'pup_up') return () => ['PupUp', undefined];
  // The Daily Sniff (0455): a friend passed you, a wave or a dare, the morning paper.
  // Steps stopped (0475): the 6 PM nudge. Opening Today syncs them.
  if (data.type === 'steps_nudge') return () => ['Main', { tab: 'home' }];
  if (data.type === 'daily_sniff') return () => ['DailySniff', { from: 'push' }];
  // 2026 in Hound (0453): the one push on Dec 27 to people who hadn't opened Hound.
  if (data.type === 'year_recap') return () => ['YearRecap', { from: 'push' }];
  if (data.type === 'bone_pile') return () => ['BonePile', typeof data.ask === 'number' ? { ask: data.ask } : undefined];
  if (data.type === 'nudge' || data.type === 'reaction') {
    if (typeof data.challengeId === 'string') return () => ['ChallengeDetail', { challengeId: data.challengeId }];
    return () => ['Main', { tab: 'home' }];
  }
  return null;
}

// Covers both a tap while the app is running and the tap that launched
// it. Waits for the signed-in navigator to be ready before navigating,
// and handles each tap once. Web has no notifications (reading the last
// response throws there), so this does nothing on web.
export function useNotificationTaps(
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>,
  signedIn: boolean,
  navReady: boolean,
) {
  const [response, setResponse] = useState<Notifications.NotificationResponse | null>(null);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let subscription: { remove: () => void } | null = null;
    try {
      const launched = Notifications.getLastNotificationResponse();
      if (launched) setResponse(launched);
      subscription = Notifications.addNotificationResponseReceivedListener(setResponse);
    } catch {
      // A tap just opens the app, as it always has.
    }
    return () => subscription?.remove();
  }, []);

  useEffect(() => {
    if (!response || !signedIn || !navReady || !navigationRef.isReady()) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    // Pause and Resume on the recording's notification work without opening
    // a screen (liveRecording.android.ts handles them).
    if (response.actionIdentifier === 'rec_pause' || response.actionIdentifier === 'rec_resume') return;
    const data = response.notification.request.content.data as Record<string, unknown> | undefined;
    if (data?.type === 'broadcast' && typeof data.broadcastId === 'string') markBroadcastOpened(data.broadcastId).catch(() => {});
    if (data?.type === 'game_levels') noteGameLevel('push_open');
    if (data?.type === 'ideas') noteIdea('push_open');
    if (data?.type === 'steps_nudge') noteStepFresh('nudge_open');
    if ((data?.type === 'move_board' || data?.type === 'fetch_trail' || data?.type === 'bone_pile' || data?.type === 'rivalry' || data?.type === 'game_levels' || data?.type === 'pair' || data?.type === 'league' || data?.type === 'year_recap' || data?.type === 'hound_streak' || data?.type === 'race_chase') && typeof data.kind === 'string' && typeof data.day === 'string') {
      noteBoardPushOpen(data.kind, data.day);
    }
    if (data?.type === 'world' && typeof data.challengeId === 'string' && typeof data.stop === 'number') {
      noteWorldPushOpen(data.challengeId, typeof data.lap === 'number' ? data.lap : 1, data.stop);
    }
    if (data?.type === 'hound_streak') setTimeout(openStreakSheet, 700);
    if (data?.type === 'race_chase' && typeof data.challenge_id === 'string') noteRaceChase(data.challenge_id, 'push_open');
    if (data?.type === 'game_call') {
      try {
        Notifications.clearLastNotificationResponse();
      } catch {
        // `handled` already stops a repeat this session.
      }
      openGameCall(data).catch(() => {});
      return;
    }
    const route = routeFor(data);
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // Not critical — `handled` already stops a repeat this session.
    }
    if (!route) return;
    const [name, params] = route();
    // Today or a tab: back to the one already there, not a second copy on
    // top (React Navigation 7's navigate pushes; popTo returns to it).
    if (name === 'Main') navigationRef.dispatch(StackActions.popTo('Main', params as object | undefined));
    // Anything else opens with Today right under it, so Back is one tap home.
    else openOverToday(navigationRef, name, params as object | undefined);
  }, [response, signedIn, navReady, navigationRef]);
}
