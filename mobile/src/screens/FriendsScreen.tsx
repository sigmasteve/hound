import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { OfflineStrip } from '../offline/OfflineStrip';
import { ActivityIndicator, Platform, Pressable, Share, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AndroidLogoIcon,
  AppleLogoIcon,
  CaretRightIcon,
  FireIcon,
  ChatCircleDotsIcon,
  HourglassIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  QrCodeIcon,
  UserPlusIcon,
} from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { LoadingView } from '../components/LoadingView';
import { TextField } from '../components/TextField';
import { ScanCodeModal } from '../components/ScanCodeModal';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { FRIENDS } from '../data/sampleData';
import { isSupabaseConfigured } from '../lib/supabase';
import { findUserByUsername, supabaseFriendsProvider, type UsernameMatch } from '../friends/supabaseFriends';
import { friendCodeUrl, type Friend } from '../friends/types';
import { getFriendActivityFeed } from '../friends/activityFeed';
import { useLabels } from '../labels/LabelsContext';
import { useAuth } from '../auth/AuthContext';
import { FindPeopleCard } from '../components/FindPeopleCard';
import { getDiscoveryConfig, inviteMessage, type DiscoveryConfig } from '../friends/discovery';
import type { RootStackParamList } from '../navigation/types';
import { tabColor } from '../tabs/tabColors';
import { useUnreadChats } from '../together/chatBadge';
import {
  cheer as cheerItem,
  getMovingToday,
  getSocialFeed,
  getSocialState,
  noteSocial,
  type FeedEntry,
  type FeedEventItem,
  type MovingFriend,
  type MovingToday,
  type SocialState,
} from '../together/socialApi';
import { ACT_ORANGE, EventFeedLine, RecordingFeedCard, RepsFeedCard, eventPhrase, fmtK, groupSocialFeed, type FeedRow } from '../together/FeedCards';
import { CommentsSheet } from '../together/CommentsSheet';

// Together → Friends (0433; Steve, Dec 2026: "It's not clear about adding
// friends and when the list is long, Nothing makes me scroll down more. It
// stops at 'show all 211'. The activity isn't obvious and adding friends or
// sending a link is hidden"; Fr1 on the design canvas). Top to bottom:
// Friends and Chats; the invite bar, always on screen, each of its three
// opening its panel right under it; friend requests; who's moving today;
// the feed (friends' walks, runs and rides recorded in Hound, reps, wins
// and records, each with a cheer and comments), paging on; sent invites.
// Every friend is a tap away on FriendsList ("All 211 ›").

type Panel = 'invite' | 'myCode' | 'find';

const PAGE = 20;
const RED = '#e5484d';
const ING: Record<string, string> = { walk: 'walking', run: 'running', hike: 'hiking', ride: 'riding' };

