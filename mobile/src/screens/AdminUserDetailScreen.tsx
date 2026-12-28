import { BackRow } from '../components/HomeButton';
import { useWideWeb } from '../web/wideFrame';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, LockKeyOpenIcon, ProhibitIcon, TrashIcon } from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { SegmentedControl } from '../components/SegmentedControl';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { UserDogPhotoAdmin } from '../components/UserDogPhotoAdmin';
import { GiveBonesCard } from '../components/GiveBonesCard';
import { UserFastsAdmin } from '../components/UserFastsAdmin';
import { blockDogUploads } from '../dogPhotos/dogPhotos';
import { banUser, deleteUser, getMemberItems, getUserOverview, giveItems, isBanned, takeItems, unbanUser, type AdminUserOverview, getUserStepsRecent, type UserStepsRecent } from '../admin/adminApi';
import { PORCH_ITEMS, PORCH_UNLOCK } from '../kennel/yardItems';
import { buildLabel, getUserApp, SOURCE_NAME, updateLabel, type ReportedApp } from '../admin/appVersions';
import { getJoinedApp, type JoinedApp } from '../admin/signupAlerts';
import { getUserPushReach, REACH_LABEL, REACH_NOTE, type PushReach } from '../admin/pushReach';
import { HistoryCard } from '../move/HistoryCard';
import { TestAccountSwitch } from '../components/TestAccountsAdminCard';
import { DefaultFriendSwitch } from '../components/FirstFriendAdminCard';
import { PersonTimeInAppCard } from '../components/TimeInAppAdminCard';
import { getPersonTimeInApp, type PersonTime } from '../usage/timeInAppApi';
import { getUserMoveHistory, type MoveHistory } from '../move/moveApi';

type BanDurationChoice = '1' | '7' | '30' | 'forever';

const BAN_DURATION_OPTIONS: { value: BanDurationChoice; label: string }[] = [
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: 'forever', label: 'Forever' },
];

// "Ban this account for 1 day?" reads right; "Ban this account for
// forever?" doesn't — forever skips the "for".
function banDurationPhrase(choice: BanDurationChoice): string {
  if (choice === 'forever') return 'forever';
  const label = BAN_DURATION_OPTIONS.find((o) => o.value === choice)?.label.toLowerCase() ?? '';
  return `for ${label}`;
}

// Same "how long ago" shape as SettingsScreen's own timeAgo(), extended
// with days/weeks — that one only ever formats a just-synced device (at
// most a few hours old), while last_active_at / last_health_sync_at here
// can easily be weeks stale for an inactive account.
function timeAgo(iso: string | null): string {
  if (!iso) return 'Never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d ago`;
  return `${Math.round(days / 7)}w ago`;
}

