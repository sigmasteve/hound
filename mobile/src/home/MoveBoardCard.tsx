import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { ArrowUpIcon, CaretRightIcon, FireIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { flagOf } from '../regional/countries';
import type { BoardRow, MoveCheckin } from '../rank/moveBoardApi';
import { SectionHead, SectionLabel, sectionCard, sectionColor } from './sections';
import { daysLeftLine, leagueLine, leagueShort, type League } from '../leagues/leaguesApi';

// The Move board on Today (0359; Steve, Dec 2026: "Build both", the mock-up
// rows Daily1 and Daily2 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Two
// faces:
//   * the morning check-in, above Your day until collected: yesterday's
//     place of everyone on Hound, the people beside you, and Collect (the
//     daily bonus and Bones for the place, one streak);
//   * the rest of the day, under Your day: today's place, who passed you,
//     the Move points to the next place (and how long a walk that is), and
//     the people around you.
// Friends show by name; anyone else by their username, or their hound's name
// with a paw when they have none (0399).

const ORANGE = '#f08a24';
// Orange text: deep on light, light on dark, so it reads on either.
const deepOrange = (mode: string) => (mode === 'dark' ? '#f6a65a' : '#b3600f');

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${s}`;
}

function dayName(key: string, style: 'short' | 'long' = 'short'): string {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  return style === 'long'
    ? dt.toLocaleDateString(undefined, { weekday: 'long' })
    : dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function timeOf(iso: string): string {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function MoveBoardMorning({
  state,
  collecting,
  onCollect,
  onOpen,
}: {
  state: MoveCheckin;
  collecting: boolean;
  onCollect: () => void;
  onOpen: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors, mode), [colors, mode]);
  const y = state.yesterday;
  const bones = y.bones + state.daily.bones;
  const moved = y.place != null && y.total > 0;
  const change = moved && y.before != null ? y.before - (y.place as number) : null;
  const streak = state.daily.streak;
  return (
    <View style={[styles.card, sectionCard('move', colors, mode)]}>
      <Pressable onPress={onOpen} style={styles.head} accessibilityRole="button" accessibilityLabel="Open the Move board">
        <SectionLabel kind="move" text="Move board · yesterday" />
        <Text style={styles.when}>{dayName(y.day)}</Text>
      </Pressable>
      {moved ? (
        <View style={styles.headline}>
          <View style={styles.medal}>
            <Text style={styles.medalText} adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.6}>
              {ordinal(y.place as number)}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.big}>
              You finished {ordinal(y.place as number)} of {y.people.toLocaleString()}
            </Text>
            <Text style={styles.sub}>
              {y.total.toLocaleString()} Move points
              {change != null && change !== 0
                ? ` · ${change > 0 ? 'up' : 'down'} ${Math.abs(change)} from ${dayName(prevDay(y.day), 'long')}`
                : ''}
            </Text>
          </View>
        </View>
      ) : (
        <Text style={styles.big}>No Move points yesterday. Today&rsquo;s a fresh board.</Text>
      )}
      {moved && y.rows.length > 0 && <Rows rows={y.rows} styles={styles} colors={colors} />}
      <Pressable
        onPress={onCollect}
        disabled={collecting}
        style={({ pressed }) => [styles.collect, (pressed || collecting) && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={bones > 0 ? `Collect ${bones} Bones` : 'Check in'}
      >
        {collecting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.collectText}>{bones > 0 ? `Collect +${bones} Bones` : 'Check in'}</Text>}
      </Pressable>
      {streak >= 2 && (
        <View style={styles.streak}>
          <FireIcon size={15} color={ORANGE} weight="fill" />
          <Text style={styles.streakText}>
            Collecting keeps your <Text style={styles.streakBold}>{streak}-day streak</Text>
          </Text>
        </View>
      )}
    </View>
  );
}

function prevDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function MoveBoardToday({
  state,
  onOpen,
  open = true,
  onToggle,
  league,
  onLeague,
}: {
  state: MoveCheckin;
  onOpen: () => void;
  // Weekly leagues (0440): your league this week, one row that opens it.
  league?: League | null;
  onLeague?: () => void;
  // Opened and closed by its label on Today (sectionOpen.ts).
  open?: boolean;
  onToggle?: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors, mode), [colors, mode]);
  const t = state.today;
  if (!t) return null;
  const place = `#${t.place} of ${t.people.toLocaleString()}`;
  // Closed: the label and your place, a slim bar.
  if (onToggle && !open)
    return (
      <View style={[styles.card, styles.slim, sectionCard('move', colors, mode)]}>
        <SectionHead kind="move" text="Move board" open={false} onToggle={onToggle} summary={t.passed ? `${place} today · ${t.passed.name} passed you` : league ? `${place} today · ${leagueShort(league)}` : `${place} today`} />
      </View>
    );
  const toBoard = (
    <Pressable onPress={onOpen} hitSlop={8} style={styles.more} accessibilityRole="button" accessibilityLabel={`Open the Move board: ${ordinal(t.place)} of ${t.people}`}>
      <Text style={styles.placeText}>{place}</Text>
      <CaretRightIcon size={13} color={withAlpha(colors.text, 0.5)} />
    </Pressable>
  );
  return (
    <Pressable onPress={onOpen} style={[styles.card, sectionCard('move', colors, mode)]} accessibilityRole="button" accessibilityLabel={`Move board: ${ordinal(t.place)} of ${t.people} today`}>
      {onToggle ? (
        <SectionHead kind="move" text="Move board · today" open onToggle={onToggle} right={toBoard} />
      ) : (
        <View style={styles.head}>
          <SectionLabel kind="move" text="Move board · today" />
          {toBoard}
        </View>
      )}
      {league && onLeague ? (
        <Pressable onPress={onLeague} style={styles.league} accessibilityRole="button" accessibilityLabel={`Your league: ${leagueLine(league)}, ${daysLeftLine(league.daysLeft)}`}>
          <Text style={styles.leagueText} numberOfLines={1}>
            {leagueLine(league)} <Text style={styles.when}>· {daysLeftLine(league.daysLeft)}</Text>
          </Text>
          <CaretRightIcon size={13} color={withAlpha(colors.text, 0.5)} />
        </Pressable>
      ) : null}
      {t.passed && (
        <View style={styles.passed}>
          <ArrowUpIcon size={16} color={deepOrange(mode)} weight="bold" />
          <Text style={styles.passedText} numberOfLines={1}>
            <Text style={{ fontFamily: font.headingSemibold }}>{t.passed.name} passed you</Text> · {timeOf(t.passed.at)}
          </Text>
        </View>
      )}
      {t.gap && (
        <View style={{ gap: 6 }}>
          <View style={styles.gapRow}>
            <Text style={styles.gapText} numberOfLines={2}>
              {t.gap.points.toLocaleString()} Move points to pass {t.gap.name}
            </Text>
            <Text style={styles.when}>for {ordinal(t.gap.place)}</Text>
          </View>
          <View style={styles.bar}>
            <View style={[styles.fill, { width: `${Math.max(4, Math.min(100, t.gap.share * 100))}%` }]} />
          </View>
          <Text style={styles.sub}>{t.gap.walk}</Text>
        </View>
      )}
      {t.rows.length > 0 && <Rows rows={t.rows} styles={styles} colors={colors} passedName={t.passed?.name} passedAt={t.passed?.at} />}
    </Pressable>
  );
}

