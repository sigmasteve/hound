import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { PpkWorld, type PpkLook, type PpkView } from './ppkWorld';

// Punt, Pass & Kick in 3D (0482): React Three Fiber around ppkWorld.ts.
// Loaded by a lazy require behind HAS_3D (1.3.0); older phones keep the 2D
// field. Each frame the world draws the screen's view as it is then.
//
// The GL view is mounted only while the screen is focused and Hound is in
// front (the yard's rule, Yard3D): a 3D view drawing under another screen
// got Hound killed when the phone went to the background (Dec 2026).

export interface Ppk3DProps {
  w: number;
  h: number;
  look: PpkLook;
  view: () => PpkView;
}

export function Ppk3D({ w, h, look, view }: Ppk3DProps) {
  const world = useMemo(
    () => new PpkWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.jersey, look.style, look.tone],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => () => world.dispose(), [world]);
  const focused = useIsFocused();
  const active = useAppActive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {focused && active && (
        <Canvas flat style={{ flex: 1 }} camera={{ fov: 52, near: 0.1, far: 400, position: [0, 3, -25] }}>
          <Scene world={world} view={viewRef} />
        </Canvas>
      )}
    </View>
  );
}

function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

function Scene({ world, view }: { world: PpkWorld; view: React.MutableRefObject<() => PpkView> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
    scene.fog = new THREE.Fog(world.sky, 90, 220);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current());
  });
  return <primitive object={world.root} />;
}
