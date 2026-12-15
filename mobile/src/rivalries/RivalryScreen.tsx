import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { CheckIcon, CopyIcon, EnvelopeSimpleIcon, ExportIcon, PersonSimpleWalkIcon, ShareNetworkIcon, TrophyIcon, UsersThreeIcon } from 'phosphor-react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { onAppSynced } from '../challenges/appSync';
import {
  addClubMembers,
  addInvites,
  leaveRivalry,
  matchInvite,
  noteRivalry,
  noteRivalryShare,
  rivalryHeadline,
  rivalryShareCode,
  parsePeople,
  prettyCode,
  removeFromSide,
  rivalryHex,
  rivalryState,
  sendInvites,
  setCode,
  type CaptainSide,
  type RivalryState,
} from './rivalriesApi';
import { shortDate } from './TeamCodeScreen';

// A rivalry's page (0411; Roster5-6 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// the sides' average Move points a member, big, with today's under it; what
// you've added; Record a walk; your teammates (who's moved today, never their
// numbers). A captain gets their side's code to share, the email list to
// paste and send, who's joined and who's waiting (Nudge), and anyone who came
// in with the code to match to an invite.
export function RivalryScreen({
  rivalryId,
  onBack,
  onRecord,
  onOpenClub,
}: {
  rivalryId: string;
  onBack: () => void;
  onRecord: () => void;
  onOpenClub: (clubId: string) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [s, setS] = useState<RivalryState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [share, setShare] = useState<ShareContent | null>(null);

  const load = useCallback(() => {
    return rivalryState(rivalryId)
      .then((r) => {
        setS(r);
        setErr(null);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Couldn’t load it.'));
  }, [rivalryId]);

  useEffect(() => {
    load();
    noteRivalry(rivalryId, 'page');
    return onAppSynced(load);
  }, [load, rivalryId]);

  if (!s) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.container}>
          <BackRow label="Back" onBack={onBack} />
          {err ? <Text style={styles.small}>{err}</Text> : <ActivityIndicator color={colors.accent} />}
        </View>
      </SafeAreaView>
    );
  }

  const sides = [...s.sides];
  const lead = Math.max(...sides.map((x) => x.total), 0);
  const mine = sides.find((x) => x.id === s.my_side) ?? null;
  const ended = s.phase === 'over';
  const leader = sides.filter((x) => x.total === lead && lead > 0);
  const dayLine =
    s.phase === 'upcoming' ? `Starts ${shortDate(s.starts_on)} · ${s.days} days` : ended ? `Finished · ${s.days} days` : `Day ${s.day} of ${s.days}`;

  // The scoreboard as a picture (0413): the sides, who leads, and your
  // side's code so the QR joins it.
  const openShare = async () => {
    const mineCode = await rivalryShareCode(s.id).catch(() => null);
    const headline = rivalryHeadline(s);
    setShare({
      kind: 'rivalry',
      name: s.name,
      dayLine: dayLine,
      headline,
      sides: [...s.sides]
        .sort((a, b) => b.total - a.total)
        .map((x) => ({ name: x.name, color: rivalryHex(x.color), total: x.total, mine: x.id === s.my_side })),
      side: mineCode?.side ?? mine?.name ?? null,
      code: mineCode?.code ?? null,
      line: `${s.name}, ${dayLine.toLowerCase()}: ${headline}.`,
    });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      {share ? <ShareSheet content={share} onClose={() => setShare(null)} onShared={() => noteRivalryShare(s.id)} /> : null}
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load().finally(() => setRefreshing(false)); }} />}
      >
        <BackRow label="Back" onBack={onBack} />
        <View style={styles.rowC}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.kicker}>{dayLine.toUpperCase()}</Text>
            <Text style={text.h2}>{s.name}</Text>
          </View>
          {s.phase !== 'cancelled' ? (
            <Pressable onPress={() => void openShare()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Share the score" hitSlop={6}>
              <ExportIcon size={18} color={colors.text} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.dayBar}>
          {Array.from({ length: Math.min(s.days, 60) }).map((_, i) => (
            <View
              key={i}
              style={[styles.dayPip, { backgroundColor: i < Math.min(s.day, s.days) && s.phase !== 'upcoming' ? colors.accent : withAlpha(colors.text, 0.12) }]}
            />
          ))}
        </View>

        {/* The scoreboard: the average a member over the rivalry so far. */}
        <View style={styles.board}>
          {sides.map((x) => {
            const hex = rivalryHex(x.color);
            const pct = lead > 0 ? x.total / lead : 0;
            const me = x.id === s.my_side;
            return (
              <View key={x.id} style={[styles.sideRow, me && { borderColor: hex, borderWidth: 2 }]}>
                <View style={styles.sideTop}>
                  <View style={[styles.dot, { backgroundColor: hex }]} />
                  <Text style={styles.sideName} numberOfLines={1}>
                    {x.name}
                    {me ? '  · you' : ''}
                  </Text>
                  {ended && x.total === lead && lead > 0 ? <TrophyIcon size={18} color={colors.gold ?? '#c99a1d'} weight="fill" /> : null}
                  <Text style={[styles.big, { color: hex }]}>{x.total.toLocaleString()}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { backgroundColor: hex, width: `${Math.max(2, pct * 100)}%` }]} />
                </View>
                <Text style={styles.small}>
                  {x.members} {x.members === 1 ? 'member' : 'members'}
                  {s.phase === 'on' ? ` · today ${x.today.toLocaleString()} each · ${x.moved_today ?? 0} moved` : ''}
                </Text>
              </View>
            );
          })}
          <Text style={styles.footnote}>Average Move points a member{s.phase === 'upcoming' ? ', from day 1' : ' so far'}: steps plus every workout, so a small team can beat a big one.</Text>
        </View>

        {ended && leader.length > 0 ? (
          <Text style={styles.banner}>{leader.length > 1 ? 'A tie!' : `${leader[0].name} won ${s.name}!`}</Text>
        ) : null}

        {mine && s.phase !== 'cancelled' ? (
          <View style={[styles.card, { borderColor: withAlpha(rivalryHex(mine.color), 0.5) }]}>
            <Text style={styles.cardTitle}>You for {mine.name}</Text>
            <Text style={styles.small}>
              Today {s.my_today.toLocaleString()} · so far {s.my_total.toLocaleString()} Move points
              {s.phase === 'on' && s.my_today < mine.today ? ` · ${(mine.today - s.my_today).toLocaleString()} more puts you over your team’s average today` : ''}
            </Text>
            {s.phase !== 'over' && (
              <Button label="Record a walk" icon={<PersonSimpleWalkIcon size={16} color="#161826" />} block onPress={onRecord} />
            )}
          </View>
        ) : null}

        {mine ? (
          <View style={styles.card}>
            <View style={styles.rowC}>
              <UsersThreeIcon size={18} color={colors.text} />
              <Text style={[styles.cardTitle, { flex: 1 }]}>Your team · {s.teammates.length}</Text>
              {mine.club_id ? <Button label="Club ›" variant="ghost" small onPress={() => onOpenClub(mine.club_id!)} /> : null}
            </View>
            {s.teammates.map((t) => (
              <View key={t.id} style={styles.rowC}>
                <View style={[styles.mini, { backgroundColor: t.moved ? colors.green : withAlpha(colors.text, 0.2) }]} />
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>
                  {t.me ? 'You' : t.name}
                  {t.username && !t.me ? <Text style={styles.small}>  @{t.username}</Text> : null}
                </Text>
                {t.moved && s.phase === 'on' ? <Text style={styles.small}>moved today</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        {s.captain_of.map((c) => (
          <CaptainPanel key={c.side_id} c={c} rivalryName={s.name} onChanged={load} styles={styles} />
        ))}

        {mine && s.phase !== 'over' ? (
          <Button
            label="Leave this rivalry"
            variant="ghost"
            small
            onPress={() =>
              Alert.alert('Leave the rivalry?', `You’ll come off ${mine.name}. You can join again with the code.`, [
                { text: 'Stay', style: 'cancel' },
                { text: 'Leave', style: 'destructive', onPress: () => leaveRivalry(rivalryId).then(onBack).catch(() => {}) },
              ])
            }
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// A captain's side: the code, the emails, who's in.
function CaptainPanel({ c, rivalryName, onChanged, styles }: { c: CaptainSide; rivalryName: string; onChanged: () => void; styles: Styles }) {
  const { colors } = useTheme();
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const waiting = c.invites.filter((i) => !i.joined_at);
  const joined = c.invites.filter((i) => i.joined_at);
  const unsent = waiting.filter((i) => !i.sent_at).length;
  const parsed = parsePeople(paste);
  const link = `https://houndchallenge.net/r/${c.code}`;

  const run = async (key: string, f: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await f();
      onChanged();
    } catch (e) {
      Alert.alert('That didn’t work', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  const addAndSend = () =>
    run('add', async () => {
      const r = await addInvites(c.side_id, parsed.people);
      const sent = await sendInvites(c.side_id, false).catch(() => null);
      setPaste('');
      const parts = [
        r.added ? `${r.added} added` : null,
        r.joined ? `${r.joined} already on Hound, now on ${c.name}` : null,
        sent?.sent ? `${sent.sent} emailed` : null,
        r.skipped ? `${r.skipped} already invited` : null,
        r.bad + parsed.bad ? `${r.bad + parsed.bad} not an email` : null,
      ].filter(Boolean);
      Alert.alert('Done', parts.join(' · ') || 'Nothing new.');
    });

  return (
    <View style={[styles.card, { borderColor: withAlpha(rivalryHex(null), 0.3) }]}>
      <Text style={styles.kicker}>CAPTAIN · {c.name.toUpperCase()}</Text>

      {/* The code to share. */}
      <View style={styles.rowC}>
        <Text style={[styles.code, !c.code_on && { opacity: 0.35 }]}>{prettyCode(c.code)}</Text>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => {
            Clipboard.setStringAsync(prettyCode(c.code)).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Copy the code"
          style={styles.iconBtn}
        >
          {copied ? <CheckIcon size={18} color={colors.green} /> : <CopyIcon size={18} color={colors.text} />}
        </Pressable>
        <Pressable
          onPress={() =>
            Share.share({ message: `Join ${c.name} for ${rivalryName} on Hound: ${link} (or tap "Got a team code?" and enter ${prettyCode(c.code)})` }).catch(() => {})
          }
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Share the code"
          style={styles.iconBtn}
        >
          <ShareNetworkIcon size={18} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.rowC}>
        <Text style={[styles.small, { flex: 1 }]}>{c.code_on ? 'Anyone with the code can join your side.' : 'The code is off: only invites join.'}</Text>
        <Switch
          trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          value={c.code_on}
          onValueChange={(v) => run('code', () => setCode(c.side_id, v, false))}
        />
      </View>
      <Button
        label="New code"
        variant="ghost"
        small
        onPress={() =>
          Alert.alert('A new code?', 'The old one stops working. Everyone already on the side stays.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'New code', onPress: () => run('new', () => setCode(c.side_id, null, true)) },
          ])
        }
      />

      {/* Emails: paste a list, send. */}
      <Text style={styles.cardTitle}>Invite by email</Text>
      <TextInput
        value={paste}
        onChangeText={setPaste}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder={'One a line:\nDee Dawg <dee@uga.edu>\nsam@uga.edu'}
        placeholderTextColor={withAlpha(colors.text, 0.35)}
        style={styles.paste}
        accessibilityLabel="Emails to invite"
      />
      <Text style={styles.small}>They get an email with a button that signs them in and puts them on {c.name}, no password. Anyone already on Hound joins now.</Text>
      <Button
        label={busy === 'add' ? 'Sending…' : parsed.people.length ? `Invite ${parsed.people.length}` : 'Invite'}
        icon={<EnvelopeSimpleIcon size={16} color="#161826" />}
        block
        disabled={!parsed.people.length || busy !== null}
        onPress={addAndSend}
      />
      {c.club_id ? (
        <Button
          label="Add everyone in the club"
          variant="secondary"
          block
          disabled={busy !== null}
          onPress={() =>
            run('club', async () => {
              const n = await addClubMembers(c.side_id);
              Alert.alert(n ? `${n} added` : 'Everyone’s on already');
            })
          }
        />
      ) : null}

      {/* Who's in, who's waiting. */}
      <View style={styles.rowC}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>
          {joined.length} joined · {waiting.length} waiting
        </Text>
        {waiting.length ? (
          <Button
            label={busy === 'nudge' ? '…' : unsent ? `Send ${unsent}` : 'Nudge'}
            variant="secondary"
            small
            disabled={busy !== null}
            onPress={() =>
              run('nudge', async () => {
                const r = await sendInvites(c.side_id, !unsent);
                Alert.alert(r.sent ? `${r.sent} emailed` : 'Nothing to send yet', r.sent ? '' : 'A nudge goes once a day.');
              })
            }
          />
        ) : null}
      </View>
      {[...waiting, ...joined].slice(0, 80).map((i) => (
        <View key={i.id} style={styles.rowC}>
          <View style={[styles.mini, { backgroundColor: i.joined_at ? colors.green : i.opened_at ? colors.amber : withAlpha(colors.text, 0.2) }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.body} numberOfLines={1}>{i.name ? `${i.name} · ${i.email}` : i.email}</Text>
            <Text style={styles.small}>
              {i.joined_at
                ? `In${i.user ? ` as ${i.user}` : ''}${i.health === false ? ' · no steps yet' : ''}`
                : i.opened_at
                  ? 'Opened the invite'
                  : i.sent_at
                    ? 'Emailed'
                    : 'Not sent yet'}
            </Text>
          </View>
          {!i.joined_at ? (
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert('Take them off?', i.email, [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => run('rm', () => removeFromSide(c.side_id, null, i.id)) },
                ])
              }
            >
              <Text style={styles.small}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {c.invites.length > 80 ? <Text style={styles.small}>And {c.invites.length - 80} more.</Text> : null}

      {/* Joined with the code, not from an invite: match them up. */}
      {c.via_code.length ? (
        <>
          <Text style={styles.cardTitle}>Joined with the code · {c.via_code.length}</Text>
          {c.via_code.map((p) => (
            <View key={p.id} style={styles.rowC}>
              <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>
                {p.name}
                {p.username ? <Text style={styles.small}>  @{p.username}</Text> : null}
              </Text>
              {waiting.length ? (
                <Button
                  label="Match"
                  variant="ghost"
                  small
                  onPress={() =>
                    Alert.alert(
                      `Which invite is ${p.name}?`,
                      'Their invite will show as joined.',
                      [
                        ...waiting.slice(0, 6).map((w) => ({
                          text: w.name ?? w.email,
                          onPress: () => run('match', () => matchInvite(w.id, p.id)),
                        })),
                        { text: 'Cancel', style: 'cancel' as const },
                      ],
                    )
                  }
                />
              ) : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 60 },
    kicker: { fontSize: 11.5, letterSpacing: 1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    dayBar: { flexDirection: 'row', gap: 3 },
    dayPip: { flex: 1, height: 5, borderRadius: 3 },
    board: { gap: 10 },
    sideRow: { borderRadius: 16, padding: 14, gap: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.08) },
    sideTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dot: { width: 12, height: 12, borderRadius: 6 },
    sideName: { flex: 1, fontSize: 17, fontFamily: font.headingSemibold, color: colors.text },
    big: { fontSize: 26, fontFamily: font.heading },
    track: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4 },
    footnote: { fontSize: 12, color: withAlpha(colors.text, 0.5) },
    banner: { fontSize: 18, fontFamily: font.heading, color: colors.text, textAlign: 'center' },
    card: { borderRadius: 18, padding: 14, gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.08) },
    cardTitle: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    rowC: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    mini: { width: 9, height: 9, borderRadius: 5 },
    body: { fontSize: 14.5, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    code: { fontSize: 30, letterSpacing: 4, fontFamily: font.heading, color: colors.text },
    iconBtn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: withAlpha(colors.text, 0.16) },
    paste: {
      minHeight: 96,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.16),
      padding: 12,
      fontSize: 14,
      color: colors.text,
      textAlignVertical: 'top',
    },
  });
}
