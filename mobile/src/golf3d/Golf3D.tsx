import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { GolfWorld, type GolfSponsor3D, type GolfView } from './golfWorld';
import type { GolfHole, GolfSpot } from '../challenges/golfApi';
import type { GolfCourseId } from '../challenges/golf';
import type { GolfFlight, GolfWeather } from '../components/GolfHole';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { GolferPref } from '../three/golferPref';
import { useGlLive } from '../three/useGlLive';

// Golf in 3D: React Three Fiber around golfWorld.ts. It takes GolfHole's
// props as they are (GolfPlayScreen swaps one for the other), so the
// server's shot plays back the same way, plus your hound's look, the wind
// and, for the slingshot putt, the line to draw. Loaded by a lazy require
// behind HAS_3D (1.3.0); 1.2.0 phones keep the 2D hole.

export interface Golf3DProps {
  hole: GolfHole;
  course: GolfCourseId;
  ball: GolfSpot;
  plan?: { to: GolfSpot; putt: boolean } | null;
  flight?: GolfFlight | null;
  onLanded?: () => void;
  trail?: { from: GolfSpot; to: GolfSpot }[];
  height?: number;
  cameraAt?: GolfSpot | null;
  sponsor?: GolfSponsor3D | null;
  holed?: boolean;
  look: HoundLook;
  wind: { mph: number; deg: number };
  puttLine?: GolfSpot[] | null;
  // Who swings: your hound or a person (GolferPicker).
  golfer?: GolferPref;
  // A finger is down lining up a full shot: the camera goes out over the landing.
  aiming?: boolean;
  // Extreme Golf's weather for the hole (0401): rain and lightning, snow,
  // thick fog or a gale. Absent or null is Golf's usual day.
  weather?: GolfWeather | null;
}

export function Golf3D(props: Golf3DProps) {
  const [w, setW] = useState(0);
  const h = props.height ?? 420;
  const landed = useRef(props.onLanded);
  landed.current = props.onLanded;
  const world = useMemo(
    () => new GolfWorld(props.look, () => landed.current?.()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.look.coat, props.look.ears, props.look.neck],
  );
  useEffect(() => () => world.dispose(), [world]);
  const sp = props.sponsor;
  useEffect(() => {
    world.setHole(props.hole, props.course, sp ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, props.hole, props.course, sp?.name, sp?.color, sp?.boards, sp?.holeSign, sp?.holeLabel]);
  world.setWeather(props.weather ?? null, props.wind);
  world.setGolfer(props.golfer ?? { kind: 'hound', tone: 3 });
  const view = useRef<GolfView>({
    ball: props.ball,
    plan: null,
    flight: null,
    trail: [],
    cameraAt: null,
    puttLine: null,
    holed: false,
  });
  view.current = {
    ball: props.ball,
    plan: props.plan ?? null,
    flight: props.flight ?? null,
    trail: props.trail ?? [],
    cameraAt: props.cameraAt ?? null,
    puttLine: props.puttLine ?? null,
    holed: !!props.holed,
    aiming: !!props.aiming,
  };
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ height: h, backgroundColor: world.sky }} pointerEvents="none" onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      {w > 0 && live && (
        <Canvas flat shadows style={{ flex: 1 }} camera={{ fov: 52, near: 0.1, far: 1200, position: [0, 3.4, -7] }}>
          <Scene world={world} view={view} w={w} h={h} />
        </Canvas>
      )}
    </View>
  );
}

function Scene({ world, view, w, h }: { world: GolfWorld; view: React.MutableRefObject<GolfView>; w: number; h: number }) {
  const { scene, camera } = useThree();
  useFrame((_, dt) => {
    // The sky and fog are the world's (the weather and lightning change them).
    world.applyScene(scene);
    world.step(Math.min(dt, 0.033), camera as THREE.PerspectiveCamera, view.current, w, h);
  });
  return <primitive object={world.root} />;
}
