import { getFootballBoard } from '../challenges/footballApi';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { TrophyIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Avatar } from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { flagOf } from '../regional/countries';
import { getLanesBoard } from '../challenges/lanesApi';
import { getPinballBoard } from '../challenges/pinballApi';
import { getPuttBoard, toParText } from '../challenges/puttApi';
import { getRampBoard } from '../challenges/rampApi';
import { getBkBoard } from '../challenges/breakawayApi';
import { getNetsBoard } from '../challenges/netsApi';
import { getThreePtBoard } from '../challenges/threeptApi';
import { getDunkBoard } from '../challenges/dunkApi';
import { getCrapsBoard } from '../challenges/crapsApi';
import { getRangeBoard } from '../range/rangeApi';

// The leaderboard from inside a game (Steve, Dec 2026: "How do I see the
// leaderboard from these screens. The newer games doesn't make it easy to
// see the scores, unless you go in through challenges"). The place on the
// game's own strip ("3rd of 30") is a button, BoardButton, with "Board ›"
// beside it; it opens this sheet over the game, the same board as the
// game's card on the challenge page (its own read: Top, Friends, Your club,
// or Hound Range's Bays), so you never leave the game to see it.

export type GameBoardKind = 'lanes' | 'pinball' | 'range' | 'putt' | 'ramp' | 'breakaway' | 'nets' | 'threept' | 'dunk' | 'craps' | 'football';

interface Row {
  key: string;
  pos: number | null;
  tied: boolean;
  name: string;
  initials?: string;
  iconId?: string | null;
  frameId?: string | null;
  backgroundId?: string | null;
  country?: string | null;
  sub: string;
  total: string;
  isMe: boolean;
}

interface Board {
  rows: Row[];
  note: string;
  empty: string;
}

type Tab = { id: string; label: string };
const TABS: Tab[] = [
  { id: 'top', label: 'Top' },
  { id: 'friends', label: 'Friends' },
  { id: 'club', label: 'Your club' },
];
const RANGE_TABS: Tab[] = [
  { id: 'top', label: 'Everyone' },
  { id: 'friends', label: 'Friends' },
  { id: 'bays', label: 'Bays' },
];

const n = (v: number) => v.toLocaleString();
const playing = (count: number, verb: string) => `${count} ${verb}`;
// Your row at the bottom when the board's top doesn't reach you.
function withMe<T extends { isMe: boolean }>(rows: T[], me: T | null | undefined): T[] {
  return me && !rows.some((r) => r.isMe) ? [...rows, { ...me, isMe: true }] : rows;
}

async function load(kind: GameBoardKind, challengeId: string, tab: string): Promise<Board> {
  const t = tab as 'top' | 'friends' | 'club';
  switch (kind) {
    case 'lanes': {
      const b = await getLanesBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, sub: r.today ? `today ${n(r.today)}` : '', total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'bowling') + (b.bestDays ? ` · best ${b.bestDays} days count` : ''),
        empty: 'No games yet.',
      };
    }
    case 'pinball': {
      const b = await getPinballBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, sub: r.bestBall ? `best ${n(r.bestBall)}` : '', total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'playing') + (b.highBall ? ` · high ball ${n(b.highBall.score)} by ${b.highBall.name}` : ''),
        empty: 'No balls played yet.',
      };
    }
    case 'range': {
      const b = await getRangeBoard(challengeId, tab as 'top' | 'friends' | 'bays');
      if (tab === 'bays') {
        return {
          rows: b.bays.map((x) => ({ key: x.id, pos: x.pos, tied: false, name: x.name, sub: x.members.join(', '), total: n(x.score), isMe: x.mine })),
          note: playing(b.players, 'hitting'),
          empty: 'No bays yet. Open one and your friends can join it.',
        };
      }
      return {
        rows: b.rows.map((r) => ({ key: r.userId, pos: r.pos || null, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, country: r.country, sub: r.today ? `today ${n(r.today)}` : '', total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'hitting') + (b.more > 0 ? ` · ${b.more} more ahead of you` : ''),
        empty: 'No balls hit yet.',
      };
    }
    case 'putt': {
      const b = await getPuttBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, sub: (r.holes >= 18 ? 'F' : `thru ${r.holes}`) + (r.aces > 0 ? ` · ${r.aces} ace${r.aces === 1 ? '' : 's'}` : ''), total: toParText(r.toPar), isMe: r.isMe })),
        note: playing(b.players, 'putting'),
        empty: 'No holes played yet.',
      };
    }
    case 'ramp': {
      const b = await getRampBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, sub: r.today ? `today ${n(r.today)}` : '', total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'rolling'),
        empty: 'No games yet.',
      };
    }
    case 'football': {
      const b = await getFootballBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, sub: r.today ? `today ${n(r.today)}` : '', total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'playing'),
        empty: 'No tries yet.',
      };
    }
    case 'breakaway': {
      const b = await getBkBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, sub: `${r.tds > 0 ? `${r.tds} TD · ` : ''}best ${r.bestYards} yd`, total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'running') + (b.tdsTotal > 0 ? ` · ${b.tdsTotal} touchdown${b.tdsTotal === 1 ? '' : 's'}` : ''),
        empty: 'No runs yet.',
      };
    }
    case 'nets': {
      const b = await getNetsBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos || null, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, country: r.country, sub: `${r.sixes > 0 ? `${r.sixes} six${r.sixes === 1 ? '' : 'es'} · ` : ''}best over ${n(r.bestOver)}`, total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'batting') + (b.sixesTotal > 0 ? ` · ${n(b.sixesTotal)} sixes` : ''),
        empty: 'No overs yet.',
      };
    }
    case 'threept': {
      const b = await getThreePtBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos || null, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, country: r.country, sub: `best round ${n(r.bestRound)}${r.today != null ? ` · today ${n(r.today)}` : ''}`, total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'shooting'),
        empty: 'No rounds yet.',
      };
    }
    case 'dunk': {
      const b = await getDunkBoard(challengeId, t);
      return {
        rows: withMe(b.rows, b.me).map((r) => ({ key: r.userId, pos: r.pos || null, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, frameId: r.frameId, backgroundId: r.backgroundId, country: r.country, sub: `best round ${n(r.bestRound)}${r.today != null ? ` · today ${n(r.today)}` : ''}`, total: n(r.total), isMe: r.isMe })),
        note: playing(b.players, 'dunking'),
        empty: 'No dunks yet.',
      };
    }
    case 'craps': {
      const b = await getCrapsBoard(challengeId, t);
      const won = (v: number) => `${v >= 0 ? '+' : '−'}${n(Math.abs(v))}`;
      const rows = b.rows.map((r) => ({ key: r.userId, pos: r.pos || null, tied: r.tied, name: r.name, initials: r.initials, iconId: r.iconId, country: r.country, sub: r.rolls > 0 ? `${n(r.rolls)} rolls` : 'No rolls yet', total: r.rolls > 0 ? won(r.net) : '–', isMe: r.isMe }));
      if (b.me && !rows.some((r) => r.isMe)) rows.push({ key: 'me', pos: b.me.pos || null, tied: b.me.tied, name: 'You', initials: '', iconId: null, country: null, sub: `${n(b.me.rolls)} rolls`, total: won(b.me.net), isMe: true });
      return { rows, note: playing(b.players, 'rolling'), empty: 'No rolls yet.' };
    }
  }
}

