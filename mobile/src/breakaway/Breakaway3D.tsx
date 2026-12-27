import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { BkWorld, type BkLook } from './bkWorld';
import type { BkView } from './useBkRun';
import type { GolferPref } from '../three/golferPref';

// Breakaway in 3D (0334): React Three Fiber around bkWorld.ts. Loaded by a
// lazy require behind HAS_3D (1.3.0), like Putt-Putt and Fetch Trail, so
// 1.2.0 phones never load three; they play BkField2D. Each frame the world
// draws the run's view (useBkRun) as it is then.

export interface Breakaway3DProps {
  w: number;
  h: number;
  look: BkLook;
  // Who runs it back (the golfer pick, 0465).
  golfer?: GolferPref;
  view: () => BkView;
}

// The run redraws Breakaway's screen ~30 times a second (its HUD); the 3D
// view reads the run itself every frame, so it only re-renders when what it
// was given really changed.
export const Breakaway3D = React.memo(
  Breakaway3DView,
  (a, b) =>
    a.w === b.w &&
    a.h === b.h &&
    a.view === b.view &&
    a.golfer?.kind === b.golfer?.kind &&
    a.golfer?.tone === b.golfer?.tone &&
    a.look.coat === b.look.coat &&
    a.look.jersey === b.look.jersey &&
    (a.look.hound === b.look.hound || JSON.stringify(a.look.hound) === JSON.stringify(b.look.hound)),
);

function Breakaway3DView({ w, h, look, golfer, view }: Breakaway3DProps) {
  const world = useMemo(
    () => new BkWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.jersey, look.hound ? JSON.stringify(look.hound) : ''],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  const golferRef = useRef(golfer);
  golferRef.current = golfer;
  useEffect(() => () => world.dispose(), [world]);
  // The GL view lives only while Breakaway is on screen and Hound is in
  // front, like the yard's (Yard3D): no drawing under another screen or in
  // the background. The world is kept; only the canvas goes.
  const focused = useIsFocused();
  const active = useAppActive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {focused && active ? (
        <Canvas flat style={{ flex: 1 }} camera={{ fov: 58, near: 0.1, far: 300, position: [0, 4.2, -7] }}>
          <Scene world={world} view={viewRef} golfer={golferRef} />
        </Canvas>
      ) : null}
    </View>
  );
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

function Scene({ world, view, golfer }: { world: BkWorld; view: React.MutableRefObject<() => BkView>; golfer: React.MutableRefObject<GolferPref | undefined> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 60, 140);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera, view.current(), golfer.current);
  });
  return <primitive object={world.root} />;
}
