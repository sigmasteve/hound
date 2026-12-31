import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CaretRightIcon, KeyIcon, MagnifyingGlassIcon, MegaphoneIcon, PersonSimpleHikeIcon } from 'phosphor-react-native';
import { seeCommunity, seeGlobals } from './communityNew';
import { useGamesBadge } from './gamesBadge';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { sectionCard, sectionColor, type SectionKind } from '../home/sections';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { canJoin, joinGlobalChallenge, picksGoalFirst, listGlobalChallenges, type GlobalChallenge } from '../challenges/globalChallenges';
import { joinByCode } from '../challenges/communityApi';
import {
  acceptClubInvite,
  getClubSuggestions,
  getMyClubInvites,
  joinClub,
  listCommunityChallenges,
  type ClubInvite,
  type ClubSuggestion,
  type CommunityListing,
} from '../clubs/clubsApi';
import { ClubBadge, sportName } from '../clubs/clubLook';
import { currentPackFuns, joinPackFun, myPackFuns, type MyPackFun } from '../packFun/packFunApi';
import { ActRow, GameIconBox, InvitedCard, useJoinable } from './JoinRows';
import { noteJoin, type JoinPlace } from './joinable';

// Games → Join is everything you could join (0429; Steve, Dec 2026: "Maybe
// Join can be leveraged for games, clubs, challenges, etc. - this way it can
// get more usage"; Join1-Join2 on the design canvas): a search, a chip a kind
// with its count, and All with a few of each, invited first. Games is the
// Global list with its own filters (`gamesView`, Discover's join-only list);
// the rest are drawn here. Together keeps its Clubs, Community and Pack sides;
// this gathers what you could join in one place.

export type JoinKind = 'all' | 'games' | 'clubs' | 'community' | 'pack';

const KIND_LABEL: Record<JoinKind, string> = {
  all: 'All',
  games: 'Games',
  community: 'Community',
  clubs: 'Clubs',
  pack: 'Meet ups',
};

const kindName = (k: string) => CHALLENGE_TYPES.find((t) => t.id === k)?.name ?? k;
const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
const has = (q: string, ...words: (string | null | undefined)[]) => !q || words.some((w) => (w ?? '').toLowerCase().includes(q));

