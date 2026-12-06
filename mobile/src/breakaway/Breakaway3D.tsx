import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { BkWorld, type BkLook } from './bkWorld';
import type { BkView } from './useBkRun';

// Breakaway in 3D (0334): React Three Fiber around bkWorld.ts. Loaded by a
// lazy require behind HAS_3D (1.3.0), like Putt-Putt and Fetch Trail, so
// 1.2.0 phones never load three; they play BkField2D. Each frame the world
// draws the run's view (useBkRun) as it is then.

export interface Breakaway3DProps {
  w: number;
  h: number;
  look: BkLook;
  view: () => BkView;
}

export function Breakaway3D({ w, h, look, view }: Breakaway3DProps) {
  const world = useMemo(
    () => new BkWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.jersey],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 58, near: 0.1, far: 300, position: [0, 4.2, -7] }}>
        <Scene world={world} view={viewRef} />
      </Canvas>
    </View>
  );
}

function Scene({ world, view }: { world: BkWorld; view: React.MutableRefObject<() => BkView> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 60, 140);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera, view.current());
  });
  return <primitive object={world.root} />;
}
