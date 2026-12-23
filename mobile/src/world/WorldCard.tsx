import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { GlobeHemisphereWestIcon, MapTrifoldIcon, TrophyIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { HAS_3D } from '../health/nativeBuild';
import { fmtDist } from '../units/distance';
import { countryName } from '../regional/countries';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { flagOf, packAt } from './geo';
import { WorldMap, MAP_ASPECT, type MapHound } from './WorldMap';
import { getWorldState, noteWorld, noteWorldMoment, type WorldState, type WorldStopState } from './worldApi';

// Walk Around the World on the challenge page (0402; the "Walk Around the
// World" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, Steve: "Build
// both map and globe"): the pack's walk round the world, on a globe in 3D
// (1.3.0, Globe3D behind a lazy require) or the flat map (every phone, and
// Map on 3D ones; kept on the phone), the lap's miles, the next stop, the
// passport, what your miles did, miles by country and the round-the-world
// records (every lap of every world tour, fastest first: a bigger Hound
// goes round faster). A new stop reached shows once, over the page (the
// moment), with the push for a big country from the server.

const VIEW_KEY = 'hound.world.view';
// Long names, short ("United Sta..." didn't fit).
const SHORT: Record<string, string> = { US: 'US', GB: 'UK', AE: 'UAE', KR: 'South Korea', CD: 'DR Congo', CZ: 'Czechia', RU: 'Russia' };
const GOLD = '#f0c24a';
const ORANGE = '#f08a24';
const LILAC = '#a991ff';

type GlobeView = { stops: WorldStopState[]; total: number; reached: string[]; next: string | null };
type Globe3DProps = { w: number; h: number; look: HoundLook; view: () => GlobeView; onDrag?: (active: boolean) => void };
let GlobeComp: React.ComponentType<Globe3DProps> | null = null;
function globe3D(): React.ComponentType<Globe3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!GlobeComp) GlobeComp = require('./Globe3D').Globe3D as React.ComponentType<Globe3DProps>;
  } catch {
    return null;
  }
  return GlobeComp;
}

