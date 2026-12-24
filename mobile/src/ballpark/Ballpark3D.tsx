import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { ParkWorld } from './parkWorld';
import type { ParkEvent, ParkView } from './hit';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

// The 3D ballpark (the Home Run Derby and Baseball's at-bat): React Three
// Fiber around parkWorld.ts. Loaded by a lazy require behind HAS_3D (1.3.0),
// like the Shootout, so 1.2.0 phones never load three; they keep the 2D
// ballpark (FieldArt). Each frame the world draws the screen's view (view())
// and tells it where the strike zone is on the screen (for tapping the ball).

export interface Ballpark3DProps {
  w: number;
  h: number;
  look: HoundLook;
  // Who bats: your hound or a person (the golf games' pick, GolferPicker).
  batter: GolferPref;
  view: () => ParkView;
  onEvent: (e: ParkEvent) => void;
}

export function Ballpark3D({ w, h, look, batter, view, onEvent }: Ballpark3DProps) {
  const emit = useRef(onEvent);
  emit.current = onEvent;
  const world = useMemo(
    () => new ParkWorld(look, (e) => emit.current(e)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  world.setBatter(batter);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 50, near: 0.5, far: 3000, position: [0, 12, 26] }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: ParkWorld; view: React.MutableRefObject<() => ParkView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 700, 1500);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
