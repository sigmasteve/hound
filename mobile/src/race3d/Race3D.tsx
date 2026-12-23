import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { RACE_HOW_TO } from './howTo';
import { RaceWorld, type RaceCam, type RaceLabel, type WorldRunner } from './raceWorld';

// The race in 3D (MR2-MR6 on the design canvas): React Three Fiber around
// raceWorld.ts, loaded by a lazy require behind HAS_3D (RaceView.tsx). The
// runners' tags are drawn over the picture where the world says each head
// is; Me / Leader / Whole field pan the camera, and Leader and Whole field
// come back to you by themselves.

export type TagTone = 'me' | 'target' | 'leader' | 'chaser' | 'plain';

export interface Runner3D extends WorldRunner {
  tag: string;
  tone: TagTone;
}

export interface Race3DProps {
  w: number;
  h: number;
  runners: Runner3D[];
  // Over the picture, top: what's playing ("Today so far").
  clock?: (progress: number) => string;
  place?: string | null;
  finish?: boolean;
  autoPlay?: boolean;
  durationMs?: number;
  onCam?: (c: RaceCam) => void;
  // The live race shows How to play once.
  howTo?: boolean;
}

const TONE: Record<TagTone, { bg: string; fg: string; border: string }> = {
  me: { bg: 'rgba(255,138,61,0.95)', fg: '#161826', border: '#ff8a3d' },
  target: { bg: 'rgba(229,72,77,0.95)', fg: '#ffffff', border: '#e5484d' },
  leader: { bg: 'rgba(245,197,66,0.95)', fg: '#161826', border: '#f5c542' },
  chaser: { bg: 'rgba(22,24,38,0.88)', fg: '#ffb3b3', border: '#e5484d' },
  plain: { bg: 'rgba(22,24,38,0.85)', fg: '#f4f2ff', border: '#3a3d5c' },
};
const PRIORITY: Record<TagTone, number> = { me: 0, target: 1, leader: 2, chaser: 3, plain: 4 };

export function Race3D({ w, h, runners, clock, place, finish, autoPlay = true, durationMs = 2600, onCam, howTo = false }: Race3DProps) {
  const world = useMemo(() => new RaceWorld(), []);
  const guide = useHowToPlay(RACE_HOW_TO);
  useEffect(() => () => world.dispose(), [world]);
  const key = runners.map((r) => `${r.id}:${r.from}:${r.to}:${r.named ? 1 : 0}:${r.target ? 1 : 0}:${r.look.coat}`).join(',');
  const [cam, setCam] = useState<RaceCam>('me');
  const [labels, setLabels] = useState<RaceLabel[]>([]);
  const [k, setK] = useState(1);
  useEffect(() => {
    world.onCam = (c) => {
      setCam(c);
      onCam?.(c);
    };
  }, [world, onCam]);
  useEffect(() => {
    let off = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => !off && world.setStill(v))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [world]);
  useEffect(() => {
    world.setRunners(runners, { finish });
    world.snap();
    if (autoPlay) world.play(durationMs / 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, key, finish]);
  const size = useRef({ w, h });
  size.current = { w, h };

  // Like the yard (Yard3D.tsx): the GL view only while this screen is in
  // front and Hound is active, so a race left under Record isn't drawing
  // through a walk.
  const focused = useIsFocused();
  const active = useAppActive();
  const live = focused && active;

  // The tags follow the hounds: read where they are a few times a second.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      const next = world.labels();
      setLabels((prev) => (same(prev, next) ? prev : next));
      setK(world.progress);
    }, 110);
    return () => clearInterval(id);
  }, [world, live]);

  const byId = useMemo(() => new Map(runners.map((r) => [r.id, r])), [runners]);
  const tags = useMemo(() => layoutTags(labels, byId, w), [labels, byId, w]);

  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky, borderRadius: 16, overflow: 'hidden' }}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {live ? (
          <Canvas flat style={{ flex: 1 }} camera={{ fov: 50, near: 0.3, far: 600, position: [0, 6, 12] }}>
            <Scene world={world} size={size} />
          </Canvas>
        ) : null}
      </View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {tags.map((t) => {
          const tone = TONE[t.r.tone];
          return (
            <View
              key={t.r.id}
              style={[styles.tag, { left: t.x, top: t.y, width: t.w, backgroundColor: tone.bg, borderColor: tone.border }]}
            >
              <Text style={[styles.tagText, { color: tone.fg }]} numberOfLines={1}>
                {t.r.tag}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={styles.top}>
        <View style={styles.chips}>
          {(['me', 'leader', 'field'] as RaceCam[]).map((c) => (
            <Pressable
              key={c}
              onPress={() => world.setCam(c)}
              style={[styles.chip, cam === c && styles.chipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: cam === c }}
              hitSlop={6}
            >
              <Text style={[styles.chipText, cam === c && styles.chipTextOn]}>{c === 'me' ? 'Me' : c === 'leader' ? 'Leader' : 'Whole field'}</Text>
            </Pressable>
          ))}
        </View>
        {place ? (
          <View style={styles.place}>
            <Text style={styles.placeText}>{place}</Text>
          </View>
        ) : null}
      </View>
      {howTo ? <HowToPlayButton onPress={guide.reopen} style={{ position: 'absolute', right: 10, bottom: 10 }} /> : null}
      {clock ? (
        <View style={styles.clock} pointerEvents="none">
          <Text style={styles.clockText} numberOfLines={1}>
            {clock(k)}
          </Text>
        </View>
      ) : null}
      {howTo && guide.open ? <HowToPlayCard guide={RACE_HOW_TO} onClose={guide.close} /> : null}
    </View>
  );
}

function Scene({ world, size }: { world: RaceWorld; size: React.MutableRefObject<{ w: number; h: number }> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 90, 300);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, size.current.w, size.current.h);
  });
  return <primitive object={world.root} />;
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