function Rows({
  rows,
  styles,
  colors,
  passedName,
  passedAt,
}: {
  rows: BoardRow[];
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  passedName?: string;
  passedAt?: string;
}) {
  return (
    <View style={{ gap: 2 }}>
      {rows.map((r) => (
        <View key={`${r.place}-${r.name}`} style={[styles.row, r.me && styles.rowMe]}>
          <Text style={styles.rowPlace}>{r.place}</Text>
          <View style={[styles.face, r.me && styles.meFace]}>
            <Text style={[styles.faceText, r.me && styles.meFaceText]}>{r.initial}</Text>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[styles.rowName, r.me && { fontFamily: font.heading }]} numberOfLines={1}>
              {r.name}
              {r.country ? `  ${flagOf(r.country)}` : ''}
            </Text>
            {passedName && r.name === passedName && passedAt ? <Text style={styles.rowNote}>passed you at {timeOf(passedAt)}</Text> : null}
          </View>
          <Text style={[styles.rowTotal, { color: colors.text }]}>{r.total.toLocaleString()}</Text>
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette, mode: string) {
  const ORANGE_DEEP = deepOrange(mode);
  // The Move board is a Move points section (home/sections.tsx): blue, with
  // orange kept for Collect, the streak and who passed you.
  const MOVE = sectionColor('move', mode);
  return StyleSheet.create({
    meFaceText: { color: MOVE },
    meFace: { backgroundColor: withAlpha(MOVE, 0.25) },
    card: { borderRadius: 18, backgroundColor: colors.surface, padding: 14, gap: 12 },
    slim: { paddingVertical: 12 },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    when: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    more: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    placeText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    headline: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    medal: {
      width: 56,
      height: 56,
      borderRadius: 28,
      borderWidth: 3,
      borderColor: MOVE,
      backgroundColor: withAlpha(MOVE, 0.14),
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    medalText: { fontSize: 20, fontFamily: font.heading, color: MOVE },
    big: { fontSize: 17.5, lineHeight: 23, fontFamily: font.heading, color: colors.text },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    collect: { minHeight: 50, borderRadius: 15, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
    collectText: { color: '#ffffff', fontSize: 17, fontFamily: font.heading },
    streak: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    streakText: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    streakBold: { fontFamily: font.headingSemibold, color: ORANGE_DEEP },
    league: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: withAlpha(MOVE, 0.1) },
    leagueText: { flex: 1, fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    passed: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: withAlpha(ORANGE, 0.14), borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
    passedText: { flex: 1, fontSize: 13.5, color: colors.text },
    gapRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
    gapText: { flex: 1, fontSize: 16, fontFamily: font.heading, color: colors.text },
    bar: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4, backgroundColor: MOVE },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
    rowMe: { backgroundColor: withAlpha(MOVE, 0.12), borderColor: withAlpha(MOVE, 0.55) },
    rowPlace: { width: 24, fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    face: { width: 28, height: 28, borderRadius: 14, backgroundColor: withAlpha(colors.accent, 0.2), alignItems: 'center', justifyContent: 'center' },
    faceText: { fontSize: 13, fontFamily: font.heading, color: colors.accentActive },
    rowName: { fontSize: 14.5, fontFamily: font.headingSemibold, color: colors.text },
    rowNote: { fontSize: 11.5, fontFamily: font.headingSemibold, color: ORANGE_DEEP },
    rowTotal: { fontSize: 13.5, fontFamily: font.headingSemibold, fontVariant: ['tabular-nums'] },
  });
}