export function WorldCard({
  challengeId,
  hound,
  onNone,
  refreshKey,
  onScrollLock,
}: {
  challengeId: string;
  // The globe's held: the page stops scrolling till the finger lifts.
  onScrollLock?: (locked: boolean) => void;
  hound: MapHound | null;
  // Not a world tour (or the server doesn't have it yet): the page shows
  // the Distance pool's trail instead.
  onNone: () => void;
  refreshKey?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [s, setS] = useState<WorldState | null>(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState<'globe' | 'map'>(HAS_3D ? 'globe' : 'map');
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [moment, setMoment] = useState<WorldState['moment']>(null);
  const [passport, setPassport] = useState(false);
  const [records, setRecords] = useState(false);
  // A moment shows once a visit, whatever the page reloads.
  const shown = useRef(new Set<string>());
  const spun = useRef(false);
  // While a finger is on the globe the iPhone's swipe back is off, or a
  // spin to the right from near the left edge went back a screen (Steve,
  // Dec 2026, a recording: "It goes to the previous screen a ton").
  const navigation = useNavigation();
  const Globe = view === 'globe' ? globe3D() : null;

  useEffect(() => {
    let off = false;
    getWorldState(challengeId)
      .then((st) => {
        if (off) return;
        if (!st) {
          onNone();
          return;
        }
        setS(st);
        const m = st.moment;
        if (m && !shown.current.has(`${m.lap}:${m.stop}`)) {
          shown.current.add(`${m.lap}:${m.stop}`);
          setMoment(m);
        }
      })
      .catch(() => !off && onNone());
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId, refreshKey]);
  useEffect(() => {
    AsyncStorage.getItem(VIEW_KEY)
      .then((v) => {
        if (v === 'map' || (v === 'globe' && HAS_3D)) setView(v);
      })
      .catch(() => {});
    if (HAS_3D) getKennel().then(setKennel).catch(() => {});
  }, []);
  useEffect(() => {
    if (s) noteWorld(challengeId, Globe ? 'globe' : 'map');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s != null, Globe != null]);

  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  if (!s) return null;

  const stops = s.stops;
  const total = Math.min(s.lapTotal, s.goal);
  const pack = packAt(stops, total);
  const next = stops[Math.min(stops.length - 1, pack.leg + 1)];
  const prev = stops[pack.leg];
  const reached = new Set(stops.filter((x) => x.reachedAt && x.a3).map((x) => x.a3 as string));
  const nextA3 = next && !next.reachedAt ? next.a3 : null;
  const pct = s.goal > 0 ? Math.min(1, total / s.goal) : 0;
  const toNext = Math.max(0, (next?.at ?? 0) - total);
  const perDay = s.total / Math.max(1, s.day);
  const daysToNext = perDay > 0 ? Math.ceil(toNext / perDay) : null;
  const picW = Math.max(0, width);
  const picH = Globe ? Math.round(picW * 0.92) : Math.round(picW * MAP_ASPECT);
  const passportStops = stops.filter((x) => x.no > 0);
  const best = s.records[0] ?? null;
  // This lap's pace, in days for 24,901 miles, once it's under way.
  const lapDays = (Date.now() - new Date(s.lapStartedAt).getTime()) / 86400000;
  const pace = total > s.goal * 0.03 && lapDays > 0.05 ? (lapDays / (total / s.goal)) * (24901 / s.goal) : null;
  const switchView = (v: 'globe' | 'map') => {
    setView(v);
    AsyncStorage.setItem(VIEW_KEY, v).catch(() => {});
  };
  const globeView = (): GlobeView => ({ stops, total, reached: [...reached], next: nextA3 });

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <View onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))} style={{ gap: 2 }}>
        <View style={styles.rowBetween}>
          <Text style={styles.kicker}>
            ROUND THE WORLD{s.lap > 1 ? ` · LAP ${s.lap}` : ''} · {Math.round(pct * 100)}%
          </Text>
          {HAS_3D && (
            <View style={styles.seg}>
              <Pressable onPress={() => switchView('globe')} style={[styles.segBtn, view === 'globe' && styles.segOn]} accessibilityRole="button" accessibilityLabel="Globe">
                <GlobeHemisphereWestIcon size={14} color={view === 'globe' ? '#1b1d29' : colors.text} />
              </Pressable>
              <Pressable onPress={() => switchView('map')} style={[styles.segBtn, view === 'map' && styles.segOn]} accessibilityRole="button" accessibilityLabel="Map">
                <MapTrifoldIcon size={14} color={view === 'map' ? '#1b1d29' : colors.text} />
              </Pressable>
            </View>
          )}
        </View>
        <Text style={styles.big}>
          {fmtDist(total, { whole: true })}
          <Text style={styles.of}> of {fmtDist(s.goal, { whole: true })}</Text>
        </Text>
      </View>

      {picW > 0 && (
        <View style={[styles.pic, { width: picW, height: picH }]}>
          {Globe ? (
            <Globe
              w={picW}
              h={picH}
              look={look}
              view={globeView}
              onDrag={(on) => {
                onScrollLock?.(on);
                navigation.setOptions({ gestureEnabled: !on });
                if (on && !spun.current) {
                  spun.current = true;
                  noteWorld(challengeId, 'spin');
                }
              }}
            />
          ) : (
            <WorldMap width={picW} stops={stops} total={total} reached={reached} next={nextA3} hound={hound} />
          )}
          {Globe && <Text style={styles.spinHint}>Drag to spin</Text>}
        </View>
      )}

      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${pct * 100}%` }]} />
      </View>
      {next && !next.reachedAt && (
        <View style={styles.rowBetween}>
          <Text style={styles.line}>
            {flagOf(next.country)} Next: <Text style={styles.strong}>{next.city}</Text>, {fmtDist(toNext, { whole: true })}
          </Text>
          {daysToNext != null && daysToNext <= 60 && <Text style={styles.small}>{daysToNext <= 1 ? 'about a day' : `about ${daysToNext} days`}</Text>}
        </View>
      )}

      <Pressable
        onPress={() => {
          setPassport(true);
          noteWorld(challengeId, 'passport');
        }}
        style={styles.passport}
        accessibilityRole="button"
        accessibilityLabel="The passport"
      >
        <Text style={styles.kickerSm}>PASSPORT</Text>
        <View style={{ flexDirection: 'row', gap: 3, flex: 1, flexWrap: 'nowrap', overflow: 'hidden' }}>
          {passportStops.map((x) => (
            <Text key={x.no} style={[styles.flag, !x.reachedAt && styles.flagOff]}>
              {flagOf(x.country)}
            </Text>
          ))}
        </View>
        <Text style={styles.link}>›</Text>
      </Pressable>

      {s.mine > 0 && (
        <Text style={styles.note}>
          Your <Text style={styles.strong}>{fmtDist(s.mine, { whole: true })}</Text> helped carry the pack
          {prev && next && !next.reachedAt ? ` from ${prev.city} toward ${next.city}` : ' round the world'}.{' '}
          <Text style={styles.small}>
            {s.walkers.toLocaleString('en-US')} walking{s.myRank ? ` · you're #${s.myRank}` : ''}
          </Text>
        </Text>
      )}

      {s.countries.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.kickerSm}>MILES BY COUNTRY</Text>
          {s.countries.slice(0, 4).map((c, i) => (
            <View key={c.code} style={styles.countryRow}>
              <Text style={{ width: 22 }}>{flagOf(c.code)}</Text>
              <Text style={styles.countryName} numberOfLines={1}>
                {SHORT[c.code] ?? countryName(c.code)}
              </Text>
              <View style={styles.cBar}>
                <View style={[styles.cFill, { width: `${(c.miles / Math.max(1, s.countries[0].miles)) * 100}%`, backgroundColor: [ORANGE, LILAC, '#4f7be0', '#7fd39b'][i] }]} />
              </View>
              <Text style={styles.cMiles}>{fmtDist(c.miles, { whole: true })}</Text>
            </View>
          ))}
          {s.countryCount > 4 && <Text style={styles.small}>+ {s.countryCount - 4} more countries walking</Text>}
        </View>
      )}

      <Pressable onPress={() => setRecords(true)} style={styles.records} accessibilityRole="button" accessibilityLabel="Round-the-world records">
        <TrophyIcon size={18} color={GOLD} weight="fill" />
        <View style={{ flex: 1 }}>
          <Text style={styles.kickerSm}>ROUND-THE-WORLD RECORD</Text>
          <Text style={styles.line}>
            {best ? (
              <>
                <Text style={styles.strong}>{daysText(best.days)}</Text> · {best.walkers.toLocaleString('en-US')} hounds
              </>
            ) : (
              'No lap round yet: be the first'
            )}
          </Text>
          {pace != null && (
            <Text style={styles.small}>
              This lap: on pace for {daysText(pace)}
              {best ? (pace < best.days ? ', faster than the record' : '') : ''}
            </Text>
          )}
        </View>
        <Text style={styles.link}>›</Text>
      </Pressable>

      {moment && (
        <MomentModal
          s={s}
          moment={moment}
          hound={hound}
          onClose={(action) => {
            noteWorldMoment(challengeId, moment.lap, moment.stop, action).catch(() => {});
            setMoment(null);
            if (action === 'stamp') setPassport(true);
          }}
        />
      )}
      {passport && <PassportModal s={s} onClose={() => setPassport(false)} />}
      {records && <RecordsModal s={s} pace={pace} onClose={() => setRecords(false)} />}
    </Card>
  );
}

