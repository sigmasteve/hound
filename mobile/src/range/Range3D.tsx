import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { RangeWorld, type RangeSponsor3D, type RangeView3D } from './rangeWorld';
import { FOV_3D, restPose, type RangeLevel } from './rangeGeom';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { RangeTarget } from './rangeApi';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

// Hound Range in 3D: React Three Fiber around rangeWorld.ts. Loaded by a lazy
// require behind HAS_3D (1.3.0), like Ramp Roll and Kennel Lanes, so 1.2.0
// phones never load three; they keep the 2D range (RangeArt). Each frame the
// world draws the screen's view (view()).

export interface Range3DProps {
  w: number;
  h: number;
  look: HoundLook;
  targets: RangeTarget[];
  sponsor: RangeSponsor3D | null;
  // The ground floor or the upper deck.
  level: RangeLevel;
  // Who swings: your hound or a person (GolferPicker).
  golfer: GolferPref;
  view: () => RangeView3D;
}

export function Range3D({ w, h, look, targets, sponsor, level, golfer, view }: Range3DProps) {
  const sKey = sponsor ? `${sponsor.color}|${sponsor.sign}|${sponsor.target}|${sponsor.wall}|${sponsor.mult ?? 2}` : '';
  const tKey = targets.map((t) => `${t.yd}:${t.x}:${t.r}`).join(',');
  const world = useMemo(
    () => new RangeWorld(look, targets, sponsor, level),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.ears, look.neck, sKey, tKey, level],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  world.setGolfer(golfer);
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: FOV_3D, near: 0.1, far: 700, position: restPose(level).pos }}>
          <Scene world={world} view={viewRef} w={w} h={h} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: RangeWorld; view: React.MutableRefObject<() => RangeView3D>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 180, 420);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), w, h);
  });
  return <primitive object={world.root} />;
}