export function JoinTab({
  gamesView,
  onOpenChallenge,
  onOpenClub,
  onOpenPack,
  onTeamCode,
  onGoStart,
  initialKind,
  onMakeCommunity,
  codeCard,
}: {
  // The Games chip: the full Global list (Discover's, join-only) with this
  // tab's search and chips over it, the search feeding its list (Dec 2026:
  // every chip has the same top, so changing chips moves nothing).
  gamesView: (top: React.ReactNode, query: string, onQuery: (q: string) => void) => React.ReactNode;
  // A community challenge's code (type, paste or scan), with the team code
  // under Codes.
  codeCard?: React.ReactNode;
  onOpenChallenge: (id: string) => void;
  onOpenClub: (id: string) => void;
  onOpenPack: (id: string) => void;
  onTeamCode: () => void;
  onGoStart: () => void;
  // Open on this chip (an old Together → Community link, 0434).
  initialKind?: JoinKind;
  // Make your own community challenge (Create, open to anyone with the code).
  onMakeCommunity?: () => void;
}) {
  const { colors, mode } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [kind, setKind] = useState<JoinKind>(initialKind ?? 'all');
  useEffect(() => {
    if (initialKind) setKind(initialKind);
  }, [initialKind]);
  // Community challenges live here (0434): new ones are flagged on Games and
  // this chip until it's opened.
  // New Globals (0481) the same way, on the Games chip. Both as the Games
  // tab counts them (games/gamesBadge.ts: none on a new account's quiet day).
  const { communityNew, globalNew } = useGamesBadge();
  useEffect(() => {
    if (kind === 'community') seeCommunity();
    if (kind === 'games') seeGlobals();
  }, [kind]);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const { j } = useJoinable();
  const [globals, setGlobals] = useState<GlobalChallenge[]>([]);
  const [clubs, setClubs] = useState<ClubSuggestion[]>([]);
  const [clubInvites, setClubInvites] = useState<ClubInvite[]>([]);
  const [community, setCommunity] = useState<CommunityListing[]>([]);
  const [packs, setPacks] = useState<MyPackFun[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    // Each on its own: one that fails (or a server before it) leaves the rest.
    listGlobalChallenges()
      .then((all) => setGlobals(all.filter((c) => canJoin(c))))
      .catch(() => setGlobals([]));
    getClubSuggestions()
      .then(setClubs)
      .catch(() => setClubs([]));
    getMyClubInvites()
      .then(setClubInvites)
      .catch(() => setClubInvites([]));
    listCommunityChallenges()
      .then((d) => {
        const seen = new Set<string>();
        setCommunity([...d.featured, ...d.popular].filter((c) => !c.joined && !seen.has(c.id) && (seen.add(c.id), true)));
      })
      .catch(() => setCommunity([]));
    myPackFuns()
      .then((l) => setPacks(currentPackFuns(l).filter((p) => !p.joined)))
      .catch(() => setPacks([]));
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
      noteSeenOnce('join_all');
    }, [load]),
  );

  // Joining from here opens it; counted by kind for Admin.
  const run = async (id: string, place: JoinPlace, fn: () => Promise<unknown>, open: () => void) => {
    setBusy(id);
    try {
      await fn();
      noteJoin(place, 'join');
      open();
      load();
    } catch (e) {
      Alert.alert('Couldn’t join', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setBusy(null);
    }
  };

  // What shows, after the search.
  const gamesShown = globals.filter((c) => has(q, c.name, kindName(c.kind)));
  const invitedClubs = clubInvites.filter((c) => has(q, c.name, c.city));
  const clubsShown = clubs.filter((c) => has(q, c.name, c.city, sportName(c.sport)));
  const communityShown = community.filter((c) => has(q, c.name, kindName(c.kind), c.creator));
  const packsShown = packs.filter((p) => has(q, p.name, p.clubName));
  const invitedJ = j
    ? {
        invites: j.invites.filter((i) => has(q, i.challengeName, i.inviterName)),
        club: j.club.filter((w) => has(q, w.challengeName, w.clubName)),
      }
    : null;
  const counts: Record<JoinKind, number> = {
    all: 0,
    games: gamesShown.length,
    clubs: invitedClubs.length + clubsShown.length,
    community: communityShown.length,
    pack: packsShown.length,
  };

  const chips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
      {(Object.keys(KIND_LABEL) as JoinKind[]).map((k) => {
        const on = k === kind;
        const n = counts[k];
        return (
          <Pressable
            key={k}
            onPress={() => setKind(k)}
            style={[s.chip, on && { backgroundColor: sectionColor('games', mode), borderColor: sectionColor('games', mode) }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${KIND_LABEL[k]}${n ? `, ${n}` : ''}`}
          >
            <Text style={[s.chipText, on && { color: colors.bg }]}>
              {KIND_LABEL[k]}
              {n ? ` ${n}` : ''}
            </Text>
            {((k === 'community' && communityNew > 0) || (k === 'games' && globalNew > 0)) && !on && <View style={s.newDot} />}
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const search = (
    <TextField
      label=""
      icon={<MagnifyingGlassIcon size={18} color={withAlpha(colors.text, 0.55)} />}
      placeholder="Search games, clubs, challenges…"
      value={query}
      onChangeText={setQuery}
      returnKeyType="search"
      autoCorrect={false}
      accessibilityLabel="Search what you could join"
    />
  );

  if (kind === 'games')
    return (
      <>
        {gamesView(
          <>
            {search}
            {chips}
          </>,
          query,
          setQuery,
        )}
      </>
    );

  const few = kind === 'all' ? 2 : Infinity;
  const gameRows = gamesShown.slice(0, few).map((c, i) => (
    <ActRow
      key={c.id}
      first={i === 0}
      icon={<GameIconBox kind={c.kind} />}
      title={c.name}
      sub={[c.audienceCountries?.length ? 'For your country' : 'Everyone on Hound', `${c.participantCount} in`, `${daysLeft(c.endsAt)} days left`].join(' · ')}
      label="Join"
      busy={busy === c.id}
      onPress={() =>
        // Paw Slots shows what you're about to do first (0242): open it.
        c.kind === 'slots' || picksGoalFirst(c) ? onOpenChallenge(c.id) : void run(c.id, 'join_games', () => joinGlobalChallenge(c.id), () => onOpenChallenge(c.id))
      }
    />
  ));
  const clubWhy = (c: ClubSuggestion) =>
    c.friendCount > 0
      ? `${c.friends.slice(0, 2).join(', ')}${c.friendCount > 2 ? ` +${c.friendCount - 2}` : ''} ${c.friendCount === 1 ? 'is' : 'are'} in`
      : c.isNew
        ? 'New this week'
        : c.local > 0
          ? `${c.local} near you`
          : null;
  const clubRows = [
    ...invitedClubs.map((c) => (
      <ActRow
        key={`ci-${c.id}`}
        icon={<ClubBadge sport={c.sport} color={c.color} size={40} games={c.games} />}
        title={c.name}
        sub={[c.invitedBy ? `${c.invitedBy} invited you` : 'Invited', `${c.members} members`].join(' · ')}
        label="Join"
        busy={busy === c.id}
        onPress={() => void run(c.id, 'join_clubs', () => acceptClubInvite(c.id), () => onOpenClub(c.id))}
      />
    )),
    ...clubsShown.map((c) => (
      <ActRow
        key={`c-${c.id}`}
        icon={<ClubBadge sport={c.sport} color={c.color} size={40} games={c.games} />}
        title={c.name}
        sub={[sportName(c.sport), `${c.members} members`, clubWhy(c)].filter(Boolean).join(' · ')}
        label="Join"
        busy={busy === c.id}
        onPress={() => void run(c.id, 'join_clubs', () => joinClub(c.id), () => onOpenClub(c.id))}
      />
    )),
  ]
    .slice(0, few)
    .map((el, i) => React.cloneElement(el, { first: i === 0 }));
  const communityRows = communityShown.slice(0, few).map((c, i) => (
    <ActRow
      key={c.id}
      first={i === 0}
      icon={<GameIconBox kind={c.kind} />}
      title={c.name}
      sub={[kindName(c.kind), `${c.players} in`, `${daysLeft(c.endsAt)} days left`].join(' · ')}
      label="Join"
      busy={busy === c.id}
      onPress={() =>
        void run(c.id, 'join_community', async () => {
          const id = await joinByCode(c.code);
          if (!id) throw new Error('That one isn’t taking people now.');
        }, () => onOpenChallenge(c.id))
      }
    />
  ));
  const packRows = packsShown.slice(0, few).map((p, i) => (
    <ActRow
      key={p.id}
      first={i === 0}
      icon={<IconBox Icon={PersonSimpleHikeIcon} />}
      title={p.name}
      sub={[p.clubName ?? `${p.creatorName}'s`, `${p.people} going`, whenLine(p.startsAt)].join(' · ')}
      label="Join"
      busy={busy === p.id}
      onPress={() => void run(p.id, 'join_pack', () => joinPackFun(p.id), () => onOpenPack(p.id))}
    />
  ));
  const teams = (
    <Section kind="move" title="Got a code?" s={s}>
      {codeCard && <View style={{ marginTop: 6, marginBottom: 4 }}>{codeCard}</View>}
      <ActRow
        first={!codeCard}
        icon={<IconBox Icon={KeyIcon} />}
        title="Join a team by its code"
        sub="A rivalry's six-letter team code"
        label="Enter"
        quiet
        onPress={() => {
          noteJoin('join_teams', 'seen');
          onTeamCode();
        }}
      />
    </Section>
  );

  const section = (k: Exclude<JoinKind, 'all'>, title: string, rows: React.ReactNode[], total: number, color: SectionKind) =>
    rows.length === 0 ? null : (
      <Section
        key={k}
        kind={color}
        title={`${title} · ${total}${k === 'games' && globalNew > 0 ? ` · ${globalNew} new` : ''}`}
        more={kind === 'all' && total > rows.length ? () => setKind(k) : undefined}
        s={s}
      >
        {rows}
      </Section>
    );

  const nothing =
    kind === 'all'
      ? counts.games + counts.clubs + counts.community + counts.pack === 0 && !(invitedJ && invitedJ.invites.length + invitedJ.club.length > 0)
      : // A chip says nothing when it's empty (Steve, Dec 2026: "Nothing to join
        // right now should only appear on All"), only that a search missed.
        !!q && counts[kind] === 0;

  return (
    <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {search}
      {chips}
      {/* Right under the chips, so it's read as the answer to the chip. */}
      {nothing && (
        <View style={s.empty}>
          <Text style={s.emptyTitle}>{q ? 'Nothing matches that.' : 'Nothing to join right now.'}</Text>
          {kind === 'all' && !q && <Text style={s.note}>When someone invites you, it shows here and Games gets a red count.</Text>}
        </View>
      )}
      {kind === 'all' && <InvitedCard place="join_all" j={invitedJ} title="Invited" onOpen={onOpenChallenge} />}
      {kind === 'all' && section('games', 'Games', gameRows, gamesShown.length, 'games')}
      {(kind === 'all' || kind === 'clubs') && section('clubs', 'Clubs', clubRows, counts.clubs, 'move')}
      {(kind === 'all' || kind === 'community') && (communityRows.length > 0 || kind === 'community') && (
        <Section
          kind="games"
          title={`Community challenges · ${communityShown.length}${communityNew > 0 && kind !== 'community' ? ` · ${communityNew} new` : ''}`}
          more={kind === 'all' && communityShown.length > communityRows.length ? () => setKind('community') : undefined}
          s={s}
        >
          {/* What they are (0434): open challenges, not people. */}
          <Text style={s.note}>Challenges anyone can join with a code: made by people on Hound, not just your friends.</Text>
          {communityRows}
          {onMakeCommunity && (
            <ActRow
              first={communityRows.length === 0}
              icon={<IconBox Icon={MegaphoneIcon} />}
              title="Make your own community challenge"
              sub="Any game, open to anyone with the code"
              label="Start"
              quiet
              onPress={onMakeCommunity}
            />
          )}
        </Section>
      )}
      {(kind === 'all' || kind === 'pack') && section('pack', 'Meet ups', packRows, packsShown.length, 'day')}
      {/* Codes are on All only (Steve, Dec 2026: a Codes chip was the same
          card All already had). */}
      {kind === 'all' && teams}
      <Pressable onPress={onGoStart} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: 6 }}>
        <Text style={[s.note, { color: colors.accentActive }]}>Want your own game? Start one ›</Text>
      </Pressable>
    </ScrollView>
  );
}

function Section({
  kind,
  title,
  more,
  children,
  s,
}: {
  kind: SectionKind;
  title: string;
  more?: () => void;
  children: React.ReactNode;
  s: ReturnType<typeof makeStyles>;
}) {
  const { colors, mode } = useTheme();
  const c = sectionColor(kind, mode);
  return (
    <View style={[s.card, sectionCard(kind, colors, mode)]}>
      <View style={s.head}>
        <Text style={[s.kicker, { color: c }]}>{title.toUpperCase()}</Text>
        <View style={{ flex: 1 }} />
        {more && (
          <Pressable onPress={more} hitSlop={8} accessibilityRole="button" style={s.more}>
            <Text style={s.moreText}>See all</Text>
            <CaretRightIcon size={12} color={withAlpha(colors.text, 0.6)} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function IconBox({ Icon }: { Icon: React.ComponentType<any> }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) }}>
      <Icon size={20} color={colors.text} weight="fill" />
    </View>
  );
}

function whenLine(iso: string): string {
  const t = new Date(iso);
  if (t.getTime() <= Date.now()) return 'on now';
  return t.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

const seenOn = new Map<string, string>();
function noteSeenOnce(place: JoinPlace) {
  const day = new Date().toDateString();
  if (seenOn.get(place) === day) return;
  seenOn.set(place, day);
  noteJoin(place, 'seen');
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    newDot: { position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: 5, backgroundColor: '#e5484d' },
    container: { padding: 16, gap: 12, paddingBottom: 40 },
    chips: { gap: 6, paddingRight: 8 },
    chip: { paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: colors.divider },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    card: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
    head: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
    kicker: { fontSize: 12, letterSpacing: 0.8, fontFamily: font.heading },
    more: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 28 },
    moreText: { fontSize: 12.5, color: withAlpha(colors.text, 0.6), fontFamily: font.headingSemibold },
    empty: { gap: 4, paddingVertical: 12 },
    emptyTitle: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
  });
}