function daysText(d: number): string {
  if (d < 1) return `${Math.max(1, Math.round(d * 24))} hours`;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} days`;
}

// ── The moment: a new stop reached ──

function MomentModal({
  s,
  moment,
  hound,
  onClose,
}: {
  s: WorldState;
  moment: NonNullable<WorldState['moment']>;
  hound: MapHound | null;
  onClose: (action: 'seen' | 'stamp' | 'share') => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [w, setW] = useState(0);
  const [card, setCard] = useState<ShareContent | null>(null);
  const stop = s.stops.find((x) => x.no === moment.stop);
  if (!stop) return null;
  const home = stop.no === s.stops[s.stops.length - 1].no;
  const reachedCount = s.stops.filter((x) => x.no > 0 && x.no <= stop.no).length;
  const title = home ? 'Round the world! 🌍' : `${flagOf(stop.country)} The pack made it to ${stop.countryName}!`;
  // Hound's picture card (ShareSheet), opened inside this moment.
  const share = () =>
    setCard({
      kind: 'moment',
      eyebrow: 'WALK AROUND THE WORLD',
      emoji: home ? '🌍' : flagOf(stop.country),
      title: home ? 'Round the world!' : `We made it to ${stop.countryName}!`,
      sub: home ? `Lap ${moment.lap}, day ${moment.day}` : `${stop.city} · day ${moment.day}`,
      stats: [
        { v: fmtDist(home ? s.goal : moment.totalMi, { whole: true }), l: 'walked together' },
        ...(s.mine > 0 ? [{ v: fmtDist(s.mine, { whole: true }), l: 'mine' }] : []),
      ],
      celebrate: true,
      line: home
        ? `Our pack walked all the way round the world on Hound: ${fmtDist(s.goal, { whole: true })}${moment.lap > 1 ? `, lap ${moment.lap}` : ''}! 🌍`
        : `Our pack walked to ${stop.city}, ${stop.countryName} on Hound: ${fmtDist(moment.totalMi, { whole: true })} round the world! ${flagOf(stop.country)}`,
    });
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => onClose('seen')}>
      <View style={styles.dim}>
        <View style={styles.momentCard} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
          {w > 0 && (
            <WorldMap
              width={w}
              stops={s.stops}
              total={Math.min(stop.at, s.goal)}
              reached={new Set(s.stops.filter((x) => x.no <= stop.no && x.a3).map((x) => x.a3 as string))}
              next={null}
              hound={hound}
              zoom={home ? null : { at: { lon: stop.lon, lat: stop.lat }, scale: 3.2, highlight: stop.a3 }}
            />
          )}
          <Pressable onPress={() => onClose('seen')} style={styles.close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
            <XIcon size={18} color="#fff" />
          </Pressable>
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={styles.momentKicker}>
              {home ? 'HOME AGAIN' : 'NEW COUNTRY'}
              {moment.lap > 1 ? ` · LAP ${moment.lap}` : ''} · DAY {moment.day}
            </Text>
            <Text style={styles.momentTitle}>{title}</Text>
            <Text style={styles.momentText}>
              {home
                ? `All ${fmtDist(s.goal, { whole: true })}, together. Everyone who walked is a Globetrotter, and the pack sets off again.`
                : `${stop.city} and ${stop.landmark}, ${fmtDist(moment.totalMi, { whole: true })} from New York. That's ${reachedCount} of the ${s.stops.length - 1} stops.`}
            </Text>
            <View style={styles.momentList}>
              {moment.by && (
                <Text style={styles.momentItem}>
                  🐾 {moment.byMe ? 'Your walk' : `${moment.by}'s walk`} took us over the line
                </Text>
              )}
              {moment.fromCountry > 0 && !home && (
                <Text style={styles.momentItem}>
                  {flagOf(stop.country)} {moment.fromCountry.toLocaleString('en-US')} {moment.fromCountry === 1 ? 'hound' : 'hounds'} in {stop.countryName} walked us here
                </Text>
              )}
              {s.mine > 0 && <Text style={styles.momentItem}>⭐ Your {fmtDist(s.mine, { whole: true })} are in it</Text>}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => onClose('stamp')} style={styles.stampBtn} accessibilityRole="button">
                <Text style={styles.stampText}>{home ? 'See the passport' : 'Stamp the passport'}</Text>
              </Pressable>
              <Pressable onPress={share} style={styles.shareBtn} accessibilityRole="button">
                <Text style={styles.shareText}>Share</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
      {card && (
        <ShareSheet
          content={card}
          onClose={() => setCard(null)}
          onShared={() => {
            setCard(null);
            onClose('share');
          }}
        />
      )}
    </Modal>
  );
}

