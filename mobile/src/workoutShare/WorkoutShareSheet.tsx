import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { CheckSquareIcon, CopyIcon, FilmStripIcon, ImageIcon, ShareNetworkIcon, SquareIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { HoundArt } from '../kennel/HoundArt';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { HAS_3D } from '../health/nativeBuild';
import { useHealthProvider } from '../health/HealthContext';
import { RouteMap } from '../record/RouteMap';
import type { Recording } from '../record/recordApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { outfitOf } from '../yard3d/outfit';
import { distNumber, toUnit, unitShort, useDistanceUnit } from '../units/distance';
import { CARD_W, SIZE_H, WorkoutCard } from './WorkoutCard';
import { DEFAULT_METRICS, MAX_METRICS, METRICS, metricValues, runTitle, shownMetrics, togglePick, type MetricKey } from './metrics';
import { getRunWeather, skyByHour, type RunWeather, type Sky } from './weather';
import { flatRoute, trimRoute } from './route';
import { noteWorkoutShare, noteWorkoutVideo, type SharePicture, type ShareSize, type SkyPick } from './workoutShareApi';
import { canMakeVideo } from './houndVideo';
import { VideoOverlay } from './VideoOverlay';
import type { TrackVideo3DProps } from './TrackVideo3D';
import type { TrackStill3DProps } from './TrackStill3D';
import type { StillMode } from './trackScene';

// Sharing a walk, run, hike or ride recorded in Hound (Steve, Dec 2026; WS1-WS6
// on the design canvas, "Build now with my picks"): the card first, then the
// picture (Track, Route, Photo, Sticker), the sky (Auto by the run's time and
// weather, or Dawn / Day / Night), the size, and the four numbers on it. The
// picks are kept on the phone. Video (iPhone 1.4.1 on, where the encoder
// module is there) makes a 15 s story of your hound running the track while
// the miles and the time count up, ending on the card's numbers; with the
// Route picture it runs your own route, trimmed the same way (Steve, Dec
// 2026: "have my Hound run the purple line").

const PREFS_KEY = 'hound.workoutShare.prefs';
// The picture isn't kept: the sheet opens on Stats every time (Steve, Jan 2027:
// "Open on stats"), since who it's for changes each time.
interface Prefs {
  size?: ShareSize;
  metrics?: MetricKey[];
}

const ART_W = CARD_W;
const ART_H = 330;
const CORNER = 110;

// The 3D still for each picture, loaded only on a 3D build.
let Still3D: React.ComponentType<TrackStill3DProps> | null = null;
let Video3D: React.ComponentType<TrackVideo3DProps> | null = null;

type Making = { stage: 'layers'; k: 0 } | { stage: 'frames'; k: number; base: string; end: string };

export function WorkoutShareSheet({ recording: r, onClose }: { recording: Recording; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { height } = useWindowDimensions();
  const health = useHealthProvider();
  const u = useDistanceUnit();
  const cardRef = useRef<View>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [weather, setWeather] = useState<RunWeather | null | undefined>(undefined);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [prefs, setPrefs] = useState<Prefs>({});
  const [skyPick, setSkyPick] = useState<SkyPick>('auto');
  const [photo, setPhoto] = useState<string | null>(null);
  const [picture, setPicture] = useState<SharePicture>('stats');
  // Your hound in the corner of your own photo: off unless you add it.
  const [photoHound, setPhotoHound] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<'share' | 'copy' | null>(null);
  // Each 3D still by what it draws: undefined while drawing, null if this phone couldn't.
  const [stills, setStills] = useState<Record<string, string | null>>({});
  // The video while it's being made, and the two layers drawn over it.
  const [making, setMaking] = useState<Making | null>(null);
  const cancelled = useRef(false);
  const madeFrom = useRef(0);
  const baseRef = useRef<View>(null);
  const endRef = useRef<View>(null);

  useEffect(() => {
    let off = false;
    AsyncStorage.getItem(PREFS_KEY)
      .then((v) => {
        if (!off && v) setPrefs(JSON.parse(v) as Prefs);
      })
      .catch(() => {});
    getKennel()
      .then((k) => !off && setKennel(k))
      .catch(() => {});
    getRunWeather(r)
      .then((w) => !off && setWeather(w))
      .catch(() => !off && setWeather(null));
    health
      .getWeightSeries(365)
      .then((lb) => {
        const last = lb[lb.length - 1];
        if (!off && last > 0) setWeightKg(last * 0.45359237);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [r.id]);

  const savePrefs = (p: Prefs) => {
    setPrefs(p);
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(p)).catch(() => {});
  };

  // The route with its ends near home gone (route.ts); nothing left, no Route
  // picture or video.
  const trimmed = useMemo(() => trimRoute(r.points), [r.points]);
  const hasRoute = trimmed.length >= 2;
  const pictures: SharePicture[] = ['stats', ...(HAS_3D ? (['track'] as const) : []), ...(hasRoute ? (['route'] as const) : []), 'photo', 'sticker'];
  const sticker = picture === 'sticker' || picture === 'numbers';
  const chipOf = (p: SharePicture): SharePicture => (p === 'numbers' ? 'sticker' : p);
  const size: ShareSize = prefs.size ?? 'story';
  const picks = prefs.metrics ?? DEFAULT_METRICS;
  const values = useMemo(() => metricValues(r, { weightKg, weather: weather ?? null, u }), [r, weightKg, weather, u]);
  const shown = shownMetrics(picks, values);

  // The sky: the run's own by the sun (or the clock), unless one was picked.
  const autoSky: Sky = weather?.sky ?? skyByHour(new Date(new Date(r.startedAt).getTime() + (r.minutes * 60000) / 2));
  const sky: Sky = skyPick === 'auto' ? autoSky : skyPick;
  const precip = skyPick === 'auto' ? (weather?.precip ?? null) : null;

  // What the 3D picture needs right now.
  const mode: StillMode | null =
    !HAS_3D || !kennel || picture === 'stats' || picture === 'numbers' || (picture === 'photo' && !photoHound)
      ? null
      : picture === 'track'
        ? 'track'
        : picture === 'route'
          ? 'route'
          : picture === 'sticker'
            ? 'sticker'
            : 'hound';
  const stillKey = mode ? `${mode}|${mode === 'track' || mode === 'route' ? `${sky}|${precip ?? ''}` : ''}` : null;
  const route = useMemo(() => (hasRoute ? flatRoute(trimmed) : []), [trimmed, hasRoute]);
  const lap = ((r.distanceMi * 1609.344) / 400) % 1 || 1;
  if (stillKey && stills[stillKey] === undefined && !Still3D) Still3D = require('./TrackStill3D').TrackStill3D as React.ComponentType<TrackStill3DProps>;
  const StillView = Still3D;
  const still = stillKey ? stills[stillKey] : null;
  const offstage =
    stillKey && mode && kennel && stills[stillKey] === undefined && StillView ? (
      <View style={styles.offstage} pointerEvents="none">
        <StillView
          key={stillKey}
          opts={{ mode, sky, precip, look: houndLookOf(kennel), outfit: outfitOf(kennel), lap, route }}
          w={mode === 'hound' ? CORNER : ART_W}
          h={mode === 'hound' ? CORNER : ART_H}
          onDone={(uri) => setStills((x) => ({ ...x, [stillKey]: uri }))}
        />
      </View>
    ) : null;

  const hound2D = (s: number) =>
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
        size={s}
        animate={false}
      />
    ) : null;

  const drawing = stillKey != null && stills[stillKey] === undefined;
  const art = picture === 'stats' || picture === 'numbers' || (picture === 'photo' && !photoHound) ? null : still ? (
    <Image source={{ uri: still }} style={mode === 'hound' ? { width: CORNER, height: CORNER } : { width: ART_W, height: '100%' }} resizeMode={mode === 'hound' || mode === 'sticker' ? 'contain' : 'cover'} />
  ) : drawing ? null : picture === 'route' ? (
    <View style={{ width: ART_W - 44, alignSelf: 'center' }}>
      <RouteMap points={trimmed} height={size === 'story' ? 300 : size === 'post' ? 180 : 140} drawing finish={hound2D(40)} />
    </View>
  ) : (
    hound2D(picture === 'photo' ? 100 : size === 'story' ? 240 : 150)
  );

  const d = new Date(r.startedAt);
  const dateText = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  const distance = r.distanceMi >= 0.01 ? { v: distNumber(r.distanceMi, u), u: unitShort(u) } : null;
  const card = (
    <WorkoutCard
      cardRef={cardRef}
      size={size}
      picture={picture}
      sky={sky}
      title={runTitle(r.kind, r.startedAt)}
      dateText={dateText}
      distance={distance}
      metrics={shown.map((k) => ({ key: k, value: values[k]! }))}
      art={art}
      photoUri={photo}
    />
  );
  const cardH = SIZE_H[size];
  const scale = Math.min(1, (height * 0.42) / cardH, 280 / CARD_W);

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (!res.canceled && res.assets[0]?.uri) setPhoto(res.assets[0].uri);
    } catch {
      Alert.alert("Couldn't open your photos", 'Try again.');
    }
  };
  const choosePicture = (p: SharePicture) => {
    // Sticker opens on the numbers alone; With track is one more tap.
    setPicture(p === 'sticker' ? 'numbers' : p);
    if (p === 'photo' && !photo) pickPhoto();
  };

  const note = (action: 'share' | 'copy') =>
    noteWorkoutShare({ sessionId: r.id, picture, size, sky: skyPick, shown: sky, weather: precip, metrics: shown, action });

  const share = async () => {
    setBusy('share');
    try {
      if (Platform.OS !== 'web' && cardRef.current && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(cardRef, { format: 'png', result: 'tmpfile', width: CARD_W * 3, height: cardH * 3 });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share' });
      } else {
        await Share.share({ message: `${runTitle(r.kind, r.startedAt)}${distance ? `: ${distance.v} ${distance.u}` : ''} with Hound: Fitness with Friends` });
      }
      note('share');
    } catch (e) {
      Alert.alert("Couldn't share", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };
  // The sticker, see-through, for pasting over a photo or video in a story.
  const copy = async () => {
    setBusy('copy');
    try {
      const b64 = await captureRef(cardRef, { format: 'png', result: 'base64', width: CARD_W * 3, height: cardH * 3 });
      await Clipboard.setImageAsync(b64);
      note('copy');
      Alert.alert('Sticker copied', 'Open your story, add your photo or video, and paste it on top.');
    } catch (e) {
      Alert.alert("Couldn't copy", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };

  // The video: the two see-through layers first, then the frames.
  const videoOk = Platform.OS === 'ios' && HAS_3D && !!kennel && canMakeVideo();
  const unitLabel = u === 'km' ? 'KILOMETERS' : 'MILES';
  const videoMode: StillMode = picture === 'route' && route.length >= 2 ? 'route' : 'track';
  const videoNote = (ok: boolean) =>
    noteWorkoutVideo({ sessionId: r.id, sky: skyPick, shown: sky, weather: precip, metrics: shown, ok, ms: Date.now() - madeFrom.current });
  const makeVideo = () => {
    cancelled.current = false;
    madeFrom.current = Date.now();
    setMaking({ stage: 'layers', k: 0 });
  };
  useEffect(() => {
    if (making?.stage !== 'layers') return;
    let off = false;
    // A beat for the layers to lay out before they're saved.
    const t = setTimeout(async () => {
      try {
        if (!baseRef.current || !endRef.current) throw new Error('No layers.');
        const opt = { format: 'png' as const, result: 'tmpfile' as const, width: 720, height: 1280 };
        const base = await captureRef(baseRef, opt);
        const end = await captureRef(endRef, opt);
        if (off || cancelled.current) return setMaking(null);
        if (!Video3D) Video3D = require('./TrackVideo3D').TrackVideo3D as React.ComponentType<TrackVideo3DProps>;
        setMaking({ stage: 'frames', k: 0, base, end });
      } catch (e) {
        if (off) return;
        setMaking(null);
        videoNote(false);
        Alert.alert("Couldn't make the video", e instanceof Error ? e.message : 'Try again.');
      }
    }, 120);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [making?.stage]);
  const videoDone = async (uri: string | null, error?: string) => {
    setMaking(null);
    if (!uri) {
      if (error) {
        videoNote(false);
        Alert.alert("Couldn't make the video", error);
      }
      return;
    }
    try {
      await Sharing.shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: 'Share your video' });
      videoNote(true);
    } catch (e) {
      Alert.alert("Couldn't share", e instanceof Error ? e.message : 'Try again.');
    }
  };
  const cancelVideo = () => {
    cancelled.current = true;
    setMaking(null);
  };

  const chip = (on: boolean, label: string, onPress: () => void, key: string) => (
    <Pressable key={key} onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
  const PIC_NAME: Record<SharePicture, string> = { stats: 'Stats', track: 'Track', route: 'Route', photo: 'Photo', sticker: 'Sticker', numbers: 'Sticker' };
  const SKY_NAME: Record<Sky, string> = { dawn: 'Dawn', day: 'Day', night: 'Night' };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { maxHeight: height * 0.92 }]}>
          <View
            style={[styles.preview, { width: CARD_W * scale, height: cardH * scale }, sticker && styles.checker]}
            accessible
            accessibilityLabel="Preview of the picture you'll share"
          >
            <View style={{ position: 'absolute', left: (CARD_W * scale - CARD_W) / 2, top: (cardH * scale - cardH) / 2, transform: [{ scale }] }}>{card}</View>
          </View>
          <ScrollView style={{ alignSelf: 'stretch' }} contentContainerStyle={{ gap: 10 }}>
            <View style={styles.row}>{pictures.map((p) => chip(p === chipOf(picture), PIC_NAME[p], () => choosePicture(p), p))}</View>
            {picture === 'photo' ? (
              <View style={styles.row}>
                <Pressable onPress={pickPhoto} style={[styles.link, { marginRight: 8 }]} accessibilityRole="button">
                  <ImageIcon size={16} color={colors.accent} />
                  <Text style={styles.linkText}>{photo ? 'Change the photo' : 'Pick a photo'}</Text>
                </Pressable>
                {kennel ? chip(photoHound, `${kennel.name} in the corner`, () => setPhotoHound((x) => !x), 'corner') : null}
              </View>
            ) : null}
            {sticker ? (
              <View style={styles.row}>
                {chip(picture === 'numbers', 'Numbers', () => setPicture('numbers'), 'numbers')}
                {chip(picture === 'sticker', HAS_3D && kennel ? 'With track' : `With ${kennel?.name ?? 'your hound'}`, () => setPicture('sticker'), 'withtrack')}
              </View>
            ) : null}
            {picture === 'track' || picture === 'route' ? (
              <View style={styles.row}>
                {chip(skyPick === 'auto', `Auto · ${SKY_NAME[autoSky]}${weather?.precip ? ` · ${weather.precip}` : ''}`, () => setSkyPick('auto'), 'auto')}
                {(['dawn', 'day', 'night'] as const).map((s) => chip(skyPick === s, SKY_NAME[s], () => setSkyPick(s), s))}
              </View>
            ) : null}
            <View style={styles.row}>
              {(['story', 'post', 'square'] as const).map((s) => chip(s === size, s === 'story' ? 'Story' : s === 'post' ? 'Post' : 'Square', () => savePrefs({ ...prefs, size: s }), s))}
            </View>
            <Pressable onPress={() => setChoosing((x) => !x)} style={styles.link} accessibilityRole="button">
              <Text style={styles.label}>
                On the card · {shown.length} of {MAX_METRICS}
              </Text>
              <Text style={styles.linkText}>{choosing ? 'Done' : 'Change'}</Text>
            </Pressable>
            {choosing ? (
              <View style={styles.metrics}>
                {METRICS.map((m) => {
                  const has = !!values[m.key];
                  const on = picks.includes(m.key);
                  const full = !on && picks.length >= MAX_METRICS;
                  return (
                    <Pressable
                      key={m.key}
                      disabled={!has || full}
                      onPress={() => savePrefs({ ...prefs, metrics: togglePick(picks, m.key) })}
                      style={[styles.metric, (!has || full) && { opacity: 0.4 }]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on, disabled: !has || full }}
                    >
                      {on ? <CheckSquareIcon size={20} color={colors.accent} weight="fill" /> : <SquareIcon size={20} color={withAlpha(colors.text, 0.5)} />}
                      <Text style={styles.metricName}>{m.name}</Text>
                      <Text style={styles.metricV}>{values[m.key]?.v ?? '–'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.buttons}>
            <Button label="Cancel" variant="ghost" onPress={onClose} />
            {sticker && Platform.OS !== 'web' ? (
              <Button
                label={busy === 'copy' ? 'Copying…' : 'Copy sticker'}
                variant="ghost"
                disabled={busy != null || drawing}
                icon={<CopyIcon size={16} color={colors.accent} />}
                onPress={copy}
              />
            ) : null}
            {videoOk ? (
              <Button
                label={videoMode === 'route' ? 'Route video' : 'Video'}
                variant="ghost"
                disabled={busy != null || making != null}
                icon={<FilmStripIcon size={16} color={colors.accent} />}
                onPress={makeVideo}
              />
            ) : null}
            <Button
              label={busy === 'share' ? 'Sharing…' : 'Share'}
              variant="primary"
              disabled={busy != null || drawing || (picture === 'photo' && !photo)}
              icon={<ShareNetworkIcon size={16} color={colors.accent} />}
              onPress={share}
            />
          </View>
        </View>
        {offstage}
        {making ? (
          <View style={styles.making}>
            <View style={styles.makingCard}>
              <FilmStripIcon size={28} color={colors.accent} />
              <Text style={styles.makingTitle}>Making your video…</Text>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.round(making.k * 100)}%` }]} />
              </View>
              <Text style={styles.label}>{Math.round(making.k * 100)}%</Text>
              <Button label="Cancel" variant="ghost" onPress={cancelVideo} />
            </View>
          </View>
        ) : null}
        {making && kennel ? (
          <View style={styles.offstageLayers} pointerEvents="none">
            <VideoOverlay part="base" viewRef={baseRef} title={runTitle(r.kind, r.startedAt)} dateText={dateText} distance={distance} metrics={[]} />
            <VideoOverlay
              part="end"
              viewRef={endRef}
              title={runTitle(r.kind, r.startedAt)}
              dateText={dateText}
              distance={distance}
              metrics={shown.map((k) => ({ key: k, value: values[k]! }))}
            />
          </View>
        ) : null}
        {making?.stage === 'frames' && kennel && Video3D ? (
          <View style={styles.offstage} pointerEvents="none">
            <Video3D
              opts={{ mode: videoMode, sky, precip, look: houndLookOf(kennel), outfit: outfitOf(kennel), lap, route: videoMode === 'route' ? route : [] }}
              base={making.base}
              end={making.end}
              total={toUnit(r.distanceMi, u)}
              unitLabel={unitLabel}
              seconds={r.minutes * 60}
              statRows={Math.ceil(shown.length / 2)}
              cancelled={cancelled}
              onProgress={(k) => setMaking((m) => (m && m.stage === 'frames' ? { ...m, k } : m))}
              onDone={videoDone}
            />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
    sheet: { alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: colors.surface, alignSelf: 'stretch' },
    preview: { borderRadius: 16, overflow: 'hidden' },
    // A see-through sticker shows on a grey check, like a photo app's.
    checker: { backgroundColor: withAlpha(colors.text, 0.18) },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    chipOn: { backgroundColor: withAlpha(colors.accent, 0.16), borderColor: colors.accent },
    chipText: { fontFamily: font.heading, fontSize: 13, color: withAlpha(colors.text, 0.8) },
    chipTextOn: { color: colors.text },
    link: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'space-between' },
    linkText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.accent },
    label: { fontFamily: font.heading, fontSize: 13, color: withAlpha(colors.text, 0.7) },
    metrics: { gap: 2 },
    metric: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    metricName: { flex: 1, fontFamily: font.body, fontSize: 14, color: colors.text },
    metricV: { fontFamily: font.heading, fontSize: 13, color: withAlpha(colors.text, 0.6) },
    buttons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
    offstage: { position: 'absolute', left: -2000, top: 0, opacity: 0 },
    // Laid out out of sight but drawn (view-shot saves them), not see-through.
    offstageLayers: { position: 'absolute', left: -3000, top: 0 },
    making: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
    makingCard: { alignItems: 'center', gap: 10, padding: 20, borderRadius: 20, backgroundColor: colors.surface, width: 260 },
    makingTitle: { fontFamily: font.heading, fontSize: 16, color: colors.text },
    bar: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.12), overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  });
}
