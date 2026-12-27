import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { CrapsWorld, type CrapsCamera, type CrapsEvent, type CrapsInsets, type PayResult, type ThrowInput } from './crapsWorld';
import type { BetId, SpotId } from './layout';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { useGlLive } from '../three/useGlLive';

export type { CrapsCamera, CrapsEvent, CrapsInsets, PayResult, ThrowInput };

// Hound Craps in 3D (0417): React Three Fiber around crapsWorld.ts, like Bone
// Pile's BonePile3D. Loaded by a lazy require behind HAS_3D (1.3.0), so 1.2.0
// phones never load three. The screen does its own touches (a tap's point
// goes to pick()) and drives the table through the handle; the server decides
// every roll and the world only shows it.

export interface CrapsHandle {
  // Bets the player's level hasn't reached: dimmed, with a lock.
  setLocked(ids: SpotId[]): void;
  // The point (the puck ON over 4 5 6 8 9 10), or null (OFF).
  setPoint(n: number | null): void;
  // The chips on the table by spot (the server's `table`, come_6 etc.
  // included); changes slide in from your side or back to it. Waits for a
  // payout that's still playing.
  setStakes(table: Partial<Record<SpotId, number>>): void;
  // A spot outlined in gold, or null.
  highlight(id: SpotId | null): void;
  // The bet spot under a point of the view (pixels from its top left; w and
  // h default to the view's size), or null.
  pick(x: number, y: number, w?: number, h?: number): BetId | null;
  // Where a spot's chips show on the view, in pixels.
  screenOf(id: SpotId): { x: number; y: number } | null;
  // The dice fly and land showing d1 and d2 (about 1.6 s), then onEvent
  // 'landed'.
  throwDice(t: ThrowInput): void;
  // The roll's bets settle on the felt (about 2 s), then onEvent 'paid'.
  payout(results: PayResult[]): void;
  cheer(): void;
  groan(): void;
  setCamera(mode: CrapsCamera): void;
  // Dice in the air or chips still moving.
  busy(): boolean;
}

export interface Craps3DProps {
  // The view's size in points.
  w: number;
  h: number;
  // The stickman: your hound in its Kennel look.
  look: HoundLook;
  // Room kept clear over the view, in points (the camera fits the table
  // between them).
  insets?: Partial<CrapsInsets>;
  // The first frame is drawn (the felt is painted and the table is in).
  onReady?: () => void;
  // 'wall' (the dice hit the back wall), 'landed' { d1, d2 }, 'paid'.
  onEvent?: (e: CrapsEvent) => void;
}

export const Craps3D = forwardRef<CrapsHandle, Craps3DProps>(function Craps3D({ w, h, look, insets, onReady, onEvent }, ref) {
  const world = useMemo(
    () => new CrapsWorld(look),
    // A new table only when the hound's look changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.dark, look.light, look.ears, look.neck, look.neckKind],
  );
  const size = useRef({ w, h });
  size.current = { w, h };
  const ready = useRef(onReady);
  ready.current = onReady;
  // Told once per world: the canvas comes and goes with useGlLive, and the
  // screen's onReady sets the table up again.
  const told = useRef(false);
  const evt = useRef(onEvent);
  evt.current = onEvent;
  useEffect(() => {
    world.onEvent = (e) => evt.current?.(e);
    return () => {
      world.onEvent = null;
    };
  }, [world]);
  useEffect(() => {
    if (insets) world.setInsets(insets);
  }, [world, insets?.top, insets?.bottom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => world.dispose(), [world]);
  useImperativeHandle(
    ref,
    () => ({
      setLocked: (ids) => world.setLocked(ids),
      setPoint: (n) => world.setPoint(n),
      setStakes: (t) => world.setStakes(t),
      highlight: (id) => world.highlight(id),
      pick: (x, y, pw, ph) => world.pick(x, y, pw ?? size.current.w, ph ?? size.current.h),
      screenOf: (id) => world.screenOf(id, size.current.w, size.current.h),
      throwDice: (t) => world.throwDice(t),
      payout: (r) => world.payout(r),
      cheer: () => world.cheer(),
      groan: () => world.groan(),
      setCamera: (m) => world.setCamera(m),
      busy: () => world.busy(),
    }),
    [world],
  );
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 42, near: 0.3, far: 200, position: [0, 9, -6] }}>
          <Scene world={world} size={size} ready={ready} told={told} />
        </Canvas>
      ) : null}
    </View>
  );
});

function Scene({ world, size, ready, told }: { told: React.MutableRefObject<boolean>; world: CrapsWorld; size: React.RefObject<{ w: number; h: number }>; ready: React.RefObject<(() => void) | undefined> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.05), camera as THREE.PerspectiveCamera, size.current.w, size.current.h);
    if (!told.current) {
      told.current = true;
      // After this frame is on screen.
      requestAnimationFrame(() => ready.current?.());
    }
  });
  return <primitive object={world.root} />;
}