// ── The passport ──

function PassportModal({ s, onClose }: { s: WorldState; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [mine, setMine] = useState(false);
  const stamps = s.stops.filter((x) => x.no > 0 && (!mine || x.mine));
  const got = s.stops.filter((x) => x.no > 0 && x.reachedAt).length;
  const total = Math.min(s.lapTotal, s.goal);
  const rot = [-6, 4, -3, 7, -5, 3, -4, 6, -2, 5];
  const ink = ['#e05b5b', '#4f7be0', '#3f9a6b', '#c99a1a', '#7b6ee0', '#3fb3c7', '#e07a1f'];
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.sheetWrap}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.kickerSm}>THE PACK'S PASSPORT{s.lap > 1 ? ` · LAP ${s.lap}` : ''}</Text>
              <Text style={styles.title}>
                {got} of {s.stops.length - 1} stops
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Pressable onPress={() => setMine((m) => !m)} style={[styles.pill, mine && styles.pillOn]} accessibilityRole="button">
                <Text style={[styles.pillText, mine && { color: '#1b1d29' }]}>Mine · {s.stops.filter((x) => x.mine).length}</Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                <XIcon size={20} color={colors.text} />
              </Pressable>
            </View>
          </View>
          <ScrollView contentContainerStyle={styles.grid}>
            {stamps.map((x, i) =>
              x.reachedAt ? (
                <View key={x.no} style={styles.stampCell}>
                  <View
                    style={[
                      styles.stamp,
                      { borderColor: ink[i % ink.length], transform: [{ rotate: `${rot[x.no % rot.length]}deg` }] },
                      x.no % 2 ? styles.stampRound : null,
                    ]}
                  >
                    <Text style={{ fontSize: 22 }}>{flagOf(x.country)}</Text>
                    <Text style={[styles.stampCity, { color: ink[i % ink.length] }]} numberOfLines={1}>
                      {x.city.toUpperCase()}
                    </Text>
                    <Text style={[styles.stampDay, { color: ink[i % ink.length] }]}>
                      DAY {x.reachedDay} · {fmtDist(x.at, { whole: true }).toUpperCase()}
                    </Text>
                  </View>
                </View>
              ) : (
                <View key={x.no} style={[styles.stampCell, styles.stampEmpty]}>
                  <Text style={{ fontSize: 20, opacity: 0.35 }}>{flagOf(x.country)}</Text>
                  <Text style={styles.emptyCity} numberOfLines={1}>
                    {x.city.toUpperCase()}
                  </Text>
                  <Text style={styles.small}>{fmtDist(Math.max(0, x.at - total), { whole: true })} to go</Text>
                </View>
              ),
            )}
          </ScrollView>
          <Text style={styles.note}>
            🏅 Back home in New York, everyone who walked is a <Text style={styles.strong}>Globetrotter</Text>. Mine is the stamps your miles were part of.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