export function FriendsScreen({ onOpenFriend }: { onOpenFriend: (friend: Friend) => void }) {
  const { colors, text, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const blue = tabColor('together', mode);
  const unread = useUnreadChats();
  // null = still showing the sample fallback (either Supabase isn't
  // configured, or the real fetch hasn't resolved yet); once set, it
  // fully replaces the sample list — same "never break the screen, just
  // fall back" convention as ChallengesScreen.
  const [liveFriends, setLiveFriends] = useState<Friend[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Which of the invite bar's panels is open: null follows the default
  // (Find open while you have no friends yet), 'none' is closed.
  const [panel, setPanel] = useState<Panel | 'none' | null>(null);
  const [scanning, setScanning] = useState(false);
  // Someone not yet a friend, found by their exact username (null: nobody;
  // undefined: not looked up / looking).
  const [lookup, setLookup] = useState('');
  const [byUsername, setByUsername] = useState<UsernameMatch | null | undefined>(undefined);
  const [requesting, setRequesting] = useState(false);
  const [requestNote, setRequestNote] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  const [myCode, setMyCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);

  const { user } = useAuth();
  const { labelsForOrg } = useLabels();
  const labels = labelsForOrg(user?.organizationId);
  // Admin → Find people (0080). Null until loaded, or before 0080 runs —
  // the Find people card stays hidden either way.
  const [discovery, setDiscovery] = useState<DiscoveryConfig | null>(null);

  // The social parts (0433). Each stays hidden if it can't load.
  const [social, setSocial] = useState<SocialState | null>(null);
  const [moving, setMoving] = useState<MovingToday | null>(null);
  // The feed, newest first, as the server sent it (null: loading).
  const [entries, setEntries] = useState<FeedEntry[] | null>(null);
  // Before 0433: the older feed's events, with no cheers or comments.
  const [legacy, setLegacy] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [commentsFor, setCommentsFor] = useState<{ item: string; title: string } | null>(null);

  const loadFeed = useCallback(async () => {
    try {
      const fresh = await getSocialFeed(null, PAGE);
      setLegacy(false);
      setMore(fresh.length === PAGE);
      // Keep what was paged in below the fresh page (back from a recording,
      // its cheers and comments are new, the rest is as it was).
      setEntries((cur) => {
        if (!cur || cur.length <= fresh.length || fresh.length === 0) return fresh;
        const ids = new Set(fresh.map((e) => e.item));
        const oldest = fresh[fresh.length - 1].at;
        return [...fresh, ...cur.filter((e) => !ids.has(e.item) && e.at < oldest)];
      });
    } catch {
      // A server before 0433: the older feed, read only.
      try {
        const old = await getFriendActivityFeed(30);
        setLegacy(true);
        setMore(false);
        setEntries(
          old.map(
            (e): FeedEventItem => ({
              kind: e.kind,
              item: `legacy:${e.id}`,
              at: e.occurredAt,
              user: { id: e.userId, name: e.name, username: null, initials: e.initials, iconId: e.iconId, frameId: e.frameId, backgroundId: e.backgroundId },
              mine: false,
              detail: e.detail,
              cheers: 0,
              cheered: false,
              cheerers: [],
              comments: 0,
            }),
          ),
        );
      } catch {
        setEntries([]);
      }
    }
  }, []);

  const loadSocial = useCallback(() => {
    getMovingToday()
      .then(setMoving)
      .catch(() => setMoving(null));
    getSocialState()
      .then(setSocial)
      .catch(() => {});
    loadFeed();
  }, [loadFeed]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [friends, code] = await Promise.all([supabaseFriendsProvider.listFriends(), supabaseFriendsProvider.getMyFriendCode()]);
      setLiveFriends(friends);
      setMyCode(code);
      getDiscoveryConfig().then(setDiscovery);
    } catch {
      // Stay on the sample fallback on any failure — this screen never
      // shows an error state for the list itself, it just quietly
      // doesn't upgrade.
    }
  }, []);

  useEffect(() => {
    load();
    if (isSupabaseConfigured) noteSocial('feed');
  }, [load]);

  // On every focus (the first included): who's moving and the feed's
  // newest page, so a cheer or comment made on a recording shows here.
  useFocusEffect(
    useCallback(() => {
      if (isSupabaseConfigured) loadSocial();
    }, [loadSocial]),
  );

  const loadOlder = async () => {
    if (!entries || entries.length === 0 || loadingMore || legacy) return;
    setLoadingMore(true);
    try {
      const older = await getSocialFeed(entries[entries.length - 1].at, PAGE);
      setMore(older.length === PAGE);
      setEntries((cur) => {
        const have = new Set((cur ?? []).map((e) => e.item));
        return [...(cur ?? []), ...older.filter((e) => !have.has(e.item))];
      });
    } catch {
      // Try again with Show more.
    } finally {
      setLoadingMore(false);
    }
  };

  const patch = (item: string, p: Partial<FeedEntry>) =>
    setEntries((cur) => (cur ? cur.map((e) => (e.item === item ? ({ ...e, ...p } as FeedEntry) : e)) : cur));

  // Cheer, or take it back, at once; the server's answer then wins.
  const toggleCheer = (row: FeedRow) => {
    if (legacy || row.mine) return;
    const on = !row.cheered;
    patch(row.item, { cheered: on, cheers: Math.max(0, row.cheers + (on ? 1 : -1)) });
    cheerItem(row.item, on)
      .then((c) => patch(row.item, c))
      .catch(() => patch(row.item, { cheered: row.cheered, cheers: row.cheers }));
  };

  const sendInvite = async () => {
    setInviteError(null);
    setInviteSuccess(null);
    setInviting(true);
    try {
      await supabaseFriendsProvider.inviteByEmail(inviteEmail);
      setInviteSuccess(`Invite sent to ${inviteEmail.trim()}.`);
      setInviteEmail('');
      await load();
    } catch (e) {
      setInviteError(e instanceof Error ? e.message : 'Could not send that invite — try again.');
    } finally {
      setInviting(false);
    }
  };

  const copyMyLink = async () => {
    if (!myCode) return;
    await Clipboard.setStringAsync(friendCodeUrl(myCode));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareMyLink = () => {
    if (!myCode) return;
    Share.share({ message: inviteMessage(myCode) }).catch(() => {});
  };

  const redeemCode = async (code: string = redeemInput) => {
    setRedeemError(null);
    setRedeemSuccess(null);
    setRedeeming(true);
    try {
      await supabaseFriendsProvider.addFriendByCode(code);
      setRedeemSuccess("You're now friends!");
      setRedeemInput('');
      await load();
      loadSocial();
    } catch (e) {
      setRedeemError(e instanceof Error ? e.message : 'Could not add that — try again.');
    } finally {
      setRedeeming(false);
    }
  };

  const respond = async (friendshipId: string, action: 'accept' | 'remove') => {
    setBusyId(friendshipId);
    try {
      if (action === 'accept') await supabaseFriendsProvider.acceptFriendRequest(friendshipId);
      else await supabaseFriendsProvider.removeFriendship(friendshipId);
      await load();
      if (action === 'accept') loadSocial();
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    setRequestNote(null);
    if (!isSupabaseConfigured || !/^@?[A-Za-z0-9_]{3,20}$/.test(lookup.trim())) {
      setByUsername(undefined);
      return;
    }
    let live = true;
    setByUsername(undefined);
    const t = setTimeout(() => {
      findUserByUsername(lookup)
        .then((m) => live && setByUsername(m))
        .catch(() => live && setByUsername(null));
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [lookup]);

  const requestByUsername = async (m: UsernameMatch) => {
    setRequesting(true);
    setRequestNote(null);
    try {
      await supabaseFriendsProvider.sendFriendRequest(m.userId);
      setRequestNote(`Friend request sent to @${m.username}.`);
      await load();
    } catch (e) {
      setRequestNote(e instanceof Error ? e.message : 'Could not send the request.');
    } finally {
      setRequesting(false);
    }
  };

  const rows = useMemo(() => (entries ? groupSocialFeed(entries) : null), [entries]);

  if (liveFriends === null) {
    // A real backend exists but its first fetch hasn't resolved yet —
    // one real spinner, then never again (MainScreen only renders the
    // active tab, so every visit remounts this screen).
    if (isSupabaseConfigured) {
      return (
        <View style={styles.loadingScreen}>
          <LoadingView />
        </View>
      );
    }

    // No backend configured at all — there's no fetch to wait on, so
    // this goes straight to the honest sample fallback instead of
    // spinning forever.
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={text.h2}>Friends</Text>

        <Card style={styles.inviteCard} elevated={false}>
          <UserPlusIcon size={17} color={colors.accentActive} />
          <Text style={styles.inviteText}>Send one link. It works on iPhone and Android.</Text>
          <Text style={styles.inviteLink}>hound.app/u/jordan</Text>
          <Button label="Copy" variant="primary" small />
        </Card>

        {FRIENDS.map((f) => (
          <Card key={f.name} style={styles.friendRow} elevated={false}>
            <Avatar initials={f.initials} tint={f.tint} />
            <View style={{ flex: 1, gap: 2, minWidth: 120 }}>
              <Text style={styles.friendName}>{f.name}</Text>
              <Text style={styles.friendSub}>{f.sub}</Text>
            </View>
            <View style={styles.platformBadge}>
              {f.platform === 'Apple Health' ? (
                <AppleLogoIcon size={12} color={colors.neutral200} weight="fill" />
              ) : (
                <AndroidLogoIcon size={12} color={colors.neutral200} />
              )}
              <Text style={styles.platformText}>{f.platform}</Text>
            </View>
            <View style={styles.syncRow}>
              <View style={[styles.dot, { backgroundColor: f.syncColor }]} />
              <Text style={[styles.syncText, { color: f.syncColor }]}>{f.sync}</Text>
            </View>
            <Button label="Challenge" small />
          </Card>
        ))}

        <Text style={styles.pendingLabel}>Pending</Text>
        <Card style={styles.pendingRow} elevated={false}>
          <View style={styles.pendingAvatar}>
            <HourglassIcon size={15} color={colors.neutral500} />
          </View>
          <Text style={styles.pendingEmail}>kate.n@gmail.com</Text>
          <Text style={styles.pendingMeta}>Invited 3 days ago</Text>
          <Button label="Resend" variant="ghost" small />
        </Card>
      </ScrollView>
    );
  }

  const accepted = liveFriends.filter((f) => f.status === 'accepted').sort((a, b) => a.name.localeCompare(b.name));
  const receivedInvites = liveFriends.filter((f) => f.status === 'pending' && !f.requestedByMe);
  const sentInvites = liveFriends.filter((f) => f.status === 'pending' && f.requestedByMe);
  const friendOf = (userId: string) => accepted.find((f) => f.userId === userId);
  const open: Panel | null = panel === 'none' ? null : (panel ?? (accepted.length === 0 ? 'find' : null));
  const handle = lookup.trim().replace(/^@/, '');
  const looksLikeUsername = /^[A-Za-z0-9_]{3,20}$/.test(handle);
  const alreadyFriend = accepted.some((f) => f.username?.toLowerCase() === handle.toLowerCase());
  const showComments = !legacy && social?.commentsOn !== false;
  const chatsOn = social?.chatsOn !== false;

  const pick = (p: Panel) => {
    if (open === p) {
      setPanel('none');
      return;
    }
    noteSocial(p === 'invite' ? 'invite_link' : p === 'myCode' ? 'invite_code' : 'invite_find');
    if (p === 'invite') shareMyLink();
    setPanel(p);
  };

  // Who's moving today: recording now first, then the most today.
  const faces: MovingFriend[] = moving ? [...moving.people].sort((a, b) => (b.recording ? 1 : 0) - (a.recording ? 1 : 0) || b.total - a.total) : [];

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {/* Offline (0271): your friends as last loaded. */}
      <OfflineStrip cacheKeys={[`friends:${user?.id ?? ''}`]} />
      <View style={styles.titleRow}>
        <Text style={text.h2}>Friends</Text>
        {chatsOn && (
          <Pressable
            onPress={() => navigation.navigate('Chats')}
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? `Chats, ${unread} unread` : 'Chats'}
            style={({ pressed }) => [styles.chatsBtn, { borderColor: withAlpha(blue, 0.55), backgroundColor: withAlpha(blue, 0.12) }, pressed && { opacity: 0.7 }]}
          >
            <ChatCircleDotsIcon size={18} color={blue} weight="fill" />
            <Text style={[styles.chatsText, { color: blue }]}>Chats</Text>
            {unread > 0 && (
              <View style={styles.redCount}>
                <Text style={styles.redCountText}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            )}
          </Pressable>
        )}
      </View>

      {/* The invite bar: always here, whatever the list's length. */}
      <View style={styles.inviteBar}>
        <Pressable
          onPress={() => pick('invite')}
          disabled={!myCode}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === 'invite' }}
          style={({ pressed }) => [styles.barBtn, styles.barPrimary, pressed && { opacity: 0.8 }, !myCode && { opacity: 0.5 }]}
        >
          <LinkIcon size={16} color="#fff" weight="bold" />
          <Text style={styles.barPrimaryText} numberOfLines={1}>
            Invite a friend
          </Text>
        </Pressable>
        <Pressable
          onPress={() => pick('myCode')}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === 'myCode' }}
          style={({ pressed }) => [styles.barBtn, styles.barQuiet, open === 'myCode' && { borderColor: blue, backgroundColor: withAlpha(blue, 0.12) }, pressed && { opacity: 0.75 }]}
        >
          <QrCodeIcon size={16} color={blue} weight={open === 'myCode' ? 'fill' : 'regular'} />
          <Text style={styles.barText} numberOfLines={1}>
            My code
          </Text>
        </Pressable>
        <Pressable
          onPress={() => pick('find')}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === 'find' }}
          style={({ pressed }) => [styles.barBtn, styles.barQuiet, open === 'find' && { borderColor: blue, backgroundColor: withAlpha(blue, 0.12) }, pressed && { opacity: 0.75 }]}
        >
          <MagnifyingGlassIcon size={16} color={blue} weight={open === 'find' ? 'bold' : 'regular'} />
          <Text style={styles.barText} numberOfLines={1}>
            Find
          </Text>
        </Pressable>
      </View>

      {open === 'invite' && (
        <Card style={{ gap: 12 }} elevated={false}>
          <View style={{ gap: 2 }}>
            <Text style={styles.sectionTitle}>Invite a friend</Text>
            <Text style={styles.footNote}>Send one link. It works on iPhone and Android, and adds you as friends.</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Share the link" variant="primary" small disabled={!myCode} onPress={shareMyLink} />
            <Button label={copied ? 'Copied!' : 'Copy link'} small disabled={!myCode} onPress={copyMyLink} />
          </View>
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <TextField
                label="Or invite by email"
                value={inviteEmail}
                onChangeText={setInviteEmail}
                placeholder="friend@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                style={{ flex: 1 }}
              />
              <View style={styles.inlineAction}>
                <Button label={inviting ? 'Sending…' : 'Send'} variant="primary" small disabled={inviting || !inviteEmail.trim()} onPress={sendInvite} />
              </View>
            </View>
            {inviteError && <Text style={styles.errorNote}>{inviteError}</Text>}
            {inviteSuccess && !inviteError && <Text style={styles.successNote}>{inviteSuccess}</Text>}
          </View>
        </Card>
      )}

      {open === 'myCode' && (
        <Card style={{ gap: 12 }} elevated={false}>
          {myCode && (
            <View style={styles.qrWrap}>
              <QRCode value={friendCodeUrl(myCode)} size={140} color={colors.text} backgroundColor={colors.surface} />
            </View>
          )}
          {/* The code itself, big enough to read out or type in — friends
              enter it under Find → "Friend's code or link". */}
          {myCode && (
            <View style={styles.myCodeBlock}>
              <Text style={styles.myCodeLabel}>YOUR FRIEND CODE</Text>
              <Text style={styles.myCodeValue} selectable>
                {myCode}
              </Text>
            </View>
          )}
          <Text style={[styles.inviteLink, { textAlign: 'center' }]}>{myCode ? friendCodeUrl(myCode) : '—'}</Text>
          {myCode && (
            <Text style={[styles.footNote, { textAlign: 'center' }]}>
              Friends with Hound can scan it or enter the code. The link helps friends without Hound get the app first, then add you.
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
            <Button label={copied ? 'Copied!' : 'Copy link'} small disabled={!myCode} onPress={copyMyLink} />
            <Button label="Share" variant="primary" small disabled={!myCode} onPress={shareMyLink} />
          </View>
        </Card>
      )}

      {open === 'find' && (
        <>
          {discovery && <FindPeopleCard searchEnabled={discovery.searchEnabled} suggestionsEnabled={discovery.suggestionsEnabled} onChanged={load} />}
          <Card style={{ gap: 12 }} elevated={false}>
            {accepted.length === 0 && (
              <View style={{ gap: 2 }}>
                <Text style={styles.sectionTitle}>Enjoy with Friends</Text>
                <Text style={styles.footNote}>Find someone by their @username, enter their code, or tap Invite a friend.</Text>
              </View>
            )}
            <TextField
              label="Their @username"
              value={lookup}
              onChangeText={setLookup}
              placeholder="@username"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              icon={<MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />}
            />
            {looksLikeUsername && alreadyFriend && <Text style={styles.footNote}>@{handle} is already your friend.</Text>}
            {looksLikeUsername && !alreadyFriend && byUsername && (
              <View style={styles.friendListRow}>
                <Avatar initials={byUsername.initials} tint={TINT_N} frameId={byUsername.frameId} backgroundId={byUsername.backgroundId} iconId={byUsername.iconId} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.friendName} numberOfLines={1}>
                    @{byUsername.username}
                  </Text>
                  <Text style={styles.footNote} numberOfLines={1}>
                    {byUsername.name} · on Hound
                  </Text>
                </View>
                <Button
                  label={requesting ? 'Sending…' : 'Add friend'}
                  variant="primary"
                  small
                  disabled={requesting || !!requestNote}
                  onPress={() => requestByUsername(byUsername)}
                />
              </View>
            )}
            {looksLikeUsername && !alreadyFriend && byUsername === null && (
              <Text style={styles.footNote}>Nobody on Hound goes by @{handle}. Check the spelling, or ask them for their friend code.</Text>
            )}
            {requestNote && <Text style={styles.footNote}>{requestNote}</Text>}

            <View style={styles.divider} />
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <TextField
                label="Friend's code or link"
                value={redeemInput}
                onChangeText={setRedeemInput}
                placeholder="e.g. Ab3xK9pQ"
                autoCapitalize="none"
                style={{ flex: 1 }}
              />
              <View style={styles.inlineAction}>
                <Button label={redeeming ? 'Adding…' : 'Add'} variant="primary" small disabled={redeeming || !redeemInput.trim()} onPress={() => redeemCode()} />
              </View>
            </View>
            {/* Phones only: the web preview has no camera to scan with. */}
            {Platform.OS !== 'web' && (
              <>
                <Button
                  label="Scan their QR code"
                  icon={<QrCodeIcon size={14} color={colors.accent} />}
                  disabled={redeeming}
                  onPress={() => setScanning(true)}
                />
                <ScanCodeModal
                  visible={scanning}
                  onClose={() => setScanning(false)}
                  onScanned={(data) => {
                    setScanning(false);
                    setRedeemInput(data);
                    redeemCode(data);
                  }}
                />
              </>
            )}
            {redeemError && <Text style={styles.errorNote}>{redeemError}</Text>}
            {redeemSuccess && !redeemError && <Text style={styles.successNote}>{redeemSuccess}</Text>}
          </Card>
        </>
      )}

      {/* A friend request is the one thing here that needs an answer. */}
      {receivedInvites.length > 0 && (
        <>
          <Text style={styles.pendingLabel}>Friend requests · {receivedInvites.length}</Text>
          {receivedInvites.map((f) => (
            <Card key={f.friendshipId} style={styles.pendingRow} elevated={false}>
              <Avatar initials={f.initials} tint={TINT_A} frameId={f.frameId} backgroundId={f.backgroundId} iconId={f.iconId} level={f.level} />
              <Text style={styles.friendName}>{f.name}</Text>
              <Text style={styles.pendingMeta}>wants to be friends</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button label="Accept" variant="primary" small disabled={busyId === f.friendshipId} onPress={() => respond(f.friendshipId, 'accept')} />
                <Button label="Decline" small disabled={busyId === f.friendshipId} onPress={() => respond(f.friendshipId, 'remove')} />
              </View>
            </Card>
          ))}
        </>
      )}

      {/* Pair streaks (0439): a streak with one friend, started here. */}
      {accepted.length > 0 && (
        <Pressable
          onPress={() => navigation.navigate('PairStreaks')}
          style={({ pressed }) => [styles.pairRow, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Pair streaks: keep a streak going with one friend"
        >
          <FireIcon size={18} color="#f08a24" weight="fill" />
          <View style={{ flex: 1 }}>
            <Text style={styles.pairTitle}>Pair streaks</Text>
            <Text style={styles.footNote}>A goal you and a friend both hit each day</Text>
          </View>
          <CaretRightIcon size={14} color={withAlpha(colors.text, 0.5)} />
        </Pressable>
      )}

      {/* Who's moving today: a face each, a ring once they've moved, red
          while they're recording. All N › opens every friend. */}
      {accepted.length > 0 && (
        <Card style={{ gap: 10 }} elevated={false}>
          <View style={styles.listHeader}>
            <Text style={styles.sectionTitle}>
              Moving today{moving ? ` · ${moving.moved} of ${moving.friends || accepted.length}` : ''}
            </Text>
            <Pressable
              onPress={() => navigation.navigate('FriendsList')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`All ${accepted.length} friends`}
              style={styles.allLink}
            >
              <Text style={[styles.allText, { color: blue }]}>All {accepted.length}</Text>
              <CaretRightIcon size={13} color={blue} weight="bold" />
            </Pressable>
          </View>
          {faces.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.faces}>
              {faces.map((p) => {
                const friend = friendOf(p.id);
                const ring = p.recording ? RED : p.total > 0 ? colors.green : 'transparent';
                return (
                  <Pressable
                    key={p.id}
                    disabled={!friend}
                    onPress={() => friend && onOpenFriend(friend)}
                    style={({ pressed }) => [styles.face, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.name}${p.recording ? `, ${ING[p.recording] ?? 'moving'} now` : p.total > 0 ? `, ${p.total.toLocaleString('en-US')} today` : ''}`}
                  >
                    <View style={[styles.faceRing, { borderColor: ring }]}>
                      <Avatar initials={p.initials} tint={TINT_N} size={46} fontSize={15} frameId={p.frameId} backgroundId={p.backgroundId} iconId={p.iconId} />
                      {p.recording && <View style={[styles.liveDot, { borderColor: colors.surface }]} />}
                    </View>
                    <Text style={styles.faceName} numberOfLines={1}>
                      {p.name.split(/\s+/)[0]}
                    </Text>
                    <Text style={[styles.faceSub, p.recording && { color: RED, fontFamily: font.heading }]} numberOfLines={1}>
                      {p.recording ? (ING[p.recording] ?? 'moving') : fmtK(p.total)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={styles.footNote}>{moving ? 'Nobody has moved yet today.' : 'Your friends, a tap away.'}</Text>
          )}
        </Card>
      )}

      {/* The feed: walks, runs and rides recorded in Hound, reps, wins and
          records, newest first. */}
      {rows === null ? (
        <ActivityIndicator color={colors.accent} style={{ marginVertical: 16 }} />
      ) : rows.length === 0 ? (
        <Card style={{ gap: 4, alignItems: 'center', paddingVertical: 20 }} elevated={false}>
          <Text style={[styles.sectionTitle, { textAlign: 'center' }]}>When your friends walk, run or win, it shows here</Text>
          <Text style={[styles.footNote, { textAlign: 'center' }]}>
            {accepted.length === 0 ? 'Invite a friend above to get started.' : 'Cheer them on and say something nice.'}
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {rows.map((r) => {
            if (r.kind === 'recording') {
              return (
                <RecordingFeedCard
                  key={r.item}
                  r={r}
                  showComments={showComments}
                  onOpen={() => navigation.navigate('SocialRecording', { sessionId: r.sessionId })}
                  onCheer={() => toggleCheer(r)}
                  onComment={() => navigation.navigate('SocialRecording', { sessionId: r.sessionId, comment: true })}
                />
              );
            }
            if (r.kind === 'reps') {
              return (
                <RepsFeedCard
                  key={r.item}
                  r={r}
                  showComments={showComments}
                  onCheer={() => toggleCheer(r)}
                  onComment={() => setCommentsFor({ item: r.item, title: `${r.mine ? 'You' : r.user.name} counted ${r.reps} reps` })}
                />
              );
            }
            const friend = friendOf(r.user.id);
            return (
              <EventFeedLine
                key={r.item}
                e={r}
                labels={labels}
                interactive={!legacy}
                showComments={showComments}
                onOpenPerson={friend ? () => onOpenFriend(friend) : undefined}
                onCheer={() => toggleCheer(r)}
                onComment={() => setCommentsFor({ item: r.item, title: `${r.mine ? 'You' : r.user.name} ${eventPhrase(r, labels)}` })}
              />
            );
          })}
          {more && (
            <Pressable onPress={loadOlder} disabled={loadingMore} accessibilityRole="button" style={({ pressed }) => [styles.moreBtn, pressed && { opacity: 0.7 }]}>
              {loadingMore ? <ActivityIndicator color={blue} /> : <Text style={[styles.allText, { color: blue }]}>Show more</Text>}
            </Pressable>
          )}
        </View>
      )}

      {sentInvites.length > 0 && (
        <>
          <Text style={styles.pendingLabel}>Invites sent</Text>
          {sentInvites.map((f) => (
            <Card key={f.friendshipId} style={styles.pendingRow} elevated={false}>
              <View style={styles.pendingAvatar}>
                <HourglassIcon size={15} color={colors.neutral500} />
              </View>
              <Text style={styles.pendingEmail}>{f.name}</Text>
              <Text style={styles.pendingMeta}>Invite sent</Text>
              <Button label="Cancel" variant="ghost" small disabled={busyId === f.friendshipId} onPress={() => respond(f.friendshipId, 'remove')} />
            </Card>
          ))}
        </>
      )}

      <CommentsSheet
        item={commentsFor?.item ?? null}
        title={commentsFor?.title}
        commentsOn={social?.commentsOn !== false}
        onClose={() => setCommentsFor(null)}
        onCount={(item, n) => patch(item, { comments: n })}
      />
    </ScrollView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 12, paddingBottom: 48 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    chatsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1.5 },
    chatsText: { fontFamily: font.headingSemibold, fontSize: 14 },
    redCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
    redCountText: { color: '#fff', fontSize: 11.5, fontFamily: font.headingSemibold },
    inviteBar: { flexDirection: 'row', gap: 8 },
    barBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10, borderRadius: 14 },
    barPrimary: { flex: 1.5, backgroundColor: ACT_ORANGE },
    barPrimaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14 },
    barQuiet: { flex: 1, borderWidth: 1.5, borderColor: colors.divider, backgroundColor: colors.surface },
    barText: { color: colors.text, fontFamily: font.heading, fontSize: 13.5 },
    allLink: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 32 },
    allText: { fontFamily: font.headingSemibold, fontSize: 13.5 },
    faces: { gap: 12, paddingRight: 4 },
    face: { width: 62, alignItems: 'center', gap: 2 },
    faceRing: { width: 56, height: 56, borderRadius: 28, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
    liveDot: { position: 'absolute', top: 0, right: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: RED, borderWidth: 2 },
    faceName: { fontSize: 12.5, color: colors.text, maxWidth: 62 },
    faceSub: { fontSize: 11.5, color: withAlpha(colors.text, 0.55), fontVariant: ['tabular-nums'] },
    moreBtn: { alignSelf: 'center', minHeight: 40, paddingHorizontal: 18, justifyContent: 'center' },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider },
    loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    // An accent wash over this theme's own colors, not a fixed dark
    // background — same "spotlight card that actually follows the theme"
    // reasoning as Home's huntCard (see that file's own comment).
    inviteCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: withAlpha(colors.accent, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
      flexWrap: 'wrap',
    },
    sectionTitle: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    friendListRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
    inviteText: { flex: 1, minWidth: 150, fontSize: 13.5, color: colors.text },
    inviteLink: { fontFamily: font.body, fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    myCodeBlock: { alignItems: 'center', gap: 2 },
    myCodeLabel: { fontSize: 11, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55), fontFamily: font.heading },
    myCodeValue: { fontSize: 26, letterSpacing: 3, color: colors.text, fontFamily: font.headingSemibold },
    // Button pins itself to alignSelf: 'flex-start', so this wrapper is
    // what lines it up with the text input beside it, not the label.
    inlineAction: { marginBottom: 7 },
    qrWrap: { alignItems: 'center', paddingVertical: 4 },
    errorNote: { fontSize: 12.5, color: colors.amber },
    successNote: { fontSize: 12.5, color: colors.green },
    pairRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: withAlpha('#f08a24', 0.45), backgroundColor: withAlpha('#f08a24', 0.08) },
    pairTitle: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
    friendName: { fontSize: 14.5, color: colors.text },
    friendSub: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    platformBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 3,
      paddingHorizontal: 8,
      borderRadius: 6,
      backgroundColor: colors.neutral800,
    },
    platformText: { fontSize: 10.5, color: colors.neutral200 },
    syncRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    dot: { width: 6, height: 6, borderRadius: 3 },
    syncText: { fontSize: 11.5 },
    pendingLabel: { fontSize: 15, color: withAlpha(colors.text, 0.7), marginTop: 6 },
    pendingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: withAlpha(colors.surface, 0.6),
      flexWrap: 'wrap',
    },
    pendingAvatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.neutral600,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pendingEmail: { flex: 1, fontSize: 14, color: colors.text, minWidth: 120 },
    pendingMeta: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
  });
}