export function AdminUserDetailScreen({
  userId,
  name,
  initials,
  frameId,
  backgroundId,
  iconId,
  email,
  lastActiveAt,
  createdAt,
  onBack,
}: {
  userId: string;
  name: string;
  initials: string;
  frameId: string | null;
  backgroundId: string | null;
  iconId: string | null;
  email: string;
  // Carried over from the search result that opened this screen (same
  // as FriendDetailScreen taking friendName/friendInitials as params)
  // rather than re-fetched — admin_user_overview only covers the two
  // stats profiles.select can't already answer on its own.
  lastActiveAt: string | null;
  createdAt: string;
  onBack: () => void;
}) {
  const { user: currentUser } = useAuth();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The web frame widens for Admin's screens on a computer (wideFrame.ts).
  const { wide } = useWideWeb();
  const isSelf = currentUser?.id === userId;

  const [overview, setOverview] = useState<AdminUserOverview | null>(null);
  // Their last 7 saved days of steps (0205): shows a phone that syncs 0s.
  const [stepsRecent, setStepsRecent] = useState<UserStepsRecent | null>(null);
  useEffect(() => {
    getUserStepsRecent(userId).then(setStepsRecent).catch(() => setStepsRecent(null));
  }, [userId]);
  // Their Move points over the last 30 days (0301), on their own today.
  const [moveHist, setMoveHist] = useState<MoveHistory | null>(null);
  useEffect(() => {
    getUserMoveHistory(userId).then(setMoveHist).catch(() => setMoveHist(null));
  }, [userId]);
  // Time in Hound (0310), their last 30 days.
  const [timeIn, setTimeIn] = useState<PersonTime | null>(null);
  useEffect(() => {
    getPersonTimeInApp(userId).then(setTimeIn).catch(() => setTimeIn(null));
  }, [userId]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [banning, setBanning] = useState(false);
  const [showBanPicker, setShowBanPicker] = useState(false);
  const [banDuration, setBanDuration] = useState<BanDurationChoice>('forever');
  const banned = overview ? isBanned(overview.bannedUntil) : false;
  const [isTest, setIsTest] = useState(false);
  // Which build/update they last opened the app on (0076). Null until
  // their app reports one.
  const [app, setApp] = useState<ReportedApp | null>(null);
  useEffect(() => {
    getUserApp(userId).then(setApp);
  }, [userId]);
  // Which app they joined in (0521).
  const [joined, setJoined] = useState<{ app: JoinedApp; both: boolean } | null>(null);
  useEffect(() => {
    getJoinedApp(userId).then(setJoined);
  }, [userId]);
  // Whether a push can reach them (0081).
  const [push, setPush] = useState<PushReach | null>(null);
  useEffect(() => {
    getUserPushReach(userId).then(setPush);
  }, [userId]);
  // Testing (0160): what they own, and what an admin gave them.
  const [items, setItems] = useState<{ itemId: string; given: boolean }[] | null>(null);
  const [granting, setGranting] = useState(false);
  const loadItems = () =>
    getMemberItems(userId)
      .then(setItems)
      .catch(() => setItems(null));
  useEffect(() => {
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const grant = async (give: boolean, ids: string[], done: string) => {
    setGranting(true);
    try {
      const n = give ? await giveItems(userId, ids) : await takeItems(userId, ids);
      await loadItems();
      Alert.alert(done, n === 0 ? 'Nothing changed.' : `${n} ${n === 1 ? 'item' : 'items'}.`);
    } catch (e) {
      Alert.alert('Couldn’t do that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setGranting(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    getUserOverview(userId)
      .then((o) => {
        if (!cancelled) setOverview(o);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Could not load this user’s activity.');
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const confirmUnban = () => {
    Alert.alert('Unban this account?', `${name} will be able to sign in again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unban',
        onPress: async () => {
          setBanning(true);
          try {
            await unbanUser(userId);
            setOverview((o) => (o ? { ...o, bannedUntil: null } : o));
          } catch (e) {
            Alert.alert('Could not unban', e instanceof Error ? e.message : 'Try again.');
          } finally {
            setBanning(false);
          }
        },
      },
    ]);
  };

  const confirmBan = () => {
    const durationDays = banDuration === 'forever' ? undefined : Number(banDuration);
    const untilClause = banDuration === 'forever' ? 'until unbanned' : banDurationPhrase(banDuration);
    Alert.alert(
      `Ban this account ${banDurationPhrase(banDuration)}?`,
      `${name} will be signed out immediately and won't be able to sign back in ${untilClause}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Ban',
          style: 'destructive',
          onPress: async () => {
            setBanning(true);
            try {
              await banUser(userId, durationDays);
              // A banned account's dog photo comes down too (0191).
              blockDogUploads(userId, -1).catch(() => {});
              setOverview((o) => (o ? { ...o, bannedUntil: 'infinity' } : o));
              setShowBanPicker(false);
            } catch (e) {
              Alert.alert('Could not ban', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setBanning(false);
            }
          },
        },
      ],
    );
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete this account?',
      `${name}'s Hound account, and everything tied to it — challenges they've joined, friendships, kudos — will be permanently deleted. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteUser(userId);
              onBack();
            } catch (e) {
              Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.container, wide && { width: '100%', maxWidth: 980, alignSelf: 'center', paddingHorizontal: 24 }]}>
        <BackRow label="Admin" onBack={onBack} />

        <View style={styles.headerRow}>
          <Avatar initials={initials} tint={TINT_A} size={56} fontSize={18} frameId={frameId} backgroundId={backgroundId} iconId={iconId} />
          <View style={{ flex: 1 }}>
            <Text style={text.h2}>{name}</Text>
            <Text style={styles.footNote}>{email}</Text>
            <Text style={styles.footNote}>
              Joined {new Date(createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
            </Text>
            {banned && <Text style={styles.bannedBadge}>Banned</Text>}
            {isTest && <Text style={styles.bannedBadge}>Test account</Text>}
            {joined?.app && (
              <Text style={styles.appTag}>
                {joined.app === 'legends' ? 'Joined in Hound Legends' : 'Joined in Hound'}
                {joined.both ? ' · uses both' : ''}
              </Text>
            )}
          </View>
        </View>

        {loadError && <Text style={styles.errorNote}>{loadError}</Text>}

        <Card style={{ gap: 14, padding: 18 }} elevated={false}>
          <Text style={text.h4}>Activity</Text>
          {overview ? (
            <>
              <View style={styles.statRow}>
                <Stat label="Last login" value={timeAgo(lastActiveAt)} styles={styles} />
                <Stat label="Active challenges" value={String(overview.activeChallengesCount)} styles={styles} />
                <Stat label="Last health sync" value={timeAgo(overview.lastHealthSyncAt)} styles={styles} />
              </View>
              <Text style={styles.footNote}>
                Last health sync is the last time their phone sent Health data: today&rsquo;s steps, a workout, or a
                challenge&rsquo;s day. A sync with 0 steps still counts.
              </Text>
              {stepsRecent && stepsRecent.days.length > 0 && (
                <View style={{ gap: 2 }}>
                  <Text style={styles.appLabel}>STEPS SAVED, LAST 7 DAYS</Text>
                  <Text style={styles.footNote}>
                    {stepsRecent.days.map((d) => d.steps.toLocaleString()).join(' · ')}
                  </Text>
                  {stepsRecent.zeroStreak >= 3 && (
                    <Text style={[styles.footNote, { color: colors.amber }]}>
                      0 steps on their last {stepsRecent.zeroStreak} saved days
                      {stepsRecent.lastNonzeroDay ? ` (steps last on ${stepsRecent.lastNonzeroDay})` : ''}. Hound probably
                      can’t read their steps: on iPhone, Health → their picture → Apps → Hound → turn on Steps.
                    </Text>
                  )}
                </View>
              )}
            </>
          ) : !loadError ? (
            <ActivityIndicator color={colors.accent} />
          ) : null}
          <View style={{ gap: 2 }}>
            <Text style={styles.appLabel}>APP</Text>
            {app?.appVersion ? (
              <>
                <Text style={styles.appValue}>
                  {buildLabel(app)}
                  {app.installSource ? `, ${SOURCE_NAME[app.installSource]}` : ''}
                </Text>
                <Text style={styles.footNote}>
                  {updateLabel(app)}
                  {app.reportedAt ? ` · seen ${timeAgo(app.reportedAt).toLowerCase()}` : ''}
                </Text>
              </>
            ) : (
              <Text style={styles.footNote}>Not reported yet — their app predates version reporting.</Text>
            )}
          </View>
          {push && (
            <View style={{ gap: 2 }}>
              <Text style={styles.appLabel}>PUSH</Text>
              <Text style={styles.appValue}>{REACH_LABEL[push]}</Text>
              <Text style={styles.footNote}>{REACH_NOTE[push]}</Text>
            </View>
          )}
        </Card>

        {/* The last 30 days (0301/0302): the steps their phone saved, their
            Move points, and the two added. */}
        {moveHist && <HistoryCard days={moveHist.days} showMove whose="them" />}
        {timeIn && <PersonTimeInAppCard data={timeIn} />}

        {/* Give Bones (0218): spendable, never earned. */}
        <GiveBonesCard userId={userId} name={name} />

        {/* Fasts (0286): see and fix their fasts' times. */}
        <UserFastsAdmin userId={userId} name={name} />

        {/* Testing (0160): give a tester the Porch before they've earned it. */}
        {items && (
          <Card style={{ gap: 10, padding: 18 }} elevated={false}>
            <Text style={text.h4}>Testing</Text>
            {(() => {
              const has = (id: string) => items.some((i) => i.itemId === id);
              const given = (id: string) => items.some((i) => i.itemId === id && i.given);
              const porchItemsHad = PORCH_ITEMS.filter((p) => has(p.id)).length;
              return (
                <>
                  <Text style={styles.footNote}>
                    {has(PORCH_UNLOCK.id)
                      ? `Has the Porch${given(PORCH_UNLOCK.id) ? ' (given by an admin)' : ''} · ${porchItemsHad} of ${PORCH_ITEMS.length} porch items.`
                      : 'No Porch yet. It normally opens at Hunter (level 10) for 1,500 Bones.'}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {!has(PORCH_UNLOCK.id) && (
                      <Button label="Give the Porch" variant="primary" small disabled={granting} onPress={() => grant(true, [PORCH_UNLOCK.id], 'Porch given')} />
                    )}
                    {porchItemsHad < PORCH_ITEMS.length && (
                      <Button
                        label={has(PORCH_UNLOCK.id) ? 'Give the porch items' : 'Give the Porch and its items'}
                        variant="secondary"
                        small
                        disabled={granting}
                        onPress={() => grant(true, [PORCH_UNLOCK.id, ...PORCH_ITEMS.map((p) => p.id)], 'Given')}
                      />
                    )}
                    {items.some((i) => i.given) && (
                      <Button
                        label="Take back what was given"
                        variant="ghost"
                        small
                        disabled={granting}
                        onPress={() =>
                          Alert.alert('Take it back?', `Only what an admin gave ${name}. Anything they bought or were gifted stays.`, [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Take back', style: 'destructive', onPress: () => grant(false, items.filter((i) => i.given).map((i) => i.itemId), 'Taken back') },
                          ])
                        }
                      />
                    )}
                  </View>
                  <Text style={styles.footNote}>They see it next time they open the Kennel.</Text>
                </>
              );
            })()}
          </Card>
        )}

        {/* Dog photos (0191): their photo, and a block on uploading. */}
        {!isSelf && <UserDogPhotoAdmin userId={userId} name={name} />}

        {/* Google Play's pre-launch robots (0319). */}
        {!isSelf && <TestAccountSwitch userId={userId} name={name} onChanged={setIsTest} />}
        <DefaultFriendSwitch userId={userId} name={name} />

        {isSelf ? (
          <Text style={[styles.footNote, { textAlign: 'center' }]}>You can't ban or delete your own account from here.</Text>
        ) : (
          <>
            {banned ? (
              <Pressable onPress={confirmUnban} disabled={banning} style={styles.deleteRow}>
                <LockKeyOpenIcon size={14} color={colors.accent} />
                <Text style={[styles.deleteLabel, { color: colors.accent }]}>{banning ? 'Unbanning…' : 'Unban account'}</Text>
              </Pressable>
            ) : (
              <View style={{ gap: 10 }}>
                <Pressable onPress={() => setShowBanPicker((v) => !v)} style={styles.deleteRow}>
                  <ProhibitIcon size={14} color={colors.amber} />
                  <Text style={styles.deleteLabel}>Ban account</Text>
                </Pressable>
                {showBanPicker && (
                  <View style={{ gap: 10 }}>
                    <SegmentedControl options={BAN_DURATION_OPTIONS} value={banDuration} onChange={setBanDuration} />
                    <Button label={banning ? 'Banning…' : 'Confirm ban'} onPress={confirmBan} disabled={banning} block />
                  </View>
                )}
              </View>
            )}
            <Pressable onPress={confirmDelete} disabled={deleting} style={styles.deleteRow}>
              <TrashIcon size={14} color={colors.amber} />
              <Text style={styles.deleteLabel}>{deleting ? 'Deleting…' : 'Delete account'}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, styles }: { label: string; value: string; styles: AdminUserDetailStyles }) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    appLabel: { fontSize: 10.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55) },
    appValue: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    container: { padding: 16, gap: 16, paddingBottom: 48 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    statRow: { flexDirection: 'row', gap: 16 },
    statTile: { flex: 1, gap: 4 },
    statLabel: { fontSize: 11, letterSpacing: 0.6, color: withAlpha(colors.text, 0.6) },
    statValue: { fontFamily: font.heading, fontSize: 22, color: colors.text },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    bannedBadge: { fontSize: 11, fontFamily: font.heading, color: colors.amber, marginTop: 2 },
    appTag: { fontSize: 11, fontFamily: font.heading, color: colors.accent, marginTop: 2 },
    errorNote: { fontSize: 12.5, color: colors.amber },
    deleteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      marginTop: 4,
    },
    deleteLabel: { fontSize: 13, color: colors.amber, fontFamily: font.heading },
  });
}

type AdminUserDetailStyles = ReturnType<typeof makeStyles>;