// ── The records ──

function RecordsModal({ s, pace, onClose }: { s: WorldState; pace: number | null; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.sheetWrap}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kickerSm}>ROUND-THE-WORLD RECORDS</Text>
              <Text style={styles.title}>Fastest laps round the world</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <XIcon size={20} color={colors.text} />
            </Pressable>
          </View>
          <Text style={styles.note}>Every lap of every Walk Around the World, in days for the whole way round. The more hounds walking, the faster the pack goes.</Text>
          {s.records.length === 0 && <Text style={styles.line}>No lap round yet. This one could be the first record.</Text>}
          {s.records.map((r, i) => (
            <View key={`${r.challengeId}${r.lap}`} style={[styles.recRow, r.here && styles.recHere]}>
              <Text style={styles.recPlace}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.line} numberOfLines={1}>
                  {r.name}
                  {r.lap > 1 ? ` · lap ${r.lap}` : ''}
                </Text>
                <Text style={styles.small}>
                  {r.walkers.toLocaleString('en-US')} hounds · {new Date(r.finishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </Text>
              </View>
              <Text style={styles.recDays}>{daysText(r.days)}</Text>
            </View>
          ))}
          {pace != null && (
            <View style={[styles.recRow, styles.recHere]}>
              <Text style={styles.recPlace}>▶</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.line}>This lap, on pace</Text>
                <Text style={styles.small}>{s.walkers.toLocaleString('en-US')} hounds walking</Text>
              </View>
              <Text style={styles.recDays}>{daysText(pace)}</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.7, color: withAlpha(colors.text, 0.6) },
    kickerSm: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.7, color: withAlpha(colors.text, 0.55) },
    big: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    of: { fontSize: 14, fontFamily: font.body, color: withAlpha(colors.text, 0.6) },
    title: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    line: { fontSize: 14, lineHeight: 20, color: colors.text },
    strong: { fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, lineHeight: 19, color: withAlpha(colors.text, 0.8) },
    link: { fontSize: 18, color: colors.accentActive, fontFamily: font.headingSemibold },
    seg: { flexDirection: 'row', backgroundColor: withAlpha(colors.text, 0.08), borderRadius: 999, padding: 2 },
    segBtn: { width: 36, height: 28, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
    segOn: { backgroundColor: GOLD },
    pic: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#070b18' },
    spinHint: { position: 'absolute', top: 8, right: 10, fontSize: 11, color: 'rgba(255,255,255,0.7)' },
    bar: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4, backgroundColor: ORANGE },
    passport: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.text, 0.05),
    },
    flag: { fontSize: 15 },
    flagOff: { opacity: 0.3 },
    countryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    countryName: { width: 84, fontSize: 13, color: colors.text },
    cBar: { flex: 1, height: 7, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.08) },
    cFill: { height: 7, borderRadius: 4 },
    cMiles: { width: 64, textAlign: 'right', fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    records: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: withAlpha(GOLD, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(GOLD, 0.35),
    },
    dim: { flex: 1, backgroundColor: 'rgba(10,11,18,0.72)', justifyContent: 'center', padding: 18 },
    momentCard: { borderRadius: 22, overflow: 'hidden', backgroundColor: '#1f2233', borderWidth: 2, borderColor: GOLD },
    close: { position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
    momentKicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 1, color: GOLD },
    momentTitle: { fontFamily: font.headingSemibold, fontSize: 23, lineHeight: 28, color: '#fff' },
    momentText: { fontSize: 14, lineHeight: 20, color: '#c9cbd8' },
    momentList: { gap: 6, backgroundColor: '#161826', borderRadius: 12, padding: 12 },
    momentItem: { fontSize: 13, lineHeight: 18, color: '#e9e9ed' },
    stampBtn: { flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
    stampText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#1b1d29' },
    shareBtn: { minHeight: 46, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#2a2d40', alignItems: 'center', justifyContent: 'center' },
    shareText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#fff' },
    sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { maxHeight: '88%', backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 34, gap: 12 },
    pill: { paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', borderRadius: 999, backgroundColor: withAlpha(colors.text, 0.08) },
    pillOn: { backgroundColor: GOLD },
    pillText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 6 },
    stampCell: { width: '31.5%', height: 116, borderRadius: 12, backgroundColor: '#f3ead6', alignItems: 'center', justifyContent: 'center' },
    stamp: { width: 96, height: 80, borderWidth: 2.5, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 1 },
    stampRound: { width: 92, height: 92, borderRadius: 46 },
    stampCity: { fontFamily: font.headingSemibold, fontSize: 10, letterSpacing: 0.6, maxWidth: 84 },
    stampDay: { fontSize: 9, fontFamily: font.headingSemibold },
    stampEmpty: { backgroundColor: withAlpha(colors.text, 0.05), borderWidth: 1.5, borderStyle: 'dashed', borderColor: withAlpha(colors.text, 0.2), gap: 3 },
    emptyCity: { fontFamily: font.headingSemibold, fontSize: 10, letterSpacing: 0.6, color: withAlpha(colors.text, 0.5), maxWidth: 90 },
    recRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 10, borderRadius: 12 },
    recHere: { backgroundColor: withAlpha(GOLD, 0.14) },
    recPlace: { width: 22, textAlign: 'center', fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    recDays: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
  });
}
