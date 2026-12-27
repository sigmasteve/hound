import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { PowerKind } from './powers';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { TrailWorld, type DoorsUsed, type SponsorSeen, type TrailEvent, type TrailSponsor, type TrailSpeed } from './trailWorld';
import type { GearKey } from './gear';
import type { HoundLook, TrailLooks } from './trailLooks';
import { useGlLive } from '../three/useGlLive';

// Fetch Trail in 3D (0325): React Three Fiber around trailWorld.ts. Loaded
// by a lazy require behind HAS_3D (1.3.0), like Kennel Lanes' 3D lane, so
// 1.2.0 phones never load three. The screen drives it through the handle
// (start, jump, shift, gear, a Golden Bone's revive) and hears back through
// onEvent. preview: your hound turning on its board, for the Trail shop.

export interface TrailHandle {
  // Admin's pace for this run (fetch_state's speed), and the trail to run
  // (a ghost's seed, 0372; else a new one).
  start(speed?: TrailSpeed, seed?: number): void;
  // The trail it ran and where the hound went (ghost.ts), for fetch_run_finish.
  seed(): number;
  trace(): number[];
  // A run to race, see-through beside yours; null takes it away.
  setGhost(g: { trace: number[]; look: HoundLook; name: string } | null): void;
  ghostInfo(): { gap: number; dist: number; treats: number; done: boolean } | null;
  jump(): void;
  shift(dir: number): void;
  setLane(lane: number): void;
  use(key: GearKey): boolean;
  // Seconds left on the timed gear and the power-ups (the countdowns).
  gearTimes(): Partial<Record<GearKey, { left: number; total: number; jumps?: number }>>;
  powerTimes(): Partial<Record<PowerKind, { left: number; total: number }>>;
  revive(): void;
  meters(): number;
  doors(): DoorsUsed;
  pause(on: boolean): void;
  // A sponsor's pieces on the trail (0363), and what a run showed of them.
  setSponsor(s: TrailSponsor | null): void;
  sponsorSeen(): SponsorSeen;
}

export interface FetchTrail3DProps {
  w: number;
  h: number;
  look: HoundLook;
  looks: TrailLooks;
  preview?: boolean;
  // The preview's gear: the rocket on the shop's Rockets tab, else the board.
  previewGear?: 'board' | 'rocket';
  onEvent?: (e: TrailEvent) => void;
}

export const FetchTrail3D = forwardRef<TrailHandle, FetchTrail3DProps>(function FetchTrail3D({ w, h, look, looks, preview, previewGear, onEvent }, ref) {
  const world = useMemo(
    () => new TrailWorld(look, looks, !!preview),
    // A new hound only when the Kennel look changes; the shop's looks are set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.dark, look.light, look.ears, look.neck, look.neckKind, preview],
  );
  const handler = useRef(onEvent);
  handler.current = onEvent;
  world.onEvent = (e) => handler.current?.(e);
  useEffect(() => {
    world.setPreviewGear(previewGear ?? 'board');
  }, [world, previewGear]);
  useEffect(() => {
    world.setLooks(looks);
  }, [world, looks.board, looks.rocket, looks.trail, looks.extra]); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(
    ref,
    () => ({
      start: (speed, seed) => {
        if (speed) world.setSpeed(speed);
        world.start(seed);
      },
      seed: () => world.seedOf,
      trace: () => world.trace(),
      setGhost: (g) => world.setGhost(g),
      ghostInfo: () => world.ghostInfo(),
      jump: () => world.jump(),
      shift: (d) => world.shift(d),
      setLane: (l) => world.setLane(l),
      use: (k) => world.use(k),
      gearTimes: () => world.gearTimes(),
      powerTimes: () => world.powerTimes(),
      revive: () => world.revive(),
      meters: () => world.meters,
      doors: () => world.doorsUsed(),
      pause: (on) => world.pause(on),
      setSponsor: (sp) => world.setSponsor(sp),
      sponsorSeen: () => world.sponsorSeen(),
    }),
    [world],
  );
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }}>
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: preview ? 42 : 58, near: 0.1, far: 160, position: [0, 3, -5.5] }}>
          <Scene world={world} sky={world.sky} />
        </Canvas>
      ) : null}
    </View>
  );
});

function Scene({ world, sky }: { world: TrailWorld; sky: string }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, 30, 75);
  }, [scene, sky]);
  useFrame((_, dt) => {
    if (scene.background instanceof THREE.Color && `#${scene.background.getHexString()}` !== world.sky) {
      scene.background.set(world.sky);
      (scene.fog as THREE.Fog | null)?.color.set(world.sky);
    }
    world.step(Math.min(dt, 0.033), camera);
  });
  return <primitive object={world.root} />;
}
