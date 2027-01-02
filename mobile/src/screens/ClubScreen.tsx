import { BackRow } from '../components/HomeButton';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { BellIcon, BellSlashIcon, DotsThreeIcon, FlagCheckeredIcon, FlagIcon, LockSimpleIcon, MapPinIcon, PencilSimpleIcon, PlusIcon, UsersThreeIcon, UserPlusIcon } from 'phosphor-react-native';
import { useAuth } from '../auth/AuthContext';
import type { ClubFasting } from '../fasting/fastingApi';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Avatar } from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { localDayKey } from '../water/water';
import { confirmCommunityAge } from '../challenges/communityApi';
import {
  getClubPage,
  joinClub,
  joinClubChallenge,
  leaveClub,
  deleteClub,
  newClubCode,
  removeClubMember,
  removeClubPost,
  setClubMuted,
  setHoundClub,
  setClubRole,
  type ClubChallenge,
  type ClubMember,
  type ClubPage,
} from '../clubs/clubsApi';
import { CLUB_COLORS, ClubBadge, sportName } from '../clubs/clubLook';
import { ClubGamesCard } from '../clubs/ClubGamesCard';
import { ClubRaceGroupCard } from '../train/ClubRaceGroupCard';
import type { RaceDistance } from '../train/plan';
import type { ChallengeKind } from '../challenges/types';
import { AddGameSheet, ClubSheet, InviteSheet, MembersSheet } from '../clubs/ClubPageSheets';
import { getClubRaceGroup } from '../train/trainApi';
import { CLUB_USERNAME_WHY, useUsernameAsk } from '../profiles/UsernameAsk';
import { PackActivitiesCard } from '../packFun/PackActivitiesCard';
import { FastingClubCard } from '../fasting/FastingClubCard';
import { ClubFastSheet } from '../fasting/ClubFastSheet';
import { currentPackFuns, myPackFuns, type MyPackFun } from '../packFun/packFunApi';
import { fmtDist, toUnit } from '../units/distance';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { ChatsCircleIcon } from 'phosphor-react-native';
import { openClubChat } from '../together/socialApi';
import { tabColor } from '../tabs/tabColors';

// This week's Monday, on the phone.
function weekStart(): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDayKey(d);
}

// In the person's unit (0351).
const mi = (n: number) => fmtDist(n, { digits: toUnit(n) >= 100 ? 0 : 1 });

