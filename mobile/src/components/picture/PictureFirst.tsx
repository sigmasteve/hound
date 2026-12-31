import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CaretDownIcon, CaretRightIcon, CheckIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from '../Text';
import { useTheme } from '../../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../../theme/tokens';
import { ordinal } from '../../challenges/lanesApi';

// Picture first (Steve, Dec 2026: "All the challenge pages have WAY too many
// words, it's difficult to know where to look at and it's scary or too much
// for some"; option B of the "Challenge pages: far fewer words" row on
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Every game card on a
// challenge's page is built from these:
//
// - GameHero: your place big ("5th of 300") and your score, then today as a
//   picture (its children, usually TodayPips).
// - TodayPips: today's tries as circles (rounds, overs, runs) or boxes
//   (frames, holes, balls): done, ready (lit), locked; the first locked one
//   says only what's left to open it ("1,200 to go").
// - RulesFold: the rules and perks, folded into one "How it works ›" line.
// - AroundYou: a board's top 3 and the people either side of you, with
//   "See all" to open the rest.
//
// The name, the sponsor, the prizes and the Move points note are the page's
// (once each, in its header and the medal row), so a card never repeats
// them, and its one action is pinned (usePinnedAction).

export function GameHero({
  place,
  tied,
  of,
  score,
  unit = 'pts',
  empty,
  label,
  right,
  children,
}: {
  // Your place on the board, null before you're on it.
  place: number | null | undefined;
  tied?: boolean;
  of?: number | null;
  // Your score, already formatted ("1,234"), or null for none yet.
  score?: string | null;
  unit?: string;
  // What shows instead of a place before you're on the board.
  empty?: string;
  // The small caps over the picture ("TODAY’S ROUNDS").
  label?: string;
  // Beside the label: a short note ("next at 400 to go").
  right?: string | null;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        {place ? (
          <>
            <Text style={styles.place} accessibilityLabel={`${tied ? 'tied ' : ''}${ordinal(place)}${of ? ` of ${of}` : ''}`}>
              {tied ? 'T' : ''}
              {ordinal(place)}
            </Text>
            {!!of && <Text style={styles.of}>of {of.toLocaleString()}</Text>}
          </>
        ) : (
          <Text style={styles.emptyPlace}>{empty ?? 'Not on the board yet'}</Text>
        )}
        {score != null && (
          <View style={styles.scoreBox}>
            <Text style={styles.score}>{score}</Text>
            {!!unit && <Text style={styles.unit}>{unit}</Text>}
          </View>
        )}
      </View>
      {(!!label || !!right) && (
        <View style={styles.labelRow}>
          {!!label && <Text style={styles.label}>{label}</Text>}
          {!!right && <Text style={styles.right}>{right}</Text>}
        </View>
      )}
      {children}
    </View>
  );
}

export type Pip = {
  state: 'done' | 'ready' | 'lock' | 'off';
  // In a box, or under a circle: a score, a mark ("X", "9/"), a word.
  mark?: string;
  // A ready circle's own picture (the game's icon); else a dot.
  icon?: React.ReactNode;
};

