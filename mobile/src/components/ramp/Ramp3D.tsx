import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { RampWorld, type RampView } from './rampWorld';
import { FOV_3D, REST_POS } from './ramp3dGeom';
import type { HoundLook } from '../../fetchTrail/trailLooks';
import { useGlLive } from '../../three/useGlLive';

// Ramp Roll in 3D: React Three Fiber around rampWorld.ts. Loaded by a lazy
// require behind HAS_3D (1.3.0), like the Shootout and Kennel Lanes, so
// 1.2.0 phones never load three; they keep the 2D lane (RampArt). Each
// frame the world draws the screen's view (view()).

export interface Ramp3DProps {
  w: number;
  h: number;
  look: HoundLook;
  view: () => RampView;
}

export function Ramp3D({ w, h, look, view }: Ramp3DProps) {
  const world = useMemo(
    () => new RampWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: FOV_3D, near: 0.05, far: 80, position: REST_POS }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: RampWorld; view: React.MutableRefObject<() => RampView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 14, 30);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
