import React, { useEffect, useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { GlobeWorld, type GlobeView } from './globeWorld';
import { useGlLive } from '../three/useGlLive';

// Walk Around the World's globe in 3D (0402): React Three Fiber around
// globeWorld.ts. Loaded by a lazy require behind HAS_3D (1.3.0), so 1.2.0
// phones never load three; they see the flat map (WorldMap.tsx). Each frame
// the world draws the view as it is then. A drag spins the globe (claimed on
// the first move and kept, so a ScrollView around it doesn't take it
// back); 4 s after the last touch it eases back to the pack.

export interface Globe3DProps {
  w: number;
  h: number;
  look: HoundLook;
  view: () => GlobeView;
  // Told when a drag starts and ends (e.g. to stop the page scrolling).
  onDrag?: (active: boolean) => void;
}

export function Globe3D({ w, h, look, view, onDrag }: Globe3DProps) {
  const world = useMemo(
    () => new GlobeWorld(look),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.coat, look.dark, look.light, look.ears, look.neck, look.neckKind],
  );
  const viewRef = useRef(view);
  viewRef.current = view;
  const size = useRef({ w, h });
  size.current = { w, h };
  const onDragRef = useRef(onDrag);
  onDragRef.current = onDrag;
  useEffect(() => () => world.dispose(), [world]);

  const pan = useMemo(() => {
    const last = { x: 0, y: 0 };
    const end = () => {
      world.release();
      onDragRef.current?.(false);
    };
    const moved = (_: unknown, g: { dx: number; dy: number }) => Math.abs(g.dx) + Math.abs(g.dy) > 4;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: moved,
      onMoveShouldSetPanResponderCapture: moved,
      onPanResponderGrant: () => {
        last.x = 0;
        last.y = 0;
        onDragRef.current?.(true);
      },
      onPanResponderMove: (_, g) => {
        world.drag(g.dx - last.x, g.dy - last.y);
        last.x = g.dx;
        last.y = g.dy;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, [world]);

  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View
      style={{ width: w, height: h, backgroundColor: world.sky }}
      {...pan.panHandlers}
      // The page stops scrolling the moment a finger is on the globe, so a
      // drag spins it and never the page (Steve, Dec 2026, a recording:
      // "dragging needs to stay in box and not move the screen").
      onTouchStart={() => onDragRef.current?.(true)}
      onTouchEnd={() => onDragRef.current?.(false)}
      onTouchCancel={() => onDragRef.current?.(false)}
    >
      <View style={{ flex: 1 }} pointerEvents="none">
        {live ? (
          <Canvas flat style={{ flex: 1 }} camera={{ fov: 34, near: 0.1, far: 200, position: [0, 0, 3.6] }}>
            <Scene world={world} view={viewRef} size={size} />
          </Canvas>
        ) : null}
      </View>
    </View>
  );
}

function Scene({
  world,
  view,
  size,
}: {
  world: GlobeWorld;
  view: React.MutableRefObject<() => GlobeView>;
  size: React.MutableRefObject<{ w: number; h: number }>;
}) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current(), size.current.w, size.current.h);
  });
  return <primitive object={world.root} />;
}
