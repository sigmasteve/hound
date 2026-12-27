import React, { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { PinballWorld } from './pinballWorld';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { PinballLook } from '../challenges/pinballApi';
import type { PinballGame } from './game';
import type { PbEvent, PbState } from './sim';
import { useGlLive } from '../three/useGlLive';

// Hound Pinball in 3D (0353): React Three Fiber around pinballWorld.ts.
// Loaded by a lazy require behind HAS_3D (1.3.0), like Putt-Putt, so 1.2.0
// phones never load three. The screen hands it the ball being played (a
// PinballGame) and passes the game's events on for the lights.

export interface PinballHandle {
  setGame(game: PinballGame | null): void;
  hear(events: PbEvent[], s: PbState): void;
  say(word: string, seconds?: number): void;
  // How far Launch is pulled back, 0 to 1 (the plunger's spring).
  setCharge(p: number): void;
}

export interface Pinball3DProps {
  w: number;
  h: number;
  look: PinballLook;
  hound: HoundLook;
  sponsor?: string | null;
}

export const Pinball3D = forwardRef<PinballHandle, Pinball3DProps>(function Pinball3D({ w, h, look, hound, sponsor }, ref) {
  const world = useMemo(
    () => new PinballWorld(look, hound, sponsor ?? null),
    // A new table only when the look, the sponsor or the hound changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look, sponsor, hound.coat, hound.dark, hound.light, hound.ears, hound.neck, hound.neckKind],
  );
  useEffect(() => () => world.dispose(), [world]);
  useImperativeHandle(
    ref,
    () => ({
      setGame: (g) => {
        world.game = g;
      },
      hear: (e, s) => world.hear(e, s),
      say: (word, seconds) => world.say(word, seconds),
      setCharge: (p) => world.setCharge(p),
    }),
    [world],
  );
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 46, near: 0.05, far: 60, position: [0, 2.45, 1.4] }}>
          <Scene world={world} />
        </Canvas>
      ) : null}
    </View>
  );
});

function Scene({ world }: { world: PinballWorld }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.05), camera);
  });
  return <primitive object={world.root} />;
}