// A club's page (0185): what's on to join, how the club's doing this
// week, and who's in it. Someone not in a public club sees enough to
// decide, and a Join button.
export function ClubScreen({
  clubId,
  onBack,
  onOpenChallenge,
  onPostChallenge,
  onStartPackFun,
  onOpenFasting,
  onOpenPackFun,
  onEdit,
  onStartGame,
  onStartPlan,
  onStartRivalry,
  onOpenPlan,
}: {
  clubId: string;
  onBack: () => void;
  onOpenChallenge: (challengeId: string) => void;
  onPostChallenge: () => void;
  onStartPackFun?: () => void;
  // Fasting (0261): the club's fasting card opens Fasting.
  onOpenFasting?: () => void;
  onOpenPackFun?: (packId: string) => void;
  onEdit: () => void;
  // Clubs for games (0386): Start a game for the club, maybe one of its games.
  onStartGame?: (kind?: ChallengeKind) => void;
  // A race group (0404): start a plan with the club, or open mine.
  onStartPlan?: (clubName: string, distance: RaceDistance | null) => void;
  // Rivalries (0411): an organizer pits the club against another.
  onStartRivalry?: () => void;
  onOpenPlan?: () => void;
}) {
  const { colors, text, mode } = useTheme();
  // A small phone (or larger text on one): the row's three buttons drop
  // Chat's and Invite's icons so the words fit.
  const compact = useWindowDimensions().width < 360;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [openingChat, setOpeningChat] = useState(false);
  const openChat = async () => {
    setOpeningChat(true);
    try {
      const chatId = await openClubChat(clubId);
      navigation.navigate('Chat', { chatId });
    } catch (e) {
      Alert.alert('Couldn’t open the club’s chat', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setOpeningChat(false);
    }
  };
  const [club, setClub] = useState<ClubPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The sheets the page opens (Jan 2027 cleanup), and the long description.
  const [sheet, setSheet] = useState<'add' | 'invite' | 'members' | 'race' | 'meet' | 'rivalry' | null>(null);
  const [descOpen, setDescOpen] = useState(false);
  // Whether the club has a race group (0404): its tile shows only then.
  const [raceOn, setRaceOn] = useState<{ people: number } | null>(null);
  const askUsername = useUsernameAsk();
  const { user } = useAuth();
  // A Fasting club (0262): what its Fasting card loaded, for the pinned
  // Start a fast / Your fast.
  const [fasting, setFasting] = useState<ClubFasting | null>(null);
  // Fast with the club (0507, FC3).
  const [clubFast, setClubFast] = useState(false);

  // This club's Pack Activities, on now or coming up.
  const [packActivities, setPackActivities] = useState<MyPackFun[]>([]);
  const load = useCallback(() => {
    myPackFuns()
      .then((l) => setPackActivities(currentPackFuns(l).filter((p) => p.clubId === clubId)))
      .catch(() => {});
    getClubPage(clubId, weekStart())
      .then((c) => {
        setClub(c);
        setError(null);
        if (c.role) {
          getClubRaceGroup(clubId)
            .then((g) => setRaceOn(g && (g.race_group || g.people.length > 0) ? { people: g.people.length } : null))
            .catch(() => setRaceOn(null));
        } else setRaceOn(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the club.'));
  }, [clubId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const member = !!club?.role;
  const organizer = club?.role === 'owner' || club?.role === 'organizer';

  const asks = (msg: string, retry: () => void) => {
    if (/13 or older/.test(msg)) {
      Alert.alert('Are you 13 or older?', 'Clubs are open to people you don’t know, so they’re for ages 13 and up.', [
        { text: 'No', style: 'cancel' },
        { text: 'I’m 13 or older', onPress: () => confirmCommunityAge().then(retry).catch(() => {}) },
      ]);
    } else if (/username/.test(msg)) {
      askUsername(CLUB_USERNAME_WHY, retry);
    } else {
      Alert.alert('Couldn’t do that', msg);
    }
  };

  const join = async () => {
    setBusy('join');
    try {
      await joinClub(clubId);
      load();
    } catch (e) {
      asks(e instanceof Error ? e.message : 'Try again.', join);
    } finally {
      setBusy(null);
    }
  };

  const joinChallenge = async (c: ClubChallenge) => {
    if (c.joined) {
      onOpenChallenge(c.id);
      return;
    }
    setBusy(c.id);
    try {
      await joinClubChallenge(clubId, c.id);
      onOpenChallenge(c.id);
    } catch (e) {
      Alert.alert('Couldn’t join', e instanceof Error ? e.message : 'Try again.');
      load();
    } finally {
      setBusy(null);
    }
  };

  const toggleMute = () => {
    if (!club) return;
    const next = !club.muted;
    setClub({ ...club, muted: next });
    setClubMuted(clubId, next).catch(() => setClub({ ...club, muted: !next }));
  };

  const more = () => {
    if (!club) return;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    // Admins (0262): a Hound club is open to everyone, has no member cap
    // and is featured on the Clubs tab.
    if (user?.isAdmin && (club.isPublic || club.hound)) {
      buttons.push({
        text: club.hound ? 'Stop being a Hound club' : 'Make it a Hound club',
        onPress: () =>
          setHoundClub(clubId, !club.hound)
            .then(load)
            .catch((e) => Alert.alert('Couldn’t change it', e instanceof Error ? e.message : 'Try again.')),
      });
    }
    if (!member) {
      buttons.push({ text: 'Cancel', style: 'cancel' });
      Alert.alert(club.name, undefined, buttons);
      return;
    }
    if (organizer) {
      buttons.push({
        text: 'Get a new code',
        onPress: () =>
          newClubCode(clubId)
            .then(() => load())
            .catch((e) => Alert.alert('Couldn’t change the code', e instanceof Error ? e.message : 'Try again.')),
      });
    }
    buttons.push({
      text: 'Leave the club',
      style: 'destructive',
      onPress: () =>
        Alert.alert(
          `Leave ${club.name}?`,
          club.role === 'owner'
            ? 'The club passes to the longest-standing organizer (or member). If you’re the last one in, it closes. To close it for everyone, use Delete the club.'
            : 'You can join again later.',
          [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => leaveClub(clubId).then(onBack).catch(() => {}) },
          ],
        ),
    });
    // The owner can close the club for everyone (0268).
    if (club.role === 'owner') {
      const others = Math.max(0, club.members - 1);
      buttons.push({
        text: 'Delete the club',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            `Delete ${club.name}?`,
            `It closes for everyone${others ? ` (${others} other ${others === 1 ? 'member' : 'members'} will be told)` : ''}: it leaves Together → Clubs and search, and its code stops working. Challenges already posted to it carry on. This can’t be undone.`,
            [
              { text: 'Keep it', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () =>
                  deleteClub(clubId)
                    .then(onBack)
                    .catch((e) => Alert.alert('Couldn’t delete the club', e instanceof Error ? e.message : 'Try again.')),
              },
            ],
          ),
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(club.name, undefined, buttons);
  };

  const memberActions = (m: ClubMember) => {
    if (!club || m.me || m.role === 'owner' || !organizer) return;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (club.role === 'owner') {
      buttons.push(
        m.role === 'organizer'
          ? { text: 'Make a member', onPress: () => setClubRole(clubId, m.userId, 'member').then(load).catch(() => {}) }
          : { text: 'Make an organizer', onPress: () => setClubRole(clubId, m.userId, 'organizer').then(load).catch(() => {}) },
      );
    }
    if (club.role === 'owner' || m.role === 'member') {
      buttons.push({
        text: 'Remove from the club',
        style: 'destructive',
        onPress: () => removeClubMember(clubId, m.userId).then(load).catch((e) => Alert.alert('Couldn’t remove them', e instanceof Error ? e.message : '')),
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(m.name, m.role === 'organizer' ? 'Organizer' : 'Member', buttons);
  };

  const takeDown = (c: ClubChallenge) => {
    if (!c.postedByMe && !organizer) return;
    Alert.alert('Take it off the club?', `${c.name} stays as it is; it just won’t show here.`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Take it off', style: 'destructive', onPress: () => removeClubPost(clubId, c.id).then(load).catch(() => {}) },
    ]);
  };

  const tiles: { key: string; title: string; line: string; icon: React.ReactNode; color: string; onPress: () => void }[] = [];
  if (member && raceOn && onStartPlan && onOpenPlan) {
    tiles.push({
      key: 'race',
      title: 'Race group',
      line: raceOn.people > 0 ? `${raceOn.people} training` : 'Start a plan',
      icon: <FlagCheckeredIcon size={22} color={colors.green} weight="bold" />,
      color: colors.green,
      onPress: () => setSheet('race'),
    });
  }
  if (member && onStartPackFun && onOpenPackFun) {
    tiles.push({
      key: 'meet',
      title: 'Meet ups',
      line: packActivities.length > 0 ? `${packActivities.length} coming up` : 'Plan one',
      icon: <UsersThreeIcon size={22} color={tabColor('together', mode)} weight="fill" />,
      color: tabColor('together', mode),
      onPress: () => setSheet('meet'),
    });
  }
  if (organizer && onStartRivalry) {
    tiles.push({
      key: 'rivalry',
      title: 'Rivalry',
      line: 'Take on a club',
      icon: <FlagIcon size={22} color="#e5484d" weight="fill" />,
      color: '#e5484d',
      onPress: () => setSheet('rivalry'),
    });
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View style={styles.bar}>
        <BackRow label="Clubs" onBack={onBack} />
        <View style={{ flex: 1 }} />
        {member && (
          <Pressable onPress={toggleMute} hitSlop={8} style={styles.barIcon} accessibilityRole="button" accessibilityLabel={club?.muted ? 'Turn this club’s pushes on' : 'Mute this club’s pushes'}>
            {club?.muted ? <BellSlashIcon size={20} color={withAlpha(colors.text, 0.6)} /> : <BellIcon size={20} color={colors.text} />}
          </Pressable>
        )}
        {(member || (user?.isAdmin && club?.isPublic)) && (
          <Pressable onPress={more} hitSlop={8} style={styles.barIcon} accessibilityRole="button" accessibilityLabel="More">
            <DotsThreeIcon size={22} color={colors.text} weight="bold" />
          </Pressable>
        )}
      </View>
      {error ? (
        <View style={styles.container}>
          <Card elevated={false}>
            <Text style={styles.note}>{error}</Text>
          </Card>
        </View>
      ) : !club ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.hero}>
            <ClubBadge sport={club.sport} color={club.color} size={58} games={club.games} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[text.h2, { fontSize: 23 }]}>{club.name}</Text>
              <View style={styles.metaRow}>
                {club.city ? <MapPinIcon size={12} color={withAlpha(colors.text, 0.55)} /> : null}
                <Text style={styles.meta}>
                  {[sportName(club.sport), club.city, `${club.members} ${club.members === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ')}
                  {/* A Hound club (0262): open to everyone. */}
                  {club.hound ? <Text style={{ color: colors.accentActive }}> · 🐾 open to all</Text> : null}
                </Text>
              </View>
              {!club.isPublic && (
                <View style={styles.metaRow}>
                  <LockSimpleIcon size={12} color={withAlpha(colors.text, 0.55)} />
                  <Text style={styles.meta}>Private: joined with its code</Text>
                </View>
              )}
            </View>
            {/* Across from the name, so it's plainly the club's (Steve, Jan
                2027: in the games box it read as editing a game). */}
            {organizer && (
              <Pressable onPress={onEdit} hitSlop={8} style={({ pressed }) => [styles.edit, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Edit the club">
                <PencilSimpleIcon size={14} color={colors.text} weight="bold" />
                <Text style={styles.editText}>Edit</Text>
              </Pressable>
            )}
          </View>
          {club.description ? (
            <Pressable onPress={() => setDescOpen((o) => !o)} disabled={club.description.length < 90} accessibilityRole="button">
              <Text style={styles.desc} numberOfLines={descOpen ? undefined : 2}>
                {club.description}
              </Text>
              {club.description.length >= 90 && !descOpen && <Text style={styles.more}>more</Text>}
            </Pressable>
          ) : null}

          {/* A Fasting club leads with Fasting, joined or not (0262). */}
          {club.sport === 'fasting' && onOpenFasting && (
            <FastingClubCard
              clubId={clubId}
              fastingClub
              showButton={false}
              refreshKey={club.role}
              onOpenFasting={onOpenFasting}
              onLoaded={setFasting}
            />
          )}

          {!member ? (
            <Card style={{ gap: 10 }} elevated={false}>
              <Text style={styles.note}>
                {club.openNames.length > 0
                  ? `On now: ${club.openNames.slice(0, 3).join(', ')}${club.openNames.length > 3 ? ` and ${club.openNames.length - 3} more` : ''}. Join to see them and take part.`
                  : 'Join to see the club’s challenges and take part.'}
              </Text>
              {club.problem && club.problem !== 'age' && club.problem !== 'username' ? (
                <Text style={styles.warn}>{club.problem}</Text>
              ) : (
                <Button label={busy === 'join' ? 'Joining…' : 'Join the club'} variant="primary" block disabled={busy === 'join'} onPress={join} />
              )}
            </Card>
          ) : (
            // One row (Jan 2027 cleanup): + Add a game (it was Post a
            // challenge and Start a game for the club), the club's chat
            // (0433) and Invite, which opens a sheet.
            <View style={styles.actions}>
              <Pressable onPress={() => setSheet('add')} style={({ pressed }) => [styles.act, styles.actHot, compact && { flex: 1.6, gap: 4 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel="Add a game">
                {!compact && <PlusIcon size={15} color="#fff" weight="bold" />}
                <Text style={[styles.actText, { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {compact ? 'Add game' : 'Add a game'}
                </Text>
              </Pressable>
              <Pressable onPress={openChat} disabled={openingChat} style={({ pressed }) => [styles.act, pressed && { opacity: 0.85 }, openingChat && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Club chat">
                {!compact && <ChatsCircleIcon size={16} color={tabColor('together', mode)} weight="fill" />}
                <Text style={styles.actText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  Chat
                </Text>
              </Pressable>
              <Pressable onPress={() => setSheet('invite')} style={({ pressed }) => [styles.act, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel="Invite">
                {!compact && <UserPlusIcon size={15} color={colors.text} weight="bold" />}
                <Text style={styles.actText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  Invite
                </Text>
              </Pressable>
            </View>
          )}

          {/* Every game once: running, new ones to join, the club's games (0386). */}
          <ClubGamesCard
            clubId={clubId}
            member={member}
            posted={member ? club.challenges : []}
            onStart={(k) => (onStartGame ? onStartGame(k) : onPostChallenge())}
            onOpenChallenge={onOpenChallenge}
            onTakeDown={takeDown}
          />

          {/* The week and the people together. A Fasting club's board is its
              Fasting card, so it keeps only the people. */}
          {(club.sport !== 'fasting' || member) && (
            <Card style={{ gap: 8 }} elevated={false}>
              {club.sport !== 'fasting' && (
                <>
                  <View style={styles.head}>
                    <Text style={styles.kicker}>THIS WEEK TOGETHER</Text>
                    <Text style={styles.side}>Last week {mi(club.week.lastMi)}</Text>
                  </View>
                  <Text style={styles.big}>{mi(club.week.mi)}</Text>
                  <Text style={styles.meta}>
                    by {club.week.people} {club.week.people === 1 ? 'member' : 'members'}
                    {club.week.lastMi > 0 ? ` · ${club.week.mi >= club.week.lastMi ? 'up' : 'down'} ${Math.round((Math.abs(club.week.mi - club.week.lastMi) / club.week.lastMi) * 100)}% on last week` : ''}
                  </Text>
                  <View style={styles.meter}>
                    <View
                      style={[
                        styles.meterFill,
                        { width: `${Math.min(100, club.week.lastMi > 0 ? (club.week.mi / club.week.lastMi) * 100 : club.week.mi > 0 ? 100 : 0)}%`, backgroundColor: CLUB_COLORS[club.color] },
                      ]}
                    />
                  </View>
                </>
              )}
              {member && club.sport !== 'fasting' && club.top.length > 0 && (
                <Text style={styles.meta}>Most this week: {club.top.map((t) => `${t.me ? 'You' : t.name} ${toUnit(t.mi).toFixed(1)}`).join(' · ')}</Text>
              )}
              {member && (
                <Pressable onPress={() => setSheet('members')} style={styles.people} accessibilityRole="button" accessibilityLabel={`${club.members} members`}>
                  <View style={{ flexDirection: 'row' }}>
                    {club.memberList.slice(0, 4).map((m, i) => (
                      <View key={m.userId} style={[styles.face, i > 0 && { marginLeft: -5 }]}>
                        <Avatar initials={m.initials} tint={m.me ? TINT_A : TINT_N} size={28} fontSize={10} frameId={m.frameId} backgroundId={m.backgroundId} iconId={m.iconId} />
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.link}>
                    {club.members} {club.members === 1 ? 'member' : 'members'} ›
                  </Text>
                </Pressable>
              )}
            </Card>
          )}

          {/* The extras as tiles, only the ones that apply: a race group once
              it's on (0404), Meet ups (Pack Activities), a rivalry for
              organizers (0411). */}
          {tiles.length > 0 && (
            <View style={styles.tiles}>
              {tiles.map((t) => (
                <Pressable key={t.key} onPress={t.onPress} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${t.title}: ${t.line}`}>
                  <View style={[styles.tileIcon, { backgroundColor: withAlpha(t.color, 0.18) }]}>{t.icon}</View>
                  <Text style={styles.tileTitle} numberOfLines={2}>
                    {t.title}
                  </Text>
                  <Text style={styles.tileLine} numberOfLines={2}>
                    {t.line}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      )}
      {/* A Fasting club's members: Start a fast, always in view. */}
      {club?.sport === 'fasting' && member && onOpenFasting && fasting && !fasting.under && (
        <SafeAreaView edges={['bottom']} style={[styles.pinned, fasting.canFast && { flexDirection: 'row', gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Button
              label={fasting.now.some((n) => n.me) ? 'Your fast' : 'Start a fast'}
              variant={fasting.canFast ? 'secondary' : 'primary'}
              block
              onPress={onOpenFasting}
            />
          </View>
          {/* Fast with the club (0507, FC2): the whole club in one tap. */}
          {fasting.canFast && (
            <View style={{ flex: 1 }}>
              <Button label="Fast with the club" variant="primary" block onPress={() => setClubFast(true)} />
            </View>
          )}
        </SafeAreaView>
      )}
      {club && sheet === 'add' && <AddGameSheet onStartGame={onStartGame ? () => onStartGame() : undefined} onPostChallenge={onPostChallenge} onClose={() => setSheet(null)} />}
      {club && sheet === 'invite' && <InviteSheet clubId={club.id} clubName={club.name} code={club.code} onClose={() => setSheet(null)} />}
      {club && sheet === 'members' && (
        <MembersSheet count={club.members} members={club.memberList} organizer={organizer} onTap={memberActions} onClose={() => setSheet(null)} />
      )}
      {club && sheet === 'race' && onStartPlan && onOpenPlan && (
        <ClubSheet title="Race group" onClose={() => setSheet(null)}>
          <ClubRaceGroupCard
            clubId={clubId}
            clubName={club.name}
            member={member}
            organizer={organizer}
            onStartPlan={(d) => {
              setSheet(null);
              onStartPlan(club.name, d);
            }}
            onOpenPlan={() => {
              setSheet(null);
              onOpenPlan();
            }}
          />
        </ClubSheet>
      )}
      {club && sheet === 'meet' && onStartPackFun && onOpenPackFun && (
        <ClubSheet title="Meet ups" onClose={() => setSheet(null)}>
          <PackActivitiesCard
            list={packActivities}
            onOpen={(id) => {
              setSheet(null);
              onOpenPackFun(id);
            }}
            onStart={() => {
              setSheet(null);
              onStartPackFun();
            }}
            startLabel="Start one with the club"
            showClub={false}
            emptyNote="Heading out together? Start a Pack Activity for the club: everyone gets a push to join."
          />
        </ClubSheet>
      )}
      {club && sheet === 'rivalry' && onStartRivalry && (
        <ClubSheet title="Rivalry" onClose={() => setSheet(null)}>
          <Text style={styles.desc}>Take on another club, school or company. Each side scores its average Move points a member.</Text>
          <Button
            label="Start one"
            variant="primary"
            block
            onPress={() => {
              setSheet(null);
              onStartRivalry();
            }}
          />
        </ClubSheet>
      )}
      {clubFast && (
        <ClubFastSheet clubId={clubId} onClose={() => setClubFast(false)} onOpenPack={(packId) => navigation.navigate('FastingPack', { packId })} />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    pinned: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.12),
      backgroundColor: colors.bg,
    },
    bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 4, gap: 6 },
    barIcon: { padding: 6 },
    container: { padding: 16, gap: 14, paddingBottom: 48 },
    hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    edit: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.divider },
    editText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    meta: { fontSize: 12.5, color: withAlpha(colors.text, 0.62) },
    desc: { fontSize: 14, lineHeight: 20, color: withAlpha(colors.text, 0.8) },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    warn: { fontSize: 13, color: colors.amber },
    actions: { flexDirection: 'row', gap: 8 },
    act: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 42,
      paddingHorizontal: 6,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.divider,
      backgroundColor: colors.surface,
    },
    actHot: { flex: 1.3, backgroundColor: '#f08a24', borderColor: '#f08a24' },
    actText: { fontFamily: font.heading, fontSize: 14, color: colors.text, flexShrink: 1 },
    more: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive, marginTop: 2 },
    link: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    people: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
    tiles: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 16, backgroundColor: colors.surface },
    tileIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    tileTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, textAlign: 'center' },
    tileLine: { fontSize: 12, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    invite: { flexDirection: 'row', gap: 14, alignItems: 'center' },
    qr: { padding: 8, borderRadius: 12, backgroundColor: '#ffffff' },
    code: { fontFamily: font.heading, fontSize: 22, letterSpacing: 2, color: colors.text },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55) },
    side: { fontFamily: font.headingSemibold, fontSize: 12, color: withAlpha(colors.text, 0.6) },
    big: { fontFamily: font.heading, fontSize: 28, color: colors.text },
    meter: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    meterFill: { height: 8, borderRadius: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    rowName: { fontFamily: font.heading, fontSize: 15.5, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.58), flexShrink: 1 },
    face: { borderRadius: 12, borderWidth: 1.5, borderColor: colors.surface },
    join: { backgroundColor: colors.accent, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, minWidth: 56, alignItems: 'center' },
    joinText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
    joined: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.green },
    members: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    member: { width: 64, alignItems: 'center', gap: 3 },
    memberName: { fontSize: 11.5, color: colors.text, maxWidth: 64 },
    role: { fontSize: 10, fontFamily: font.headingSemibold, color: colors.accentActive },
  });
}
