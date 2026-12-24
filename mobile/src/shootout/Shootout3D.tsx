import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { ShootWorld, type ShootEvent } from './shootWorld';
import type { ShootView } from './shoot3d';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { useGlLive } from '../three/useGlLive';

// The Hound Shootout in 3D: React Three Fiber around shootWorld.ts. Loaded
// by a lazy require behind HAS_3D (1.3.0), like Breakaway and Putt-Putt, so
// 1.2.0 phones never load three; they keep the 2D goal (ShootoutGoal).
// Each frame the world draws the screen's view (view()) and tells it when
// a kick lands, when it's over, and where the goal is on the screen.

export interface Shootout3DProps {
  w: number;
  h: number;
  look: HoundLook;
  shirt: string;
  board: string;
  view: () => ShootView;
  onEvent: (e: ShootEvent) => void;
}

export function Shootout3D({ w, h, look, shirt, board, view, onEvent }: Shootout3DProps) {
  const emit = useRef(onEvent);
  emit.current = onEvent;
  const world = useMemo(
    () => new ShootWorld(look, shirt, board, (e) => emit.current(e)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck, shirt, board],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 48, near: 0.1, far: 200, position: [-0.5, 2.2, -16.4] }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: ShootWorld; view: React.MutableRefObject<() => ShootView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 45, 110);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
