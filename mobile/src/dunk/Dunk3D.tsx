import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { DunkWorld } from './dunkWorld';
import type { DunkView } from './geom';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

export type { DunkView };

// Hound Dunk in 3D: React Three Fiber around dunkWorld.ts (H-O-R-S-E's gym
// with the judges, the sponsor's car and the dunker). Loaded by a lazy
// require behind HAS_3D (1.3.0), so 1.2.0 phones never load three. Each frame
// the world draws the screen's view (view()): the run-up, the jump, the moves
// and the slam all follow its times and rules.ts's timing, so the picture
// lands on the beats the screen grades. The swipe prompts are the screen's.

export interface Dunk3DProps {
  w: number;
  h: number;
  look: HoundLook;
  // Who dunks: your hound or a person (the golf games' pick, GolferPicker).
  golfer: GolferPref;
  view: () => DunkView;
}

export function Dunk3D({ w, h, look, golfer, view }: Dunk3DProps) {
  const world = useMemo(
    () => new DunkWorld(look),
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

function Scene({ world, view, w, h }: { world: DunkWorld; view: React.MutableRefObject<() => DunkView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
