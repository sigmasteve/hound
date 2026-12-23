import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BarbellIcon,
  CalendarBlankIcon,
  FireIcon,
  GlobeHemisphereWestIcon,
  LightningIcon,
  PathIcon,
  ShareNetworkIcon,
  SneakerMoveIcon,
  StarIcon,
  TimerIcon,
  TrophyIcon,
  XIcon,
} from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { color as C, font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import { HoundArt } from '../kennel/HoundArt';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { YardScene, type YardHound } from '../kennel/YardArt';
import { getYard, type Yard } from '../kennel/yardApi';
import { getGarden, plantStage } from '../garden/garden';
import { localDayKey } from '../water/water';
import { HAS_3D } from '../health/nativeBuild';
import { useAuth } from '../auth/AuthContext';
import { useTodayView } from '../yard3d/todayView';
import { outfitOf } from '../yard3d/outfit';
import { houndLookOf } from '../fetchTrail/houndLook';
import type { GardenPlot3D } from '../yard3d/garden3d';
import type { YardStill3DProps } from './YardStill3D';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { fmtDist, toUnit, unitShort } from '../units/distance';
import { ShareCard, shareText, type ShareContent } from '../share/ShareCard';
import { CARD_HEIGHT, CARD_WIDTH, shareCardImage } from '../share/shareImage';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import { friendCodeUrl } from '../friends/types';
import { useHealthProvider } from '../health/HealthContext';
import { syncYearRecapHealth } from './healthSync';
import {
  EARTH_MI,
  STEPS_PER_MILE,
  getMyYearRecap,
  noteYearRecap,
  short,
  type YearRecap,
} from './yearRecapApi';

// 2026 in Hound (0453; Rc2-Rc5 on the design canvas): four pages you tap
// through like a story. You moved, You played, You and your hound (with
// everyone on Hound together), Your card. Tap the right of the screen for the
// next page, the left for the one before.

export type YearRecapFrom = 'popup' | 'box' | 'card' | 'push';

const PAGES = ['You moved', 'You played', 'You and', 'Your card'] as const;
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// The site's store link with a campaign (site/store-links.js), so a share
// that brings someone in shows up in the stores' reports.
const SITE = 'https://houndchallenge.net/get?c=year-recap';

// The card's picture (Steve, Dec 2026; SP1-SP4 on the design canvas), in his
// order: "Yard 3D/Yard2D, Alfie2D/Alfie 3D last". The yard shows only your own
// things (Steve: "I like the yard picture showing only individual things"):
// your house, garden, trophies, bowl and hound, by day. Never the Move Board's
// place, a friend's dog or their pawprints, the rivalry flag or a Global.
type Picture = 'yard3d' | 'yard2d' | 'hound' | 'hound3d';
const PICTURES: Picture[] = ['yard3d', 'yard2d', 'hound', 'hound3d'];
const PIC_W = 304;
const PIC_H = 190;

// The 3D stills, loaded only on a 3D build (three is a lazy require).
let Still3D: React.ComponentType<YardStill3DProps> | null = null;

type StatKey = 'move' | 'miles' | 'games' | 'fasting' | 'best' | 'fetch' | 'friends' | 'days';

function title(r: YearRecap): string {
  if (r.firstYear && r.daysIn < 63) {
    const weeks = Math.max(1, Math.round(r.daysIn / 7));
    return `Your first ${weeks} ${weeks === 1 ? 'week' : 'weeks'} in Hound`;
  }
  return `${r.year} in Hound`;
}

// What the numbers cover: through yesterday, or the whole year once it's over.
function throughText(r: YearRecap): string | null {
  if (!r.through) return null;
  if (r.through.endsWith('-12-31')) return `All of ${r.year}`;
  return `Through ${dayText(r.through)}`;
}

function dayText(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function hoursText(min: number): string {
  return min >= 120 ? `${Math.round(min / 60)} h` : `${min} min`;
}

function gameName(kind: string): string {
  return CHALLENGE_TYPES.find((t) => t.id === kind)?.name ?? kind;
}

// Every stat that can go on the card, in the order the chips show them;
// only the ones you have.
// On the card, a number under a million is written in full (85,827, not 86K).
function cardNum(n: number): string {
  return n >= 1e6 ? short(n) : Math.round(n).toLocaleString();
}

function cardStats(r: YearRecap): { key: StatKey; v: string; l: string }[] {
  const out: { key: StatKey; v: string; l: string }[] = [];
  if (r.total > 0) out.push({ key: 'move', v: cardNum(r.total), l: 'Move points' });
  if (r.miles > 0) out.push({ key: 'miles', v: fmtDist(r.miles, { whole: true }), l: 'on foot' });
  if (r.games > 0) out.push({ key: 'games', v: String(r.games), l: r.gold > 0 ? `games · ${r.gold} ${r.gold === 1 ? 'win' : 'wins'}` : 'games played' });
  if (r.fasting) out.push({ key: 'fasting', v: `${r.fasting.hours.toLocaleString()} h`, l: 'fasted' });
  if (r.bestDay) out.push({ key: 'best', v: cardNum(r.bestDay.total), l: `best day · ${dayText(r.bestDay.day)}` });
  if (r.fetch) out.push({ key: 'fetch', v: cardNum(r.fetch.best), l: 'Fetch Trail best' });
  if (r.friends > 0) out.push({ key: 'friends', v: String(r.friends), l: r.friends === 1 ? 'friend on Hound' : 'friends on Hound' });
  if (r.activeDays > 0) out.push({ key: 'days', v: String(r.activeDays), l: 'days I moved' });
  return out;
}

export function YearRecapScreen({ from, onClose }: { from: YearRecapFrom; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const [r, setR] = useState<YearRecap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<StatKey[] | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);
  const noted = useRef(0);
  const health = useHealthProvider();
  const { user } = useAuth();
  const todayView = useTodayView(user?.id);
  const [yard, setYard] = useState<Yard | null>(null);
  const [garden, setGarden] = useState<(GardenPlot3D | null)[] | null>(null);
  // Each 3D still: undefined while it's drawn, null if this phone couldn't.
  const [stills, setStills] = useState<{ yard3d?: string | null; hound3d?: string | null }>(HAS_3D ? {} : { yard3d: null, hound3d: null });
  const [pic, setPic] = useState<Picture | null>(null);
  // The yard and garden reads answered (either way), so a still has your house.
  const [tried, setTried] = useState(0);

  useEffect(() => {
    noteYearRecap(`open_${from}`);
    let cancelled = false;
    getMyYearRecap()
      .then((x) => !cancelled && setR(x))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Try again in a moment.'));
    // Health's full days and workout steps (0476): read again once they've gone.
    syncYearRecapHealth(health)
      .then((sent) => (sent && !cancelled ? getMyYearRecap() : null))
      .then((x) => {
        if (x && !cancelled) setR(x);
      })
      .catch(() => {});
    getKennel()
      .then((k) => !cancelled && setKennel(k))
      .catch(() => {});
    getYard()
      .then((y) => !cancelled && setYard(y))
      .catch(() => {})
      .finally(() => !cancelled && setTried((n) => n + 1));
    getGarden(localDayKey())
      .then((g) => !cancelled && setGarden(g.plots.map((x) => (x ? { seedId: x.seedId, stage: plantStage(x) } : null))))
      .catch(() => {})
      .finally(() => !cancelled && setTried((n) => n + 1));
    supabaseFriendsProvider
      .getMyFriendCode()
      .then((code) => !cancelled && setInviteUrl(friendCodeUrl(code)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [from, health]);

  useEffect(() => {
    if (page + 1 > noted.current) {
      noted.current = page + 1;
      noteYearRecap('page', page + 1);
    }
  }, [page]);

  const stats = useMemo(() => (r ? cardStats(r) : []), [r]);
  const chosen = picked ?? stats.slice(0, 4).map((s) => s.key);
  const share: ShareContent | null = r
    ? {
        kind: 'year',
        year: r.year,
        title: title(r),
        since: r.firstYear && r.joined ? `${r.hound.name} and me, on Hound since ${MONTH_NAMES[Number(r.joined.slice(5, 7)) - 1].slice(0, 3)}` : `${r.hound.name} and me`,
        through: throughText(r),
        stats: stats.filter((s) => chosen.includes(s.key)),
        months: r.months,
        line: `My ${r.year} in Hound${r.through && !r.through.endsWith('-12-31') ? ` (through ${dayText(r.through)})` : ''}: ${stats
          .filter((s) => chosen.includes(s.key))
          .map((s) => `${s.v} ${s.l}`)
          .join(', ')}.`,
      }
    : null;

  // What can go on the card: the 3D ones once drawn (and not on a phone that
  // couldn't), the yard once it's read.
  const ready = (k: Picture): boolean | 'drawing' => {
    if (k === 'hound') return true;
    if (k === 'yard2d') return !!yard && !!kennel;
    const st = stills[k];
    return st === undefined ? (kennel ? 'drawing' : false) : !!st;
  };
  const offered = PICTURES.filter((k) => ready(k) !== false);
  // It starts on the one that matches your Today: the yard as you see it, else your hound.
  const preferred: Picture = todayView.view === 'yard' ? (todayView.look === '2d' ? 'yard2d' : 'yard3d') : 'hound';
  const shown: Picture = pic && ready(pic) === true ? pic : ready(preferred) === true ? preferred : 'hound';
  const houndOf = (k: Kennel): YardHound => ({
    name: k.name,
    rank: rankForLevel(levelProgressForXp(k.xpTotal).level).id,
    mood: 'happy',
    neckId: k.neckId,
    headId: k.headId,
    faceId: k.faceId,
    coatId: k.coatId,
    breedId: k.breedId,
    bodyId: k.bodyId,
    feetId: k.feetId,
    ears: k.ears,
    tail: k.tail,
    markings: k.markings,
  });
  // Your own yard only: no visitors, their pawprints or a friend over.
  const ownYard = yard ? { ...yard, visitors: [], guest: null, pawprints: 0, mine: null } : null;
  const yard2d = (w: number, h: number) =>
    ownYard && kennel ? (
      // pointerEvents none: the Kennel's scene answers taps itself (the hound's
      // "Again! Again!"), which took the tap meant for the picture's button.
      <View pointerEvents="none" style={{ width: w, height: h, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: w > 100 ? 16 : 10 }}>
        <YardScene yard={ownYard} hound={houndOf(kennel)} width={w} animate={false} time="day" season={null} garden={garden} />
      </View>
    ) : null;
  const hero =
    shown === 'yard2d' ? (
      yard2d(PIC_W, PIC_H)
    ) : shown === 'yard3d' || shown === 'hound3d' ? (
      <Image source={{ uri: stills[shown]! }} style={styles.pic} accessibilityLabel={shown === 'yard3d' ? 'Your yard in 3D' : 'Your hound in 3D'} />
    ) : undefined;
  // The 3D stills are drawn once the card page is open and the yard's been read.
  const drawing = HAS_3D && page === 3 && !!kennel && tried >= 2 && (stills.yard3d === undefined || stills.hound3d === undefined);
  if (drawing && !Still3D) Still3D = require('./YardStill3D').YardStill3D as React.ComponentType<YardStill3DProps>;
  const StillView = Still3D;

  const next = () => setPage((p) => Math.min(PAGES.length - 1, p + 1));
  const prev = () => setPage((p) => Math.max(0, p - 1));
  const toggle = (k: StatKey) => {
    const cur = chosen;
    if (cur.includes(k)) setPicked(cur.filter((x) => x !== k));
    else setPicked(cur.length >= 4 ? [...cur.slice(1), k] : [...cur, k]);
  };
  const doShare = async () => {
    if (!share) return;
    setSharing(true);
    try {
      await shareCardImage(cardRef, shareText(share, inviteUrl ?? SITE));
      noteYearRecap('share');
      noteYearRecap(`pic_${shown}`);
    } catch (e) {
      Alert.alert("Couldn't share", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSharing(false);
    }
  };

  const hound = kennel ? (
    <HoundArt
      rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
      mood="happy"
      neckId={kennel.neckId}
      headId={kennel.headId}
      faceId={kennel.faceId}
      coatId={kennel.coatId}
      ears={kennel.ears}
      tail={kennel.tail}
      markings={kennel.markings}
      breedId={kennel.breedId}
      bodyId={kennel.bodyId}
      feetId={kennel.feetId}
      size={92}
      animate={false}
    />
  ) : null;

  const scale = Math.min(1, (height * 0.5) / CARD_HEIGHT, (width - 80) / CARD_WIDTH);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <View style={styles.bars}>
          {PAGES.map((_, i) => (
            <View key={i} style={[styles.bar, { backgroundColor: i <= page ? C.text : withAlpha(C.text, 0.25) }]} />
          ))}
        </View>
        <View style={styles.topRow}>
          <Text style={styles.kicker}>{r ? title(r).toUpperCase() : `${new Date().getFullYear()} IN HOUND`}</Text>
          <Text style={styles.pageName} numberOfLines={1}>
            · {page === 2 && r ? `You and ${r.hound.name}` : PAGES[page]}
          </Text>
          <View style={{ flex: 1 }} />
          <HomeButton size={36} />
          <Pressable onPress={onClose} style={styles.round} accessibilityRole="button" accessibilityLabel="Close">
            <XIcon size={18} color={C.text} />
          </Pressable>
        </View>
        {r && throughText(r) ? <Text style={styles.through}>{throughText(r)}</Text> : null}
      </View>

      {!r ? (
        <View style={styles.center}>
          {error ? (
            <>
              <Text style={styles.big2}>Your year is still wrapping</Text>
              <Text style={styles.sub}>{error}</Text>
            </>
          ) : (
            <ActivityIndicator color={C.accent300} />
          )}
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {page < 3 ? (
            <Pressable style={{ flex: 1 }} onPress={(e) => (e.nativeEvent.locationX < width / 3 ? prev() : next())} accessibilityHint="Tap for the next page">
              <ScrollView contentContainerStyle={styles.page} scrollEnabled={false}>
                {page === 0 && <MovedPage r={r} />}
                {page === 1 && <PlayedPage r={r} />}
                {page === 2 && <HoundPage r={r} hound={hound} />}
              </ScrollView>
            </Pressable>
          ) : (
            <ScrollView contentContainerStyle={[styles.page, { alignItems: 'center' }]}>
              {drawing && StillView && kennel ? (
                <View style={styles.offstage} pointerEvents="none">
                  {(['yard3d', 'hound3d'] as const)
                    .filter((k) => stills[k] === undefined)
                    .map((k) => (
                      <StillView
                        key={k}
                        kind={k === 'yard3d' ? 'yard' : 'hound'}
                        w={PIC_W}
                        h={PIC_H}
                        facts={{ name: kennel.name, look: houndLookOf(kennel), outfit: outfitOf(kennel), house: yard?.spots.house ?? null, garden }}
                        onDone={(uri: string | null) => setStills((x) => ({ ...x, [k]: uri }))}
                      />
                    ))}
                </View>
              ) : null}
              <View
                style={{ width: CARD_WIDTH * scale, height: CARD_HEIGHT * scale, borderRadius: 18, overflow: 'hidden' }}
                accessible
                accessibilityLabel="Preview of the picture you'll share"
              >
                <View
                  style={{
                    position: 'absolute',
                    left: (CARD_WIDTH * scale - CARD_WIDTH) / 2,
                    top: (CARD_HEIGHT * scale - CARD_HEIGHT) / 2,
                    transform: [{ scale }],
                  }}
                >
                  {share && <ShareCard content={share} kennel={kennel} inviteUrl={inviteUrl ?? SITE} cardRef={cardRef} hero={hero} />}
                </View>
              </View>
              {offered.length > 1 ? (
                <>
                  <Text style={[styles.small, { alignSelf: 'flex-start' }]}>Picture</Text>
                  <View style={styles.pics}>
                    {offered.map((k) => {
                      const on = k === shown;
                      const r3 = ready(k);
                      const name = k === 'yard3d' ? 'Yard 3D' : k === 'yard2d' ? 'Yard' : k === 'hound' ? (kennel?.name ?? 'Hound') : `${kennel?.name ?? 'Hound'} 3D`;
                      return (
                        <Pressable
                          key={k}
                          onPress={() => r3 === true && setPic(k)}
                          disabled={r3 !== true}
                          style={styles.picOpt}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on, disabled: r3 !== true }}
                          accessibilityLabel={name}
                        >
                          <View style={[styles.thumb, on && styles.thumbOn]}>
                            {r3 === 'drawing' ? (
                              <ActivityIndicator color={C.accent300} />
                            ) : k === 'yard2d' ? (
                              yard2d(72, 48)
                            ) : k === 'hound' ? (
                              kennel ? (
                                <HoundArt
                                  rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
                                  mood="happy"
                                  neckId={kennel.neckId}
                                  headId={kennel.headId}
                                  faceId={kennel.faceId}
                                  coatId={kennel.coatId}
                                  ears={kennel.ears}
                                  tail={kennel.tail}
                                  markings={kennel.markings}
                                  breedId={kennel.breedId}
                                  bodyId={kennel.bodyId}
                                  feetId={kennel.feetId}
                                  size={36}
                                  animate={false}
                                />
                              ) : null
                            ) : (
                              <Image source={{ uri: stills[k]! }} style={{ width: 72, height: 48 }} />
                            )}
                          </View>
                          <Text style={[styles.picName, on && styles.picNameOn]} numberOfLines={1}>
                            {name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
              <Text style={[styles.small, { alignSelf: 'flex-start' }]}>On your card (pick 4)</Text>
              <View style={styles.chips}>
                {stats.map((s) => {
                  const on = chosen.includes(s.key);
                  return (
                    <Pressable
                      key={s.key}
                      onPress={() => toggle(s.key)}
                      style={[styles.chip, on && styles.chipOn]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={styles.chipText}>{s.l.replace(/ ·.*$/, '').replace(/^./, (c) => c.toUpperCase())}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}
          <View style={styles.bottom}>
            {page < 3 ? (
              <>
                <Pressable onPress={prev} disabled={page === 0} hitSlop={8} accessibilityRole="button" style={{ flex: 1 }}>
                  <Text style={styles.small}>{page === 0 ? 'Tap for the next page ›' : `Tap for ${['your games', r.hound.name, 'your card'][page]} ›`}</Text>
                </Pressable>
                <Pressable onPress={() => setPage(3)} style={styles.softBtn} accessibilityRole="button">
                  <ShareNetworkIcon size={16} color={C.text} />
                  <Text style={styles.softText}>Share</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable onPress={prev} style={[styles.softBtn, { flex: 1, justifyContent: 'center' }]} accessibilityRole="button">
                  <Text style={styles.softText}>Back</Text>
                </Pressable>
                <Pressable
                  onPress={doShare}
                  disabled={sharing || !share || share.stats.length === 0}
                  style={[styles.shareBtn, (sharing || !share?.stats.length) && { opacity: 0.6 }]}
                  accessibilityRole="button"
                >
                  <ShareNetworkIcon size={18} color="#fff" />
                  <Text style={styles.shareText}>{sharing ? 'Sharing…' : 'Share'}</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

function Tile({ Icon, tint = C.accent300, big, small }: { Icon: React.ComponentType<any>; tint?: string; big: string; small: string }) {
  return (
    <View style={styles.tile}>
      <Icon size={18} color={tint} />
      <Text style={styles.tileBig} numberOfLines={1} adjustsFontSizeToFit>
        {big}
      </Text>
      <Text style={styles.tileSmall} numberOfLines={2}>
        {small}
      </Text>
    </View>
  );
}

// Tiles two to a row.
function Tiles({ children }: { children: React.ReactNode }) {
  const list = React.Children.toArray(children).filter(Boolean);
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          {row}
          {row.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ))}
    </View>
  );
}

function MovedPage({ r }: { r: YearRecap }) {
  const max = Math.max(1, ...r.months);
  const top = r.months.indexOf(Math.max(...r.months));
  const joinedMonth = r.joined && r.firstYear ? Number(r.joined.slice(5, 7)) - 1 : -1;
  return (
    <View style={{ gap: 16 }}>
      <Text style={styles.lead}>{r.total > 0 ? 'This year you moved' : 'Your year starts here'}</Text>
      <Text style={styles.huge} numberOfLines={1} adjustsFontSizeToFit>
        {r.total.toLocaleString()}
      </Text>
      <Text style={styles.sub}>
        Move points
        {r.movePts > 0 ? ` · ${short(r.steps)} steps + ${short(r.movePts)} from workouts` : r.steps > 0 ? ' · every step counts' : ''}
      </Text>
      <View style={styles.panel}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={styles.small}>Your months</Text>
          {joinedMonth >= 0 && <Text style={styles.small}>Joined Hound in {MONTH_NAMES[joinedMonth]}</Text>}
        </View>
        <View style={{ flexDirection: 'row', gap: 5, height: 110, alignItems: 'flex-end' }}>
          {r.months.map((m, i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: `${Math.max(4, (m / max) * 100)}%`,
                borderRadius: 5,
                backgroundColor: m <= 0 ? withAlpha(C.text, 0.08) : i === top ? C.gold : C.accent500,
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          {MONTHS.map((m, i) => (
            <Text key={i} style={[styles.month, r.months[i] <= 0 && { color: withAlpha(C.text, 0.35) }]}>
              {m}
            </Text>
          ))}
        </View>
        {r.months[top] > 0 && <Text style={styles.gold}>{MONTH_NAMES[top]} was your biggest month</Text>}
      </View>
      <Tiles>
        {r.bestDay && <Tile Icon={CalendarBlankIcon} big={dayText(r.bestDay.day)} small={`Best day · ${r.bestDay.total.toLocaleString()}`} />}
        {r.miles > 0 && <Tile Icon={SneakerMoveIcon} big={fmtDist(r.miles, { whole: true })} small="walked, run and hiked" />}
        {r.recorded.count > 0 && (
          <Tile Icon={PathIcon} big={String(r.recorded.count)} small={r.recorded.count === 1 ? 'walk or run recorded in Hound' : 'walks and runs recorded in Hound'} />
        )}
        {r.topWorkout && <Tile Icon={LightningIcon} big={r.topWorkout.label} small={`your top workout · ${hoursText(r.topWorkout.minutes)}`} />}
      </Tiles>
    </View>
  );
}

function Medal({ c, n, l }: { c: string; n: number; l: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <View style={[styles.medal, { backgroundColor: n > 0 ? c : withAlpha(C.text, 0.12) }]}>
        <Text style={styles.medalN}>{n}</Text>
      </View>
      <Text style={styles.small}>{l}</Text>
    </View>
  );
}

function PlayedPage({ r }: { r: YearRecap }) {
  const medals = r.gold + r.silver + r.bronze;
  return (
    <View style={{ gap: 16 }}>
      <Text style={styles.lead}>You played</Text>
      <Text style={styles.huge} numberOfLines={1} adjustsFontSizeToFit>
        {r.games} {r.games === 1 ? 'game' : 'games'}
      </Text>
      <Text style={styles.sub}>
        {r.games === 0 ? 'Next year, the games are waiting for you.' : medals > 0 ? `and won a medal in ${medals} of them` : 'with friends and everyone on Hound'}
      </Text>
      {r.games > 0 && (
        <View style={[styles.panel, { flexDirection: 'row' }]}>
          <Medal c={C.gold} n={r.gold} l="1st" />
          <Medal c={C.silver} n={r.silver} l="2nd" />
          <Medal c={C.bronze} n={r.bronze} l="3rd" />
        </View>
      )}
      <Tiles>
        {r.favourite && (
          <Tile Icon={TrophyIcon} big={gameName(r.favourite.kind)} small={`your favourite · ${r.favourite.count} ${r.favourite.count === 1 ? 'game' : 'games'}`} />
        )}
        {r.fetch && <Tile Icon={StarIcon} big={r.fetch.best.toLocaleString()} small={`Fetch Trail best · ${r.fetch.runs} ${r.fetch.runs === 1 ? 'run' : 'runs'}`} />}
      </Tiles>
      {(r.friends > 0 || r.passed > 0) && (
        <View style={[styles.tile, { gap: 10 }]}>
          {r.friends > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flexDirection: 'row', paddingLeft: 8 }}>
                {r.friendFaces.map((n, i) => (
                  <View key={i} style={[styles.face, { backgroundColor: ['#1f7fb8', '#e0559a', '#3a9d5d'][i % 3] }]}>
                    <Text style={styles.faceText}>{n.slice(0, 1).toUpperCase()}</Text>
                  </View>
                ))}
                {r.friends > r.friendFaces.length && (
                  <View style={[styles.face, { backgroundColor: '#4a4570' }]}>
                    <Text style={[styles.faceText, { fontSize: 12 }]}>+{r.friends - r.friendFaces.length}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.body, { flex: 1 }]}>
                <Text style={styles.bodyBold}>
                  {r.friends} {r.friends === 1 ? 'friend' : 'friends'}
                </Text>{' '}
                on Hound with you
              </Text>
            </View>
          )}
          <Text style={styles.body}>
            {r.topFriend && r.topFriend.games > 0 ? (
              <>
                Most games with <Text style={styles.bodyBold}>{r.topFriend.name}</Text>: {r.topFriend.games}.{' '}
              </>
            ) : null}
            {r.passed > 0 ? (
              <>
                You passed <Text style={styles.bodyBold}>{r.passed.toLocaleString()} {r.passed === 1 ? 'person' : 'people'}</Text> on the Move board.
              </>
            ) : null}
          </Text>
        </View>
      )}
    </View>
  );
}

function HoundPage({ r, hound }: { r: YearRecap; hound: React.ReactNode }) {
  const f = r.fasting;
  const rounds = r.together.steps / STEPS_PER_MILE / EARTH_MI;
  const u = unitShort();
  const togetherDist = Math.round(toUnit(r.together.steps / STEPS_PER_MILE));
  return (
    <View style={{ gap: 14 }}>
      {f && (
        <>
          <Text style={styles.lead}>You fasted</Text>
          <Text style={styles.huge2} numberOfLines={1} adjustsFontSizeToFit>
            {f.hours.toLocaleString()} hours
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tile Icon={TimerIcon} tint={C.amber} big={String(f.fasts)} small={f.fasts === 1 ? 'fast finished' : 'fasts finished'} />
            <Tile Icon={TimerIcon} tint={C.amber} big={`${Math.round(f.longest)} h`} small="your longest" />
            {f.bestStreak > 1 && <Tile Icon={FireIcon} tint={C.amber} big={`${f.bestStreak} days`} small="in a row" />}
          </View>
        </>
      )}
      <View style={[styles.tile, styles.houndCard]}>
        <View style={{ width: 96, alignItems: 'center' }}>{hound}</View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.houndTitle}>{r.hound.name} grew up</Text>
          <Text style={styles.body}>
            Level {r.hound.level}
            {r.hound.badges > 0 ? ` · ${r.hound.badges} ${r.hound.badges === 1 ? 'badge' : 'badges'} this year` : ''}
            {r.activeDays > 0 ? ` · ${r.activeDays} days moving together` : ''}
          </Text>
        </View>
      </View>
      {r.together.steps > 0 && (
        <View style={styles.together}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <GlobeHemisphereWestIcon size={16} color="#8fc3ff" />
            <Text style={styles.togetherKicker}>EVERYONE ON HOUND</Text>
          </View>
          <Text style={styles.togetherBig}>
            {short(r.together.steps)} steps together
            {rounds >= 1
              ? `, ${rounds >= 2 ? `${Math.floor(rounds)} times` : 'once'} around the world`
              : `, ${togetherDist.toLocaleString()} ${u}`}
          </Text>
          <Text style={styles.small}>
            {r.together.people > 0 ? `${r.together.people.toLocaleString()} people moving` : ''}
            {r.together.share && r.together.share > 1 ? ` · your share: 1 in every ${r.together.share.toLocaleString()} steps` : ''}
          </Text>
        </View>
      )}
      {!f && r.workouts > 0 && (
        <Tiles>
          <Tile Icon={BarbellIcon} big={String(r.workouts)} small={r.workouts === 1 ? 'workout' : 'workouts'} />
          <Tile Icon={TimerIcon} big={hoursText(r.workoutMin)} small="working out" />
        </Tiles>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#161826' },
  top: { paddingHorizontal: 16, paddingTop: 10, gap: 12 },
  bars: { flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  through: { fontFamily: font.body, fontSize: 12, color: withAlpha(C.text, 0.6), marginTop: -2 },
  kicker: { fontFamily: font.heading, fontSize: 12.5, letterSpacing: 0.6, color: C.accent400 },
  pageName: { fontSize: 13, color: withAlpha(C.text, 0.6), flexShrink: 1 },
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: withAlpha(C.text, 0.1), alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  page: { padding: 20, gap: 14 },
  lead: { fontSize: 16, color: withAlpha(C.text, 0.8) },
  huge: { fontFamily: font.headingSemibold, fontSize: 52, lineHeight: 58, color: C.text, letterSpacing: -1 },
  huge2: { fontFamily: font.headingSemibold, fontSize: 44, lineHeight: 50, color: C.text, letterSpacing: -1 },
  big2: { fontFamily: font.headingSemibold, fontSize: 22, color: C.text, textAlign: 'center' },
  sub: { fontSize: 15, lineHeight: 21, color: withAlpha(C.text, 0.72), marginTop: -6 },
  small: { fontSize: 12.5, color: withAlpha(C.text, 0.62) },
  month: { flex: 1, textAlign: 'center', fontSize: 11, fontFamily: font.heading, color: withAlpha(C.text, 0.75) },
  gold: { fontSize: 13, fontFamily: font.heading, color: C.gold },
  panel: { backgroundColor: withAlpha(C.text, 0.04), borderRadius: 18, padding: 14, gap: 8 },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: withAlpha(C.text, 0.06),
    borderWidth: 1,
    borderColor: withAlpha(C.accent400, 0.18),
    borderRadius: 16,
    padding: 12,
    gap: 4,
  },
  tileBig: { fontFamily: font.headingSemibold, fontSize: 20, color: C.text },
  tileSmall: { fontSize: 12, lineHeight: 16, color: withAlpha(C.text, 0.68) },
  medal: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  medalN: { fontFamily: font.heading, fontSize: 18, color: '#161826' },
  face: { width: 34, height: 34, borderRadius: 17, marginLeft: -8, borderWidth: 2, borderColor: '#161826', alignItems: 'center', justifyContent: 'center' },
  faceText: { fontFamily: font.heading, fontSize: 14, color: '#fff' },
  body: { fontSize: 14, lineHeight: 20, color: withAlpha(C.text, 0.85) },
  bodyBold: { fontFamily: font.heading, color: C.text },
  houndCard: { flex: 0, flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: withAlpha(C.gold, 0.3) },
  houndTitle: { fontFamily: font.heading, fontSize: 17, color: C.text },
  together: { backgroundColor: '#22253a', borderRadius: 18, padding: 14, gap: 6 },
  togetherKicker: { fontFamily: font.heading, fontSize: 12, letterSpacing: 0.6, color: '#8fc3ff' },
  togetherBig: { fontFamily: font.headingSemibold, fontSize: 20, lineHeight: 26, color: C.text },
  pic: { width: PIC_W, height: PIC_H, borderRadius: 16 },
  offstage: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  pics: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  picOpt: { flex: 1, alignItems: 'center', gap: 4 },
  thumb: {
    width: 72,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: withAlpha(C.text, 0.18),
    backgroundColor: withAlpha(C.text, 0.04),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbOn: { borderWidth: 2, borderColor: C.accent300, backgroundColor: withAlpha(C.accent300, 0.18) },
  picName: { fontFamily: font.body, fontSize: 12, color: withAlpha(C.text, 0.6) },
  picNameOn: { fontFamily: font.headingSemibold, color: C.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignSelf: 'stretch' },
  chip: { borderWidth: 1, borderColor: withAlpha(C.accent400, 0.3), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { borderColor: C.accent400, backgroundColor: withAlpha(C.accent400, 0.22) },
  chipText: { fontSize: 13, fontFamily: font.heading, color: C.text },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 6 },
  softBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, backgroundColor: withAlpha(C.text, 0.1), paddingHorizontal: 16, minHeight: 44 },
  softText: { fontFamily: font.heading, fontSize: 14, color: C.text },
  shareBtn: { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 999, backgroundColor: ACT_ORANGE, minHeight: 50 },
  shareText: { fontFamily: font.heading, fontSize: 16, color: '#fff' },
});
