import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Status → Invites and joining (0428): what's waiting on
// people now, and where they saw and answered it over 30 days: Today's Needs
// you card, the Games tab's count and its Invited card, the games to join on
// Together → Clubs, and the club's page. People, not taps, where it says so;
// test accounts left out.

interface Place {
  seenPeople: number;
  joins: number;
  joinPeople: number;
  declines: number;
  notNow: number;
}
export interface InviteFlagsOverview {
  invitesWaiting: number;
  peopleInvited: number;
  invitesUnanswered: number;
  peopleClubGames: number;
  byPlace: Record<string, Place>;
  badgeTaps: number;
  badgePeople: number;
}

const PLACES: { id: string; label: string }[] = [
  { id: 'today', label: 'Today: Needs you' },
  { id: 'games', label: 'Games: Invited' },
  { id: 'club_card', label: 'Together → Clubs: new in your clubs' },
  { id: 'club_page', label: 'A club’s page: Our games' },
  // Games → Join (0429): opened, and joins by kind.
  { id: 'join_all', label: 'Games → Join (opened; invites joined there)' },
  { id: 'join_games', label: 'Join → Games' },
  { id: 'join_clubs', label: 'Join → Clubs' },
  { id: 'join_community', label: 'Join → Community' },
  { id: 'join_pack', label: 'Join → Pack' },
  { id: 'join_teams', label: 'Join → Got a code? (opened)' },
];

export async function getInviteFlagsOverview(): Promise<InviteFlagsOverview> {
  if (!supabase) throw new Error('Not connected.');
  const { data, error } = await supabase.rpc('admin_invite_flags_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const byPlace: Record<string, Place> = {};
  for (const [k, v] of Object.entries((d.by_place ?? {}) as Record<string, any>)) {
    byPlace[k] = {
      seenPeople: Number(v.seen_people ?? 0),
      joins: Number(v.joins ?? 0),
      joinPeople: Number(v.join_people ?? 0),
      declines: Number(v.declines ?? 0),
      notNow: Number(v.not_now ?? 0),
    };
  }
  return {
    invitesWaiting: Number(d.invites_waiting ?? 0),
    peopleInvited: Number(d.people_invited ?? 0),
    invitesUnanswered: Number(d.invites_unanswered ?? 0),
    peopleClubGames: Number(d.people_club_games ?? 0),
    byPlace,
    badgeTaps: Number(d.badge_taps ?? 0),
    badgePeople: Number(d.badge_people ?? 0),
  };
}

// The fold's line, shown without opening it.
export function inviteFlagsSummary(o: InviteFlagsOverview): string {
  const joins = Object.values(o.byPlace).reduce((n, p) => n + p.joins, 0);
  return `${o.peopleInvited} invited now · ${joins} joined from the flags (30 days)`;
}

export function InviteFlagsAdminCard({ onChanged }: { onChanged?: (o: InviteFlagsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<InviteFlagsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getInviteFlagsOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) =>
          setError(e instanceof Error && /admin_invite_flags_overview/.test(e.message) ? 'Run 0428_invite_flags.sql (and 0429) to see these numbers.' : e instanceof Error ? e.message : 'Could not load it.'),
        );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Invites and joining</Text>
      <Text style={styles.note}>
        Invites and new games in people&rsquo;s clubs show on Today (Needs you, above Your day), as a red count on Games
        with Invited first on Playing, on Together → Clubs and on the club&rsquo;s page. The last 30 days; test accounts
        left out.
      </Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View>
          <Line label="Invites waiting now" value={`${data.invitesWaiting} to ${data.peopleInvited} people · ${data.invitesUnanswered} unanswered after 2 days`} styles={styles} />
          <Line label="People with a club game to join" value={String(data.peopleClubGames)} styles={styles} />
          <Line label="Opened Games while its count showed" value={`${data.badgeTaps} times · ${data.badgePeople} people`} styles={styles} />
          {PLACES.map((p) => {
            const v = data.byPlace[p.id];
            return (
              <Line
                key={p.id}
                label={p.label}
                value={
                  v
                    ? `${v.seenPeople} saw it · ${v.joins} joins by ${v.joinPeople} · ${v.declines} declined${p.id === 'today' ? ` · ${v.notNow} Not now` : ''}`
                    : 'Nothing yet'
                }
                styles={styles}
              />
            );
          })}
        </View>
      )}
    </Card>
  );
}

function Line({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    row: { paddingVertical: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
  });
}
