import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import Svg, { Circle } from 'react-native-svg';
import { ArrowUpIcon, CheckCircleIcon, MedalIcon, PencilSimpleIcon, TrophyIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { Card } from './Card';
import { AroundYou, RulesFold } from './picture/PictureFirst';
import { flagOf } from '../regional/countries';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { toUnit, unitLong, useDistanceUnit } from '../units/distance';
import { milesText } from '../challenges/handMilesApi';
import { joinGlobalChallenge } from '../challenges/globalChallenges';
import {
  dayDate,
  daysBetween,
  dayKey,
  finishDayAtPace,
  ladderMarks,
  getExtendedState,
  monthsOf,
  pickExtendedGoal,
  shortPoints,
  monthTarget,
  paceToday,
  perDayToGo,
  seenExtendedFinish,
  seenExtendedMarks,
  markBonesOf,
  setMyExtendedGoal,
  type ExtendedRow,
  type ExtendedState,
} from '../challenges/extendedApi';

// Extended distance (0423; mock-ups Yr3 and Yr5): you against your own goal,
// with a tick where the pace is today, so ahead or behind needs no reading;
// a bar a month against its share; everyone against their own goal; the
// finish once, over the page. MilesCard below keeps Add miles and the
// workouts. In the person's unit; stored in miles.

const DASHES = [0, 1, 2, 3];
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export function ExtendedDistanceCard({
  challengeId,
  refreshKey,
  onState,
  canJoin = false,
  onJoined,
  onPerson,
  personActions,
  friendIds,
  country,
}: {
  challengeId: string;
  // The page's own Leaderboard steps aside for this list (Steve, Dec 2026: one
  // board under the goal line), so a row still opens its cheers and nudge.
  onPerson?: (userId: string) => void;
  personActions?: (userId: string, name: string) => React.ReactNode;
  // See all's tabs (Steve, Dec 2026: "clicking See all, should be able to
  // showcase the countries and friends"): your friends, and your country once
  // 5 of the players are in it (challenge_country_board), as the old board had.
  friendIds?: Set<string>;
  country?: { code: string; name: string; members: Set<string> } | null;
  refreshKey?: number;
  // A Global you're not in yet: the goal pick and Join on the card (YM2).
  canJoin?: boolean;
  onJoined?: () => void;
  // Whether it's Extended distance (so MilesCard leaves the goals to it).
  onState?: (extended: boolean) => void;
}) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const u = useDistanceUnit();
  const [s, setS] = useState<ExtendedState | null>(null);
  const [seeAll, setSeeAll] = useState(false);
  const [scope, setScope] = useState<'all' | 'friends' | 'country'>('all');
  // 0534: a points year (steps + Move points), not miles.
  const pts = s?.unit === 'points';
  const n = (mi: number) => (pts ? Math.round(mi) : Math.round(toUnit(mi, u))).toLocaleString();
  const d1 = (mi: number) => (pts ? Math.round(mi).toLocaleString() : milesText(Math.round(toUnit(mi, u) * 10) / 10));
  const [pickErr, setPickErr] = useState<string | null>(null);
  const [moment, setMoment] = useState(false);
  // New badges on the ladder (0538), all of them in one moment.
  const [markMoment, setMarkMoment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<ShareContent | null>(null);
  // The goal picked before joining (YM2). Every hook stays above the
  // early return below: a hook after it crashed the not-joined page.
  const [want, setWant] = useState<number | null>(null);
  // The goal rows, opened from the slim goal line once you've joined.
  const [changing, setChanging] = useState(false);

  const load = useCallback(() => {
    getExtendedState(challengeId).then((x) => {
      setS(x);
      onState?.(!!x);
      if (x?.finished && !x.finished.seen) setMoment(true);
      else if (x?.marksNew.length) setMarkMoment(true);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId]);
  useEffect(load, [load, refreshKey]);

  if (!s) return null;
  const goal = s.myGoal ?? s.goal;
  const pace = paceToday(s);
  const ahead = s.myTotal - pace;
  const pct = goal > 0 ? Math.min(1, s.myTotal / goal) : 0;
  const pacePct = goal > 0 ? Math.min(1, pace / goal) : 0;
  const done = !!s.finished;
  const finishAt = finishDayAtPace(s);
  const months = monthsOf(s);
  const byMonth = new Map(s.byMonth.map((m) => [m.month, m.mi]));
  const thisMonth = s.today.slice(0, 7);
  const pastMonths = months.filter((m) => m < thisMonth && (!s.myFirst || m >= s.myFirst.slice(0, 7)));
  const onPaceMonths = pastMonths.filter((m) => (byMonth.get(m) ?? 0) >= monthTarget(s, m) * 0.999).length;
  // A little headroom, so a 31-day month's share isn't on the box's top edge.
  const maxBar = Math.max(1, ...months.map((m) => Math.max(byMonth.get(m) ?? 0, monthTarget(s, m)))) * 1.1;
  const unit = pts ? (s.counts === 'move' ? 'Move points' : 'steps') : unitLong(undefined, u);
  // In a points year the short unit is the long one ("Move points").
  const uu = pts ? unit : u;
  // The ladder (YM4): fixed marks (points, or miles shown in your unit), the
  // goal last; the server's badges are the same marks (0538).
  const markText = (m: number) => (pts ? shortPoints(m) : `${n(m)} ${u}`);
  const boardRow = (r: ExtendedRow) => {
    const p = r.goal > 0 ? Math.min(1, r.total / r.goal) : 0;
    const tick = r.goal > 0 ? Math.min(1, r.pace / r.goal) : 0;
    const good = r.done || r.total >= r.pace;
    const row = (
      <View style={styles.person}>
        <View style={styles.nameCell}>
          <Text style={[styles.nameText, r.me && { color: colors.accentActive }]} numberOfLines={1}>
            {r.me ? 'You' : r.name}
          </Text>
          {/* 0544: a raise is bright for everyone; a lowered goal only a
              small, quiet pencil (Steve: "not to stigmatize"). */}
          {s.changes[r.userId]?.dir === 'up' ? (
            <View style={[styles.upMark, { backgroundColor: withAlpha(colors.green, 0.18) }]} accessibilityLabel="Raised their goal">
              <ArrowUpIcon size={11} color={colors.green} weight="bold" />
            </View>
          ) : s.changes[r.userId]?.dir === 'adjusted' ? (
            <View accessibilityLabel="Adjusted their goal">
              <PencilSimpleIcon size={11} color={withAlpha(colors.text, 0.4)} />
            </View>
          ) : null}
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${p * 100}%`, backgroundColor: good ? colors.green : colors.accent }]} />
          {!r.done && <View style={[styles.tick, { left: `${tick * 100}%`, backgroundColor: colors.text }]} />}
        </View>
        {/* The goal on every row: the list ranks by share of each
            one's own goal, so 9,000 of 1M sits above 14,241 of 4M. */}
        <View style={styles.score}>
          {r.done ? (
            <CheckCircleIcon size={15} color={colors.green} weight="fill" />
          ) : (
            <Text style={styles.miles} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {n(r.total)}
            </Text>
          )}
          <Text style={styles.ofGoal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            of {pts ? shortPoints(r.goal) : n(r.goal)}
          </Text>
        </View>
      </View>
    );
    if (r.me || !onPerson) return row;
    return (
      <View>
        <Pressable onPress={() => onPerson(r.userId)} accessibilityRole="button" accessibilityLabel={r.name}>
          {row}
        </Pressable>
        {personActions?.(r.userId, r.name)}
      </View>
    );
  };
  const scopes: ('all' | 'friends' | 'country')[] = [
    'all',
    // Friends always (Steve, Dec 2026: friends and countries "super important
    // ... as a part of each thing"), even before a friend has joined.
    ...(friendIds ? ['friends' as const] : []),
    ...(country ? ['country' as const] : []),
  ];
  const scopedRows =
    scope === 'friends' && friendIds
      ? s.board.filter((r) => r.me || friendIds.has(r.userId))
      : scope === 'country' && country
        ? s.board.filter((r) => country.members.has(r.userId))
        : s.board;
  const marks = ladderMarks(goal, pts);
  const nextStop = marks.find((m) => s.myTotal < m) ?? null;
  const nextMarkD = nextStop;
  const nextStopAt = (() => {
    if (!nextStop || !s.myFirst || s.myTotal <= 0 || s.myTotal >= goal) return null;
    const perDay = s.myTotal / Math.max(1, daysBetween(s.myFirst, s.today) + 1);
    const d = dayDate(s.today);
    d.setDate(d.getDate() + Math.ceil((nextStop - s.myTotal) / perDay));
    const k = dayKey(d);
    return k <= s.lastDay ? k : null;
  })();
  // Ticks round the ring: each mark, leaving out ones too close to the last
  // drawn (10K and 25K of 4M would be a smudge at the top).
  const ringMarks = (() => {
    const out: number[] = [];
    const top = marks[marks.length - 1] ?? 1;
    for (const m of marks.slice(0, -1)) {
      const f = m / Math.max(1, top);
      if (f - (out[out.length - 1] ?? 0) >= 0.03) out.push(f);
    }
    return out;
  })();
  // The goal you picked, for the whole challenge (a late joiner's is scaled).
  const share = s.myFirst ? (daysBetween(s.myFirst, s.lastDay) + 1) / Math.max(1, s.days) : 1;
  const pickedFull = s.myGoal ? s.myGoal / Math.max(0.0001, share) : s.goal;
  const choices = s.goalChoices;
  const picked = choices.reduce((a, g) => (Math.abs(g - pickedFull) < Math.abs(a - pickedFull) ? g : a), choices[0]);
  const myDays = s.myFirst ? daysBetween(s.myFirst, s.lastDay) + 1 : s.days;
  const lastLabel = dayDate(s.lastDay).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  // The ladder (YM4), compact so the board stays in view: the marks around
  // where you are, the next one lit, the goal last. A mark passed is ticked;
  // a badge earned for it (0538) is lit gold.
  const ladderRow = (gD: number, tD: number, title: string) => {
    const ms = ladderMarks(gD, pts);
    if (ms.length < 2) return null;
    const ni = ms.findIndex((m) => tD < m);
    const next = ni < 0 ? ms.length : ni;
    const from = Math.max(0, next - 1);
    const shown = ms.slice(from, Math.min(ms.length - 1, from + 4));
    const more = ms.length - 1 - (from + shown.length);
    const pill = (m: number, key: string, goalPill = false) => {
      const passed = tD >= m;
      // Lit gold once the badge is yours; before the server has it, a tick.
      const earned = passed && !!s.earned?.includes(m);
      const isNext = !passed && m === ms[next];
      return (
        <View
          key={key}
          style={[
            styles.mark,
            earned && { backgroundColor: withAlpha(colors.amber, 0.18), borderColor: colors.amber },
            passed && !earned && { backgroundColor: withAlpha(colors.green, 0.14), borderColor: 'transparent' },
            isNext && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) },
            goalPill && !passed && !isNext && { borderColor: withAlpha(colors.amber, 0.6) },
          ]}
        >
          {earned && <MedalIcon size={12} color={colors.amber} weight="fill" />}
          {passed && !earned && <CheckCircleIcon size={11} color={colors.green} weight="fill" />}
          {goalPill && !passed && <TrophyIcon size={11} color={colors.amber} weight="fill" />}
          <Text style={[styles.markText, (isNext || passed) && { color: colors.text }]}>{markText(m)}</Text>
        </View>
      );
    };
    return (
      <View style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>{title}</Text>
          {ni >= 0 && tD > 0 && (
            <Text style={styles.small}>
              {d1(ms[ni] - tD)} to {markText(ms[ni])}
              {markBonesOf(s, ms[ni], pts) > 0 ? ` · +${markBonesOf(s, ms[ni], pts)} Bones` : ''}
            </Text>
          )}
        </View>
        <View style={styles.marks}>
          {shown.map((m) => pill(m, String(m)))}
          {more > 0 && <Text style={styles.small}>+{more}</Text>}
          {pill(ms[ms.length - 1], 'goal', true)}
        </View>
      </View>
    );
  };
  const pickPoints = async (g: number) => {
    setBusy(true);
    setPickErr(null);
    try {
      const x = await pickExtendedGoal(challengeId, g);
      if (x) setS(x);
      setChanging(false);
    } catch (e) {
      setPickErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // YM2: pick a goal, then Join; the pick is saved right after joining.
  const joinWith = async (g: number) => {
    setBusy(true);
    setPickErr(null);
    try {
      await joinGlobalChallenge(challengeId);
      const x = await pickExtendedGoal(challengeId, g).catch(() => null);
      if (x) setS(x);
      else load();
      onJoined?.();
    } catch (e) {
      setPickErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pickGoal = async (full: boolean) => {
    setBusy(true);
    try {
      const x = await setMyExtendedGoal(challengeId, full);
      if (x) setS(x);
    } finally {
      setBusy(false);
    }
  };
  const closeMarks = () => {
    setMarkMoment(false);
    void seenExtendedMarks(challengeId);
  };
  const closeMoment = () => {
    setMoment(false);
    void seenExtendedFinish(challengeId);
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      {s.joined && (
        <View style={styles.hero}>
          <Ring pct={pct} pacePct={done ? null : pacePct} color={colors.green} track={withAlpha(colors.text, 0.1)} tick={colors.text} marks={ringMarks} stopTick={withAlpha(colors.text, 0.35)} stopDone={colors.surface}>
            <Text style={[styles.big, pts && s.myTotal >= 1_000_000 && { fontSize: 20 }]}>{n(s.myTotal)}</Text>
            <Text style={styles.small}>
              of {pts ? shortPoints(goal) : n(goal)} {pts ? '' : u}
            </Text>
          </Ring>
          <View style={{ flex: 1, gap: 4 }}>
            {done ? (
              <>
                <Text style={[styles.status, { color: colors.green }]}>Goal reached!</Text>
                <Text style={styles.note}>
                  {dayDate(s.finished!.on).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}. Every {pts ? 'point' : u === 'km' ? 'kilometre' : 'mile'} after still counts for everyone.
                </Text>
              </>
            ) : s.day <= 0 ? (
              <>
                <Text style={styles.status}>Starts {dayDate(s.startDay).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
                <Text style={styles.note}>
                  {d1(goal / Math.max(1, s.days))} {uu} a day gets you there.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.note}>Pace today {n(pace)}</Text>
                <Text style={[styles.status, { color: ahead >= 0 ? colors.green : colors.amber }]}>
                  {ahead >= 0 ? `+${n(ahead)} ${pts ? '' : `${u} `}ahead` : `${n(-ahead)} ${pts ? '' : `${u} `}behind`}
                </Text>
                {nextMarkD != null && nextStop != null && nextStop < goal ? (
                  <Text style={styles.note}>
                    Next badge {markText(nextMarkD)}
                    {nextStopAt ? ` around ${dayDate(nextStopAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at your pace` : ''}
                  </Text>
                ) : finishAt && (
                  <Text style={styles.note}>
                    {finishAt <= s.lastDay
                      ? `Finish by ${dayDate(finishAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at your pace`
                      : `${d1(perDayToGo(s))} ${uu} a day finishes by ${lastLabel}`}
                  </Text>
                )}
              </>
            )}
          </View>
        </View>
      )}

      {pts && !s.joined && canJoin && !s.ended && (() => {
        const chosen = want ?? (choices.includes(s.goal) ? s.goal : choices[1]);
        return (
          <View style={styles.pick}>
            <Text style={styles.pickTitle}>Pick your goal for {dayDate(s.startDay).getFullYear()}</Text>
            <Text style={styles.small}>
              {s.counts === 'move' ? 'Steps and every workout count. ' : 'Your steps count. '}Pick in your first week; then it's set for a month, and you can change it after that.
            </Text>
            <View style={styles.pickList}>
              {choices.map((g) => (
                <GoalRow
                  key={g}
                  styles={styles}
                  colors={colors}
                  goal={g}
                  amount={g}
                  perDay={Math.round(g / Math.max(1, s.days))}
                  on={chosen === g}
                  disabled={busy}
                  onPress={() => setWant(g)}
                />
              ))}
            </View>
            {s.day > 1 && <Text style={styles.small}>Joining now, your goal is scaled to the days left.</Text>}
            {ladderRow(chosen, 0, 'BADGES ON THE WAY')}
            <Pressable
              disabled={busy}
              onPress={() => void joinWith(chosen)}
              style={[styles.joinBtn, { backgroundColor: colors.accent, opacity: busy ? 0.6 : 1 }]}
              accessibilityRole="button"
            >
              <Text style={styles.joinText}>Join with {shortPoints(chosen)}</Text>
            </Pressable>
            {pickErr && <Text style={[styles.small, { color: colors.amber }]}>{pickErr}</Text>}
          </View>
        );
      })()}

      {pts && s.joined && !done && (s.canPick && (changing || !s.goalPicked) ? (
        <View style={styles.pick}>
          <View style={styles.rowBetween}>
          <Text style={styles.label}>
            {s.pickPhase === 'change'
              ? 'CHANGE YOUR GOAL'
              : `PICK YOUR GOAL${s.pickUntil ? ` · BY ${dayDate(s.pickUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase()}` : ''}`}
          </Text>
            {/* Joined on the default with no pick yet (Steve, Dec 2026: Join on
                Try this skipped the four choices): open until one is tapped. */}
            {s.goalPicked && (
              <Pressable onPress={() => setChanging(false)} hitSlop={10} accessibilityRole="button">
                <Text style={styles.goalLineLink}>Done</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.pickList}>
            {choices.map((g) => {
              const mine = Math.round(g * share);
              return (
                <GoalRow
                  key={g}
                  styles={styles}
                  colors={colors}
                  goal={g}
                  amount={mine}
                  perDay={Math.round(mine / Math.max(1, myDays))}
                  on={s.goalPicked && picked === g}
                  disabled={busy || (s.goalPicked && picked === g)}
                  onPress={() => void pickPoints(g)}
                />
              );
            })}
          </View>
          {s.late && <Text style={styles.small}>You joined later, so each is scaled to your days ({myDays} of {s.days}).</Text>}
          {s.pickPhase === 'start' && s.repickFrom && (
            <Text style={styles.small}>
              Then it's set until {dayDate(s.repickFrom).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, when you can change it.
            </Text>
          )}
          {pickErr && <Text style={[styles.small, { color: colors.amber }]}>{pickErr}</Text>}
        </View>
      ) : (
        // Picked: one slim line, so the board stays in view (Steve, Dec 2026:
        // "After selection, the rows should either go away and replaced with
        // something small - because seeing the leaderboard is also important").
        <Pressable
          disabled={!s.canPick}
          onPress={() => setChanging(true)}
          style={styles.goalLine}
          accessibilityRole="button"
          accessibilityLabel={`Your goal ${goal.toLocaleString()}, about ${moveTime(goal / Math.max(1, myDays))} a day`}
        >
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.goalLineText}>
              Your goal <Text style={styles.goalLineBold}>{shortPoints(goal)}</Text> · {moveTime(goal / Math.max(1, myDays))} a day
            </Text>
            {s.myChange?.prevFull != null && (
              <Text style={styles.small}>
                {s.myChange.dir === 'up' ? 'Raised' : 'Adjusted'} from {shortPoints(s.myChange.prevFull)}
              </Text>
            )}
            {s.canPick && s.pickPhase === 'start' && s.pickUntil && (
              <Text style={styles.small}>You can change it until {dayDate(s.pickUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
            )}
          </View>
          {s.canPick && <Text style={styles.goalLineLink}>Change ›</Text>}
        </Pressable>
      ))}

      {!pts && s.joined && s.late && !done && s.fullShare != null && (
        <View style={styles.goalRow}>
          <Text style={[styles.note, { flex: 1 }]}>
            You joined on day {Math.max(1, (s.myFirst ? Math.round((dayDate(s.myFirst).getTime() - dayDate(s.startDay).getTime()) / 86_400_000) : 0) + 1)}, so your goal is{' '}
            {s.ownGoal ? `the rest of it: ${n(s.fullShare)} ${u}` : `the whole ${n(s.goal)} ${u}`}.
          </Text>
          <Pressable disabled={busy} onPress={() => void pickGoal(s.ownGoal)} style={styles.chip} accessibilityRole="button">
            <Text style={styles.chipText}>{s.ownGoal ? `Take on ${n(s.goal)}` : `Make it ${n(s.fullShare)}`}</Text>
          </Pressable>
        </View>
      )}

      {s.people > 1 && (
        // A goal each: no group total (Steve, Dec 2026: "Why does it say
        // 'Move points TOGETHER'?"), only how many are on pace.
        <Text style={styles.small}>
          {s.onPace} of {s.people} on pace{s.finishers > 0 ? ` · ${s.finishers} finished` : ''}
        </Text>
      )}

      {s.board.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>LEADERBOARD · TO EACH ONE’S GOAL</Text>
          {s.cheers.slice(0, 2).map((c) => (
            <View key={c.userId} style={[styles.cheer, { backgroundColor: withAlpha(colors.green, 0.12) }]}>
              <ArrowUpIcon size={14} color={colors.green} weight="bold" />
              <Text style={styles.cheerText} numberOfLines={1}>
                <Text style={{ fontFamily: font.headingSemibold }}>{c.name === 'You' ? 'You' : c.name}</Text> raised the goal to{' '}
                {shortPoints(c.full)} 🎉
              </Text>
            </View>
          ))}
          {seeAll && (
            <View style={styles.scopes}>
              {scopes.map((sc) => (
                <Pressable
                  key={sc}
                  onPress={() => setScope(sc)}
                  style={[styles.scopeChip, scope === sc && styles.scopeChipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: scope === sc }}
                >
                  <Text style={[styles.scopeText, scope === sc && styles.scopeTextOn]}>
                    {sc === 'all' ? 'Everyone' : sc === 'friends' ? 'Friends' : `${flagOf(country?.code ?? '')} ${country?.name ?? ''}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {seeAll ? (
            <>
              {scopedRows.map((r) => <React.Fragment key={r.userId}>{boardRow(r)}</React.Fragment>)}
              {scope === 'friends' && scopedRows.every((r) => r.me) && (
                <Text style={styles.small}>None of your friends are in yet.</Text>
              )}
              <Pressable onPress={() => { setSeeAll(false); setScope('all'); }} hitSlop={8} accessibilityRole="button">
                <Text style={styles.seeLess}>Show less</Text>
              </Pressable>
            </>
          ) : (
          <AroundYou<ExtendedRow>
            rows={s.board}
            isMe={(r) => r.me}
            keyOf={(r) => r.userId}
            top={2}
            each={1}
            onSeeAll={() => setSeeAll(true)}
            showSeeAll={s.board.length >= 2}
            render={(r) => boardRow(r)}
          />
          )}
        </View>
      )}

      {s.joined && !done && ladderRow(goal, s.myTotal, 'BADGES')}

      {s.joined && !done && s.day > 0 && (
        <View style={styles.tiles}>
          <Tile styles={styles} value={d1(perDayToGo(s))} label={pts ? 'a day to go' : `${u} a day to go`} />
          {pastMonths.length > 0 && <Tile styles={styles} value={`${onPaceMonths} of ${pastMonths.length}`} label="months on pace" />}
          <Tile styles={styles} value={n(Math.max(0, goal - s.myTotal))} label={pts ? 'left' : `${u} left`} />
        </View>
      )}

      {s.joined && months.length > 1 && (
        <View style={{ gap: 6 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>EACH MONTH</Text>
            <Text style={styles.small}>– – its share</Text>
          </View>
          <View style={styles.bars}>
            {months.map((m) => {
              const mi = byMonth.get(m) ?? 0;
              const t = monthTarget(s, m);
              const past = m < thisMonth;
              const color = m > thisMonth ? withAlpha(colors.text, 0.08) : mi >= t * 0.999 && t > 0 ? colors.green : past ? withAlpha(colors.accent, 0.55) : withAlpha(colors.accent, 0.35);
              return (
                <View key={m} style={styles.barCol}>
                  <View style={styles.barBox}>
                    {t > 0 && (
                      <View style={[styles.target, { bottom: `${(t / maxBar) * 100}%` }]}>
                        {DASHES.map((d) => (
                          <View key={d} style={styles.dash} />
                        ))}
                      </View>
                    )}
                    <View style={[styles.bar, { height: `${Math.max(mi > 0 ? 4 : 2, (mi / maxBar) * 100)}%`, backgroundColor: color }]} />
                  </View>
                  <Text style={[styles.month, m === thisMonth && { fontFamily: font.headingSemibold, color: colors.text }]}>
                    {MONTHS[Number(m.slice(5, 7)) - 1]}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <RulesFold>
        {pts
          ? `Everyone has their own goal and the time to the last day, ${lastLabel}. ${
              s.counts === 'move' ? 'Your steps count, and every workout adds its Move points. ' : ''
            }The black tick is where the pace is today: your goal spread evenly over your days. The marks round the ring are the badges on the way: 10K, 25K, 50K and 100K, then every 250K. Pick 1, 2, 3 or 4 million in your first week; it's set for a month after you start, then you can change it. Someone who joins later gets it scaled to the days left. Reaching your goal is the Distance Finisher badge${
              s.finished?.bones ? ` and ${s.finished.bones} Bones` : ' and Bones'
            }, and on the 1st of each month Hound tells you how last month went.`
          : `Everyone has their own goal and the time to the last day, ${lastLabel}. The black tick is where the pace is today: your goal spread evenly over your days. Badges on the way: 10, 25, 50 and 100, then every 250. Someone who joins later gets the ${unit} left in the time left, or can take on the whole goal. Reaching your goal is the Distance Finisher badge${
              s.finished?.bones ? ` and ${s.finished.bones} Bones` : ' and Bones'
            }, and on the 1st of each month Hound tells you how last month went.`}
      </RulesFold>

      <Modal visible={moment} transparent animationType="fade" onRequestClose={closeMoment}>
        <View style={styles.scrim}>
          <View style={styles.moment}>
            <Text style={styles.momentDay}>{s.finished ? dayDate(s.finished.on).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase() : ''}</Text>
            <Text style={styles.momentBig}>{n(s.finished?.goal ?? goal)}</Text>
            <Text style={styles.momentLine}>
              {pts ? `You reached ${n(s.finished?.goal ?? goal)} ${unit} in ${s.name}` : `You covered ${n(s.finished?.goal ?? goal)} ${unit} in ${s.name}`}
            </Text>
            <View style={styles.medalRow}>
              <View style={styles.medal}>
                <TrophyIcon size={26} color="#5a3d00" weight="fill" />
              </View>
              <View>
                <Text style={styles.medalName}>Distance Finisher</Text>
                <Text style={styles.medalSub}>{s.finished?.bones ? `Badge · and ${s.finished.bones} Bones` : 'Badge'}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
              <Pressable
                style={[styles.momentBtn, { backgroundColor: '#b3a9f3' }]}
                onPress={() =>
                  setCard({
                    kind: 'moment',
                    eyebrow: 'DISTANCE FINISHER',
                    emoji: '🏆',
                    title: `${n(s.finished?.goal ?? goal)} ${unit}`,
                    sub: s.name,
                    stats: s.finished?.bones ? [{ v: `+${s.finished.bones.toLocaleString()}`, l: 'Bones', color: '#e0b84f' }] : [],
                    celebrate: true,
                    line: pts ? `I reached ${n(s.finished?.goal ?? goal)} ${unit} in ${s.name} on Hound!` : `I covered ${n(s.finished?.goal ?? goal)} ${unit} in ${s.name} on Hound!`,
                  })
                }
                accessibilityRole="button"
              >
                <Text style={[styles.momentBtnText, { color: '#161826' }]}>Share</Text>
              </Pressable>
              <Pressable style={[styles.momentBtn, { backgroundColor: 'rgba(255,255,255,0.14)' }]} onPress={closeMoment} accessibilityRole="button">
                <Text style={styles.momentBtnText}>Keep going</Text>
              </Pressable>
            </View>
          </View>
        </View>
        {card && <ShareSheet content={card} onClose={() => setCard(null)} />}
      </Modal>
      <Modal visible={markMoment && !moment} transparent animationType="fade" onRequestClose={closeMarks}>
        <View style={styles.scrim}>
          <View style={styles.moment}>
            <Text style={styles.momentDay}>{s.marksNew.length > 1 ? `${s.marksNew.length} NEW BADGES` : 'NEW BADGE'}</Text>
            <Text style={styles.momentBig}>{markText(s.marksNew[s.marksNew.length - 1]?.mark ?? 0)}</Text>
            <Text style={styles.momentLine}>
              You passed {markText(s.marksNew[s.marksNew.length - 1]?.mark ?? 0)}{pts ? ` ${unit}` : ''} in {s.name}
            </Text>
            <View style={[styles.marks, { justifyContent: 'center' }]}>
              {s.marksNew.map((x) => (
                <View key={x.mark} style={[styles.mark, { borderColor: '#e0b84f', backgroundColor: 'rgba(224,184,79,0.18)' }]}>
                  <MedalIcon size={12} color="#e0b84f" weight="fill" />
                  <Text style={[styles.markText, { color: '#fff' }]}>{markText(x.mark)}</Text>
                </View>
              ))}
            </View>
            {s.marksNew.some((x) => x.bones > 0) && (
              <Text style={[styles.medalName, { color: '#e0b84f' }]}>+{s.marksNew.reduce((a, x) => a + x.bones, 0).toLocaleString()} Bones</Text>
            )}
            {nextMarkD != null && <Text style={styles.medalSub}>Next: {markText(nextMarkD)}</Text>}
            <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
              <Pressable
                style={[styles.momentBtn, { backgroundColor: '#b3a9f3' }]}
                onPress={() => {
                  const top = s.marksNew[s.marksNew.length - 1]?.mark ?? 0;
                  setCard({
                    kind: 'moment',
                    eyebrow: 'NEW BADGE',
                    emoji: '🏅',
                    title: `${markText(top)}${pts ? ` ${unit}` : ''}`,
                    sub: s.name,
                    stats: [],
                    celebrate: true,
                    line: `I passed ${markText(top)}${pts ? ` ${unit}` : ''} in ${s.name} on Hound!`,
                  });
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.momentBtnText, { color: '#161826' }]}>Share</Text>
              </Pressable>
              <Pressable style={[styles.momentBtn, { backgroundColor: 'rgba(255,255,255,0.14)' }]} onPress={closeMarks} accessibilityRole="button">
                <Text style={styles.momentBtnText}>Keep going</Text>
              </Pressable>
            </View>
          </View>
        </View>
        {card && <ShareSheet content={card} onClose={() => setCard(null)} />}
      </Modal>
    </Card>
  );
}

// One goal as a whole row (YM2; Steve, Dec 2026: "Entire row, explaining
// what the options are is amazing"): the number, what it takes, and a day's worth.
const GOAL_WORDS: Record<number, string> = {
  1000000: 'An easy walk most days',
  2000000: 'A good walk every day',
  3000000: 'A walk plus a workout most days',
  4000000: 'A big walk and a workout every day',
};
// A day's Move points as time moving (Steve, Dec 2026: "new users won't
// understand 5,479/day"): a brisk walk is about 100 a minute (board_walk).
function moveTime(perDay: number): string {
  const min = Math.max(5, Math.round(perDay / 100 / 5) * 5);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
function roundDay(perDay: number): string {
  return (Math.round(perDay / 100) * 100).toLocaleString();
}
function GoalRow({
  styles,
  colors,
  goal,
  amount,
  perDay,
  on,
  disabled,
  onPress,
}: {
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  goal: number;
  amount: number;
  perDay: number;
  on: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const words = GOAL_WORDS[goal];
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[styles.goalPick, on && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12) }]}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, checked: on }}
      accessibilityLabel={`${amount.toLocaleString()}${words ? `, ${words}` : ''}, about ${moveTime(perDay)} of moving a day`}
    >
      <View style={[styles.radio, on && { borderColor: colors.accent }]}>{on && <View style={[styles.radioDot, { backgroundColor: colors.accent }]} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.goalBig, on && { color: colors.accentActive }]}>{amount.toLocaleString()}</Text>
        {words && <Text style={styles.pickSmall}>{words}</Text>}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.goalDay, { color: colors.accentActive }]}>{moveTime(perDay)} a day</Text>
        <Text style={styles.pickSmall}>{roundDay(perDay)} Move points</Text>
      </View>
    </Pressable>
  );
}

function Tile({ styles, value, label }: { styles: ReturnType<typeof makeStyles>; value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

// The ring to your goal, with the pace's tick.
function Ring({
  pct,
  pacePct,
  color,
  track,
  tick,
  marks = [],
  stopTick,
  stopDone,
  children,
}: {
  pct: number;
  pacePct: number | null;
  color: string;
  track: string;
  tick: string;
  // The ladder's marks round the ring, as shares of the goal.
  marks?: number[];
  stopTick?: string;
  stopDone?: string;
  children: React.ReactNode;
}) {
  const size = 118;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
        {marks.map((at, i) => {
          return (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={at <= pct ? (stopDone ?? '#fff') : (stopTick ?? track)}
              strokeWidth={stroke}
              strokeDasharray={`2 ${c}`}
              strokeDashoffset={-c * at}
            />
          );
        })}
        {pacePct != null && (
          <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tick} strokeWidth={stroke + 5} strokeDasharray={`2.5 ${c}`} strokeDashoffset={-c * pacePct} />
        )}
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    big: { fontFamily: font.headingSemibold, fontSize: 24, color: colors.text },
    small: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    status: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    tiles: { flexDirection: 'row', gap: 6 },
    tile: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    tileValue: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    tileLabel: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    goalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.08) },
    chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: withAlpha(colors.accent, 0.18) },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    label: { fontSize: 11.5, fontFamily: font.headingSemibold, letterSpacing: 0.5, color: withAlpha(colors.text, 0.6) },
    bars: { flexDirection: 'row', gap: 3 },
    barCol: { flex: 1, alignItems: 'center', gap: 3 },
    barBox: { height: 80, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
    bar: { width: '70%', borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
    // Drawn as small solid dashes: a one-sided dashed border on a view with no
    // height doesn't draw on an iPhone at some heights (the 30-day months).
    target: { position: 'absolute', left: 1, right: 1, height: 1.5, flexDirection: 'row', justifyContent: 'space-between' },
    dash: { width: '22%', height: 1.5, backgroundColor: withAlpha(colors.text, 0.4) },
    month: { fontSize: 10, color: withAlpha(colors.text, 0.55) },
    joinBtn: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 2 },
    joinText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
    pick: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.06) },
    pickRow: { flexDirection: 'row', gap: 6 },
    pickList: { gap: 8 },
    pickTitle: { fontSize: 17, fontFamily: font.headingSemibold, color: colors.text },
    goalLine: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.08) },
    goalLineText: { fontSize: 14, color: withAlpha(colors.text, 0.75) },
    goalLineBold: { fontFamily: font.headingSemibold, color: colors.text },
    goalLineLink: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent, flexShrink: 0 },
    marks: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    mark: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.18) },
    markText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    goalPick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 2, borderColor: withAlpha(colors.text, 0.12), backgroundColor: colors.surface },
    radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: withAlpha(colors.text, 0.3), alignItems: 'center', justifyContent: 'center' },
    radioDot: { width: 10, height: 10, borderRadius: 5 },
    goalBig: { fontSize: 17, fontFamily: font.headingSemibold, color: colors.text },
    goalDay: { fontSize: 13, fontFamily: font.headingSemibold },
    pickChip: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 2, borderColor: withAlpha(colors.text, 0.12), alignItems: 'center', justifyContent: 'center', paddingVertical: 6, backgroundColor: colors.surface },
    pickBig: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text },
    pickSmall: { fontSize: 10.5, color: withAlpha(colors.text, 0.6) },
    person: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    nameCell: { width: '32%', flexDirection: 'row', alignItems: 'center', gap: 4 },
    nameText: { flexShrink: 1, fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    upMark: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    cheer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 },
    cheerText: { flex: 1, fontSize: 13, color: colors.text },
    track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08) },
    fill: { height: '100%', borderRadius: 4 },
    tick: { position: 'absolute', top: -3, width: 2, height: 13, borderRadius: 1, marginLeft: -1 },
    score: { width: 64, alignItems: 'flex-end' },
    scopes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    scopeChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    scopeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    scopeText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    scopeTextOn: { color: '#fff' },
    seeLess: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    miles: { textAlign: 'right', fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    ofGoal: { textAlign: 'right', fontSize: 11, color: withAlpha(colors.text, 0.6) },
    scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
    moment: { width: '100%', maxWidth: 360, borderRadius: 20, padding: 22, backgroundColor: '#1f1b3d', alignItems: 'center', gap: 10 },
    momentDay: { fontSize: 11, letterSpacing: 1, color: 'rgba(255,255,255,0.7)', fontFamily: font.headingSemibold },
    momentBig: { fontSize: 52, fontFamily: font.headingSemibold, color: '#c9c0fa', letterSpacing: -1 },
    momentLine: { fontSize: 16, fontFamily: font.headingSemibold, color: '#fff', textAlign: 'center' },
    medalRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    medal: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#e3b64a', alignItems: 'center', justifyContent: 'center' },
    medalName: { fontSize: 14, fontFamily: font.headingSemibold, color: '#fff' },
    medalSub: { fontSize: 12, color: 'rgba(255,255,255,0.75)' },
    momentBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
    momentBtnText: { fontSize: 14, fontFamily: font.headingSemibold, color: '#fff' },
  });
}