// The place on a game's strip, as a button: what was there, and "Board ›".
export function BoardButton({ onPress, children, align = 'right' }: { onPress: () => void; children: React.ReactNode; align?: 'right' | 'left' }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [{ alignItems: align === 'right' ? 'flex-end' : 'flex-start', opacity: pressed ? 0.6 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel="Leaderboard"
    >
      {children}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
        <TrophyIcon size={12} color={colors.accent} weight="fill" />
        <Text style={{ color: colors.accent, fontFamily: font.headingSemibold, fontSize: 12 }}>Board ›</Text>
      </View>
    </Pressable>
  );
}

export function GameBoardSheet({
  open,
  onClose,
  kind,
  challengeId,
  title,
  refreshKey,
}: {
  open: boolean;
  onClose: () => void;
  kind: GameBoardKind;
  challengeId: string;
  title: string;
  refreshKey?: unknown;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const tabs = kind === 'range' ? RANGE_TABS : TABS;
  const [tab, setTab] = useState('top');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setBoard(null);
    setError(null);
    load(kind, challengeId, tab)
      .then((b) => live && setBoard(b))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the board.'));
    return () => {
      live = false;
    };
  }, [open, kind, challengeId, tab, refreshKey]);

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close the leaderboard">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.head}>
            <TrophyIcon size={20} color={colors.accent} weight="fill" />
            <Text style={styles.title} numberOfLines={1}>
              {title} · Leaderboard
            </Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
              <Text style={styles.done}>Done</Text>
            </Pressable>
          </View>
          <View style={styles.tabs}>
            {tabs.map((t) => (
              <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.tab, tab === t.id && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }}>
                <Text style={[styles.tabText, tab === t.id && { color: '#fff' }]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
            {!board ? (
              error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={colors.accent} style={{ marginVertical: 24 }} />
            ) : board.rows.length === 0 ? (
              <Text style={styles.note}>{board.empty}</Text>
            ) : (
              <>
                {board.rows.map((r) => (
                  <View key={r.key} style={[styles.row, r.isMe && styles.rowMe]}>
                    <Text style={styles.pos}>{r.pos ? (r.tied ? `T${r.pos}` : r.pos) : '–'}</Text>
                    {r.initials != null && <Avatar initials={r.initials} tint={TINT_A} size={30} fontSize={10.5} frameId={r.frameId ?? null} backgroundId={r.backgroundId ?? null} iconId={r.iconId ?? null} />}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>
                        {r.country ? `${flagOf(r.country)} ` : ''}
                        {r.isMe && r.initials != null ? 'You' : r.name}
                      </Text>
                      {!!r.sub && (
                        <Text style={styles.sub} numberOfLines={1}>
                          {r.sub}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.total}>{r.total}</Text>
                  </View>
                ))}
                <Text style={styles.note}>{board.note}</Text>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 32, gap: 12, maxHeight: '80%' },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { flex: 1, fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    done: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.accent },
    tabs: { flexDirection: 'row', gap: 6 },
    tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.06) },
    tabOn: { backgroundColor: colors.accent },
    tabText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5, paddingHorizontal: 6, borderRadius: 10 },
    rowMe: { backgroundColor: withAlpha(colors.accent, 0.12) },
    pos: { width: 28, textAlign: 'right', fontSize: 14, color: withAlpha(colors.text, 0.6) },
    name: { fontSize: 15, color: colors.text },
    sub: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    total: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text, minWidth: 52, textAlign: 'right' },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65), paddingHorizontal: 4 },
  });
}
