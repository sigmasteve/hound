import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { YardWorld, type YardFacts } from './yardWorld';

// Today's yard in 3D (0441): React Three Fiber around yardWorld.ts. Loaded by a
// lazy require behind HAS_3D, so older phones never load three (they keep
// Classic). The screen hands it the facts and reads taps and label spots
// through the world it's given (onWorld: pick(), screenOf(), focus()).

export interface Yard3DProps {
  w: number;
  h: number;
  facts: YardFacts;
  onWorld: (w: YardWorld | null) => void;
}

export function Yard3D({ w, h, facts, onWorld }: Yard3DProps) {
  const world = useMemo(() => new YardWorld(), []);
  useEffect(() => {
    onWorld(world);
    return () => {
      onWorld(null);
      world.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);
  useEffect(() => world.setFacts(facts), [world, facts]);
  const size = useRef({ w, h });
  size.current = { w, h };
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 44, near: 0.5, far: 200, position: [0, 13, 31] }}>
        <Scene world={world} size={size} />
      </Canvas>
    </View>
  );
}

function Scene({ world, size }: { world: YardWorld; size: React.MutableRefObject<{ w: number; h: number }> }) {
  const { scene, camera } = useThree();
  useFrame((_, dt) => {
    const bg = scene.background as THREE.Color | null;
    if (!bg || bg.getHexString() !== world.sky.slice(1).toLowerCase()) scene.background = new THREE.Color(world.sky);
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, size.current.w, size.current.h);
  });
  return <primitive object={world.root} />;
}
