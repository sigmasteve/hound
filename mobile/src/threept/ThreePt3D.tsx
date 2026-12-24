import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { ThreePtWorld } from './threeptWorld';
import type { ThreePtView } from './geom';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

export type { ThreePtView };

// The 3-Point Contest in 3D: React Three Fiber around threeptWorld.ts (H-O-R-S-E's
// gym with the racks round the arc). Loaded by a lazy require behind HAS_3D
// (1.3.0), so 1.2.0 phones never load three. Each frame the world draws the
// screen's view (view()); the screen times its banners with geom.ts's
// shotTiming, which is the path the world flies.

export interface ThreePt3DProps {
  w: number;
  h: number;
  look: HoundLook;
  // Who shoots: your hound or a person (the golf games' pick, GolferPicker).
  golfer: GolferPref;
  view: () => ThreePtView;
}

export function ThreePt3D({ w, h, look, golfer, view }: ThreePt3DProps) {
  const world = useMemo(
    () => new ThreePtWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  world.setShooter(golfer);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 60, near: 0.3, far: 600, position: [0, 9, 43] }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: ThreePtWorld; view: React.MutableRefObject<() => ThreePtView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
