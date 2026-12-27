import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { HorseWorld, type HorseView3D } from './horseWorld';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

// H-O-R-S-E in 3D: React Three Fiber around horseWorld.ts. Loaded by a lazy
// require behind HAS_3D (1.3.0), like the ballpark, so 1.2.0 phones never
// load three; they keep the 2D court. Each frame the world draws the screen's
// view (view()); taps are read through geom.ts's overview camera, the same
// one the world uses to aim.

export interface Horse3DProps {
  w: number;
  h: number;
  look: HoundLook;
  // Who shoots: your hound or a person (the golf games' pick, GolferPicker).
  shooter: GolferPref;
  view: () => HorseView3D;
}

export function Horse3D({ w, h, look, shooter, view }: Horse3DProps) {
  const world = useMemo(
    () => new HorseWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  world.setShooter(shooter);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 60, near: 0.3, far: 2000, position: [0, 27, 57] }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: HorseWorld; view: React.MutableRefObject<() => HorseView3D>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
