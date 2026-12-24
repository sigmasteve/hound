import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import type { ChessColor, ChessPiece } from '../challenges/chess';
import { ChessWorld, type ChessMark3D } from './chessWorld';
import type { ChessSet } from './pieces';
import { useGlLive } from '../three/useGlLive';

// Hound Chess in 3D: React Three Fiber around chessWorld.ts. Loaded by a
// lazy require behind HAS_3D (1.3.0), so older phones never load three and
// play the 2D board. The screen hands it the position, the marks and the
// resting pieces as props, and reads taps through the world it's given
// (onWorld: pick() and screenOf()).

export interface Chess3DProps {
  w: number;
  h: number;
  // Room the clock takes over the stand, and kept under the board (the
  // set's pill), in pixels.
  top: number;
  bottom: number;
  set: ChessSet;
  me: ChessColor;
  pieces: ChessPiece[];
  // What the position is (the FEN): a new one animates from the last.
  posKey: string;
  marks: ChessMark3D[];
  dots: { sq: number; cap: boolean }[];
  resting: number[];
  // Changes when the crowd should cheer (a mate).
  cheer: number;
  onWorld: (w: ChessWorld | null) => void;
}

export function Chess3D(props: Chess3DProps) {
  const { w, h, set, onWorld } = props;
  const world = useMemo(
    () => new ChessWorld(set),
    // The set changes in place (setSet), not by a new world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    onWorld(world);
    return () => {
      onWorld(null);
      world.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);
  useEffect(() => world.setSet(set), [world, set]);
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    world.setPosition(props.pieces, props.me, lastKey.current != null && lastKey.current !== props.posKey);
    lastKey.current = props.posKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, props.posKey, props.me]);
  useEffect(() => world.setMarks(props.marks, props.dots), [world, props.marks, props.dots]);
  useEffect(() => world.setResting(props.resting), [world, props.resting]);
  useEffect(() => {
    if (props.cheer) world.cheerNow();
  }, [world, props.cheer]);
  const size = useRef({ w, h, top: props.top, bottom: props.bottom });
  size.current = { w, h, top: props.top, bottom: props.bottom };
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: world.sky }} pointerEvents="none">
      {live ? (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 40, near: 0.1, far: 120, position: [0, 9, -9] }}>
          <Scene world={world} size={size} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ world, size }: { world: ChessWorld; size: React.MutableRefObject<{ w: number; h: number; top: number; bottom: number }> }) {
  const { scene, camera } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(world.sky);
  }, [scene, world]);
  useFrame((_, dt) => {
    const s = size.current;
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, s.w, s.h, s.top, s.bottom);
  });
  return <primitive object={world.root} />;
}