function same(a: RaceLabel[], b: RaceLabel[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id || Math.abs(a[i].x - b[i].x) > 1 || Math.abs(a[i].y - b[i].y) > 1) return false;
  return true;
}

const TAG_H = 20;
// Tags over the heads; a tag that would cover one already placed (you, whom
// you chase and the leader first, then nearest) is left off.
function layoutTags(labels: RaceLabel[], byId: Map<string, Runner3D>, w: number) {
  const order = labels
    .map((l) => ({ l, r: byId.get(l.id) }))
    .filter((x): x is { l: RaceLabel; r: Runner3D } => !!x.r)
    .sort((a, b) => PRIORITY[a.r.tone] - PRIORITY[b.r.tone] || a.l.d - b.l.d);
  const placed: { x: number; y: number; w: number; r: Runner3D }[] = [];
  for (const { l, r } of order) {
    const tw = Math.min(150, 14 + r.tag.length * 6.4);
    const x = Math.max(4, Math.min(w - tw - 4, l.x - tw / 2));
    const y = l.y - TAG_H - 6;
    if (y < 34) continue;
    if (placed.some((p) => x < p.x + p.w + 2 && p.x < x + tw + 2 && y < p.y + TAG_H + 2 && p.y < y + TAG_H + 2)) continue;
    placed.push({ x, y, w: tw, r });
  }
  return placed;
}

const styles = StyleSheet.create({
  tag: { position: 'absolute', height: TAG_H, borderRadius: 8, borderWidth: 1, paddingHorizontal: 6, justifyContent: 'center' },
  tagText: { fontFamily: font.headingSemibold, fontSize: 11 },
  top: { position: 'absolute', left: 10, right: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', gap: 6, flex: 1 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: 'rgba(22,24,38,0.78)' },
  chipOn: { backgroundColor: '#f4f2ff' },
  chipText: { fontFamily: font.headingSemibold, fontSize: 12, color: '#f4f2ff' },
  chipTextOn: { color: '#161826' },
  place: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#ff8a3d' },
  placeText: { fontFamily: font.headingSemibold, fontSize: 13, color: '#161826' },
  clock: { position: 'absolute', left: 10, bottom: 10, maxWidth: '75%', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(22,24,38,0.8)' },
  clockText: { fontFamily: font.headingSemibold, fontSize: 11.5, color: '#f4f2ff' },
});