// Today's tries. 'circles' for a few (up to 5), 'boxes' for many (up to 18).
// `toGo` labels the first locked one ("1,200 to go").
export function TodayPips({ pips, kind = 'circles', toGo }: { pips: Pip[]; kind?: 'circles' | 'boxes'; toGo?: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const firstLock = pips.findIndex((p) => p.state === 'lock');
  if (kind === 'boxes') {
    return (
      <View style={styles.boxes}>
        {pips.map((p, i) => (
          <View
            key={i}
            style={[styles.box, p.state === 'done' && styles.boxDone, p.state === 'ready' && styles.boxReady, (p.state === 'lock' || p.state === 'off') && styles.boxLock]}
            accessibilityLabel={`${i + 1}: ${p.state === 'done' ? (p.mark ?? 'done') : p.state === 'ready' ? 'ready' : p.state === 'lock' ? 'locked' : 'not yet'}`}
          >
            {p.state === 'lock' ? (
              <LockSimpleIcon size={13} color={withAlpha(colors.text, 0.4)} weight="bold" />
            ) : p.state === 'done' ? (
              <Text style={styles.boxMark} numberOfLines={1}>
                {p.mark ?? '✓'}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.circles}>
      {pips.map((p, i) => (
        <View key={i} style={styles.circleCol}>
          <View
            style={[styles.circle, p.state === 'done' && styles.circleDone, p.state === 'ready' && styles.circleReady, (p.state === 'lock' || p.state === 'off') && styles.circleLock]}
          >
            {p.state === 'done' ? (
              <CheckIcon size={20} color="#fff" weight="bold" />
            ) : p.state === 'ready' ? (
              (p.icon ?? <View style={styles.readyDot} />)
            ) : p.state === 'lock' ? (
              <LockSimpleIcon size={16} color={withAlpha(colors.text, 0.45)} weight="bold" />
            ) : null}
          </View>
          <Text style={[styles.circleLabel, p.state === 'ready' && { color: colors.text }]} numberOfLines={1}>
            {p.state === 'done' ? (p.mark ?? 'Done') : p.state === 'ready' ? (p.mark ?? 'Ready') : i === firstLock && toGo ? toGo : (p.mark ?? '')}
          </Text>
        </View>
      ))}
    </View>
  );
}

// The rules, folded: one line until it's tapped.
export function RulesFold({ label = 'How it works', children }: { label?: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} style={styles.foldRow} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.foldLabel}>{label}</Text>
        {open ? <CaretDownIcon size={13} color={colors.accentActive} weight="bold" /> : <CaretRightIcon size={13} color={colors.accentActive} weight="bold" />}
      </Pressable>
      {open && (typeof children === 'string' ? <Text style={styles.foldText}>{children}</Text> : children)}
    </View>
  );
}

// A board: the top 3, then you and the one either side, with "See all" for
// the rest. `rows` in board order; `me` your row when it isn't among them.
export function AroundYou<T>({
  rows,
  me,
  isMe,
  keyOf,
  render,
  top = 3,
  each = 1,
  onSeeAll,
  showSeeAll,
}: {
  rows: T[];
  me?: T | null;
  isMe: (r: T) => boolean;
  keyOf: (r: T) => string;
  render: (r: T) => React.ReactNode;
  top?: number;
  each?: number;
  // The caller shows everyone its own way (with tabs): See all hands it over.
  onSeeAll?: () => void;
  // Offer See all even when everyone already shows (its tabs are worth a tap).
  showSeeAll?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [all, setAll] = useState(false);
  const list = me && !rows.some(isMe) ? [...rows, me] : rows;
  const meAt = list.findIndex(isMe);
  // Short enough already, or you're near the top: the first few, no gap.
  const keep = new Set<number>();
  for (let i = 0; i < Math.min(top, list.length); i++) keep.add(i);
  if (meAt >= 0) for (let i = Math.max(0, meAt - each); i <= Math.min(list.length - 1, meAt + each); i++) keep.add(i);
  const shown = all || list.length <= keep.size + 1 ? list.map((_, i) => i) : [...keep].sort((a, b) => a - b);
  const hidden = list.length - shown.length;
  return (
    <View style={{ gap: 6 }}>
      {shown.map((i, n) => (
        <React.Fragment key={keyOf(list[i])}>
          {n > 0 && i > shown[n - 1] + 1 && <Text style={styles.gap}>···</Text>}
          {render(list[i])}
        </React.Fragment>
      ))}
      {(showSeeAll || ((hidden > 0 || all) && list.length > keep.size + 1)) && (
        <Pressable onPress={() => (onSeeAll ? onSeeAll() : setAll((a) => !a))} hitSlop={8} accessibilityRole="button">
          <Text style={styles.seeAll}>{all ? 'Show less' : `See all ${list.length}`}</Text>
        </Pressable>
      )}
    </View>
  );
}

// The prizes as three medals in one line ("① 500 ② 300 ③ 200 Bones  All ›").
export function MedalRow({ prizes, unit, onAll }: { prizes: number[]; unit: string; onAll?: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const tints = [colors.gold, colors.silver, colors.bronze];
  return (
    <View style={styles.medals}>
      {prizes.slice(0, 3).map((v, i) =>
        v > 0 ? (
          <View key={i} style={styles.medal} accessibilityLabel={`${ordinal(i + 1)}: ${v.toLocaleString()} ${unit}`}>
            <View style={[styles.medalDot, { backgroundColor: tints[i] }]}>
              <Text style={styles.medalN}>{i + 1}</Text>
            </View>
            <Text style={styles.medalV}>{v.toLocaleString()}</Text>
          </View>
        ) : null,
      )}
      <Text style={styles.medalUnit}>{unit}</Text>
      {onAll && (
        <Pressable onPress={onAll} hitSlop={10} accessibilityRole="button" accessibilityLabel="All prizes" style={{ marginLeft: 'auto' }}>
          <Text style={styles.seeAll}>All ›</Text>
        </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    hero: { gap: 10 },
    heroTop: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
    place: { fontFamily: font.heading, fontSize: 40, lineHeight: 44, letterSpacing: -1, color: colors.text },
    of: { fontSize: 15, color: withAlpha(colors.text, 0.6), paddingBottom: 5 },
    emptyPlace: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text, paddingBottom: 2, flexShrink: 1 },
    scoreBox: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingBottom: 4 },
    score: { fontFamily: font.heading, fontSize: 19, color: colors.text },
    unit: { fontSize: 12, color: withAlpha(colors.text, 0.6), paddingBottom: 2 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { fontSize: 11, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), flex: 1 },
    right: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    circles: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start' },
    circleCol: { alignItems: 'center', gap: 5, minWidth: 64 },
    circle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
    circleDone: { backgroundColor: '#2fa36b' },
    circleReady: { backgroundColor: '#f08a24', borderWidth: 4, borderColor: withAlpha('#f08a24', 0.35) },
    circleLock: { backgroundColor: withAlpha(colors.text, 0.06), borderWidth: 2, borderStyle: 'dashed', borderColor: withAlpha(colors.text, 0.22) },
    readyDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' },
    circleLabel: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.65) },
    boxes: { flexDirection: 'row', gap: 4 },
    box: { flex: 1, height: 32, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    boxDone: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.22) },
    boxReady: { backgroundColor: '#f08a24' },
    boxLock: { backgroundColor: withAlpha(colors.text, 0.06), borderWidth: 1.5, borderStyle: 'dashed', borderColor: withAlpha(colors.text, 0.2) },
    boxMark: { fontSize: 12, fontFamily: font.heading, color: colors.text },
    foldRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
    foldLabel: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    foldText: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    gap: { textAlign: 'center', fontSize: 14, color: withAlpha(colors.text, 0.35), marginVertical: -4 },
    seeAll: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    medals: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    medal: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    medalDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    medalN: { fontSize: 12, fontFamily: font.heading, color: '#fff' },
    medalV: { fontSize: 14, fontFamily: font.heading, color: colors.text },
    medalUnit: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
  });
}
