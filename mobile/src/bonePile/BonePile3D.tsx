import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { BoneWorld } from './boneWorld';
import type { Insets } from './geom';
import type { Cell } from './rules';
import { useGlLive } from '../three/useGlLive';

// Bone Pile in 3D (0390): React Three Fiber around boneWorld.ts, like Fetch
// Trail's FetchTrail3D. Loaded by a lazy require behind HAS_3D (1.3.0), so
// 1.2.0 phones never load three. The screen drives it through the handle and
// does its own touch handling: it hands a tap's point to pick() and tells the
// world what happened (clear, shake, restore, reshuffle). idle: the way in,
// the camera drifting and no picking.

export type { Cell, Insets };

export interface BonePileHandle {
  // The pile as dealt or as it stands (bone_start / bone_shuffle): cells,
  // faces (FACES' ids) and the tiles already gone. Puts every tile back in
  // place with no animation.
  setPile(cells: Cell[], faces: number[], removed?: boolean[]): void;
  // The tile under a point of the view (pixels from its top left; w and h
  // default to the view's size), or -1. Always -1 while idle.
  pick(x: number, y: number, w?: number, h?: number): number;
  // Where a tile's top shows on the view, in pixels (for a "+200" popping up).
  screenOf(i: number): { x: number; y: number } | null;
  // The picked tile lifts with an orange glow; -1 lets it down.
  select(i: number): void;
  // A pair glows green (Sniff) until either is cleared or reshuffled; -1, -1
  // takes it away.
  hint(a: number, b: number): void;
  // A pair matched (or Fetched): it flies to the bowl and fades.
  clear(a: number, b: number): void;
  // A wrong pick: the tile shakes and flushes red.
  shake(i: number): void;
  // Rewind: the pair comes back out of the bowl to its places.
  restore(a: number, b: number): void;
  // A Dig or a Golden Bone: the tiles left hop, turn and land with these faces.
  reshuffle(faces: number[]): void;
  // Whether a flight or a hop is still playing.
  busy(): boolean;
}

export interface BonePile3DProps {
  // The view's size in points (the camera fits the pile to it).
  w: number;
  h: number;
  // Room kept clear over the view, in points: the HUD above, the buttons
  // below (defaults top 104, bottom 120, sides 10).
  insets?: Partial<Insets>;
  // The way in: no picking, the camera drifts.
  idle?: boolean;
  // The first frame is drawn (the textures are made and the pile is in).
  onReady?: () => void;
}

export const BonePile3D = forwardRef<BonePileHandle, BonePile3DProps>(function BonePile3D({ w, h, insets, idle, onReady }, ref) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo(() => new BoneWorld({ idle }), []);
  const size = useRef({ w, h });
  size.current = { w, h };
  const ready = useRef(onReady);
  ready.current = onReady;
  // Told once per world: the canvas comes and goes with useGlLive, and the
  // screen's onReady sets the table up again.
  const told = useRef(false);
  useEffect(() => world.setIdle(!!idle), [world, idle]);
  useEffect(() => {
    if (insets) world.setInsets(insets);
  }, [world, insets?.top, insets?.bottom, insets?.left, insets?.right]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => world.dispose(), [world]);
  useImperativeHandle(
    ref,
    () => ({
      setPile: (cells, faces, removed) => world.setPile(cells, faces, removed),
      pick: (x, y, pw, ph) => world.pick(x, y, pw ?? size.current.w, ph ?? size.current.h),
      screenOf: (i) => world.screenOf(i, size.current.w, size.current.h),
      select: (i) => world.select(i),
      hint: (a, b) => world.hint(a, b),
      clear: (a, b) => world.clear(a, b),
      shake: (i) => world.shake(i),
      restore: (a, b) => world.restore(a, b),
      reshuffle: (faces) => world.reshuffle(faces),
      busy: () => world.busy(),
    }),
    [world],
  );
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }}>
      {live ? (
        <Canvas
          shadows="percentage"
          style={{ flex: 1 }}
          camera={{ fov: 34, near: 1, far: 120, position: [0, 20, 14] }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.05;
          }}
        >
          <Scene world={world} size={size} ready={ready} told={told} />
        </Canvas>
      ) : null}
    </View>
  );
});

function Scene({ world, size, ready, told }: { told: React.MutableRefObject<boolean>; world: BoneWorld; size: React.RefObject<{ w: number; h: number }>; ready: React.RefObject<(() => void) | undefined> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.05), camera, size.current.w, size.current.h);
    if (!told.current) {
      told.current = true;
      // After this frame is on screen.
      requestAnimationFrame(() => ready.current?.());
    }
  });
  return <primitive object={world.root} />;
}
