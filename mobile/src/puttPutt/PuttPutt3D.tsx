import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { PuttWorld, type FlyFeature, type PuttView, type PuttWorldEvent } from './puttWorld';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { PuttEvent, PuttHole } from '../challenges/puttApi';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

// Putt-Putt in 3D (0331): React Three Fiber around puttWorld.ts. Loaded by
// a lazy require behind HAS_3D (1.3.0), like Fetch Trail, so 1.2.0 phones
// never load three. The screen drives it through the handle and hears back
// through onEvent.

export interface PuttHandle {
  setHole(hole: PuttHole, ball: [number, number]): void;
  setBall(ball: [number, number]): void;
  // The drag: where the touch is, as -1..1 across and up the view.
  ballOnScreen(): [number, number] | null;
  toGround(nx: number, ny: number): [number, number] | null;
  ballAt(): [number, number];
  aim(angle: number | null, k?: number): void;
  play(path: [number, number][], events: PuttEvent[], outcome: 'holed' | 'stopped' | 'water', rest: [number, number], phase?: number): void;
  // A sponsored Global's sponsor, on every hole (set before setHole).
  setSponsor(sp: { name: string; color: string | null } | null): void;
  phase(): number;
  turn(d: number): void;
  setView(v: PuttView): void;
  playing(): boolean;
  // A new hole's flyover: its length in seconds (0 when it can't fly).
  flyover(): number;
  skipFly(): void;
  flying(): boolean;
  // The hole's special part the flyover stops at, for its words.
  feature(): FlyFeature | null;
  // Looking around: a drag in points, and a pinch's scale.
  lookPan(dx: number, dy: number, h: number): void;
  lookZoom(scale: number): void;
}

export interface PuttPutt3DProps {
  w: number;
  h: number;
  look: HoundLook;
  // Who putts: your hound or a person (GolferPicker).
  golfer?: GolferPref;
  onEvent?: (e: PuttWorldEvent) => void;
}

export const PuttPutt3D = forwardRef<PuttHandle, PuttPutt3DProps>(function PuttPutt3D({ w, h, look, golfer, onEvent }, ref) {
  const world = useMemo(
    () => new PuttWorld(look),
    // A new hound only when the Kennel look changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.dark, look.light, look.ears, look.neck, look.neckKind],
  );
  const handler = useRef(onEvent);
  handler.current = onEvent;
  world.onEvent = (e) => handler.current?.(e);
  useEffect(() => () => world.dispose(), [world]);
  // The GL view only while Putt-Putt is on screen and Hound is in front
  // (useGlLive): the world, the hole and a putt playing back are kept, and
  // the putt carries on when the canvas comes back.
  const live = useGlLive();
  world.setGolfer(golfer ?? { kind: 'hound', tone: 3 });
  useImperativeHandle(
    ref,
    () => ({
      setHole: (hole, ball) => world.setHole(hole, ball),
      setBall: (b) => world.setBall(b),
      ballOnScreen: () => {
        const [x, z] = world.ballAt();
        return world.toScreen(x, z);
      },
      toGround: (nx, ny) => world.toGround(nx, ny),
      ballAt: () => world.ballAt(),
      aim: (a, k) => world.aim(a, k),
      play: (path, events, outcome, rest, phase) => world.playPutt(path, events, outcome, rest, phase),
      setSponsor: (sp) => world.setSponsor(sp),
      phase: () => world.phase(),
      turn: (d) => world.turn(d),
      setView: (v) => world.setView(v),
      playing: () => world.isPlaying(),
      flyover: () => world.flyover(),
      skipFly: () => world.skipFly(),
      flying: () => world.isFlying(),
      feature: () => world.feature,
      lookPan: (dx, dy, h) => world.lookPan(dx, dy, h),
      lookZoom: (k) => world.lookZoom(k),
    }),
    [world],
  );
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 50, near: 0.1, far: 200, position: [0, 6, -4] }}>
          <Scene world={world} />
        </Canvas>
      ) : null}
    </View>
  );
});

function Scene({ world }: { world: PuttWorld }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 45, 110);
  }, [scene, world]);
  useFrame((_, dt) => {
    if (scene.background instanceof THREE.Color && `#${scene.background.getHexString()}` !== world.sky) {
      scene.background.set(world.sky);
      (scene.fog as THREE.Fog | null)?.color.set(world.sky);
    }
    world.step(Math.min(dt, 0.033), camera);
  });
  return <primitive object={world.root} />;
}
