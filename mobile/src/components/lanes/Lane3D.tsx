import React, { useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { BOARD_H, BOARD_W, SIGN_H, drawBoard, drawSign, type Pixels } from './ledBoard';
import { PIN_SPOTS, isUp, type LanesFrame } from '../../challenges/lanesApi';
import type { MovingPin } from './LaneArt';
import { LANE3D_FOV, restCamera3D } from '../../challenges/lanesAim';
import { block, boardsTint, tintTex } from '../../three/texKit';
import { useGlLive } from '../../three/useGlLive';

// Kennel Lanes in 3D (Steve, Dec 2026; mock-up
// claude.ai/artifact/Pn4mAQQ6XKAjaz2ntDr9Gi), the default on every 1.3.0
// build, with "3D" in the header to go back to 2D. It takes LaneArt's props as they are: LanesScreen works out where
// the ball and the pins are from the server's roll (lanes_roll) every
// frame, and this draws them on a real lane through React Three Fiber.
// The server still decides every ball; this only plays it back.
//
// Loaded only on a 1.3.0 build (HAS_3D), by a lazy require.
//
// The server's inches (x from the middle, + right; y down the lane, the
// head pin at 720) become feet in the scene, the camera looking down +Z,
// so + right is -X.
const X = (xIn: number) => -xIn / 12;
const Z = (yIn: number) => yIn / 12;

const LANE_HALF = 20.75 / 12;
const LANE_END = 760 / 12;
const BALL_R = 4.3 / 12;
const HEAD_Z = Z(720);

// The lane's look (Steve, Dec 2026: "lighter colors ... more fun", a
// choice): Day (bright, the default), Night (the dark alley it started
// as) and Fun (candy colours). Kept on the phone by LanesScreen.
export type LaneLook = 'day' | 'night' | 'fun';
interface Look {
  bg: string;
  fog: [number, number];
  sky: string;
  ground: string;
  hemi: number;
  sun: number;
  deck: number;
  approach: string;
  pinDeck: string;
  others: string;
  gutter: string;
  cap: string;
  curtain: string;
  wall: string;
  strip: string;
  steps: string;
  // The room and the edges (Steve: "borders around"; the looks ran
  // together and felt distant): side walls closing in the alley, the trim
  // around the wall over the pins and the scoreboard's bezel, and the
  // outline drawn round the pins, the ball and the hound.
  sideWall: string;
  trim: string;
  line: string;
}
const LOOKS: Record<LaneLook, Look> = {
  night: {
    bg: '#141420', fog: [40, 95], sky: '#e6e2ff', ground: '#3a3046', hemi: 1.1, sun: 1.1, deck: 25,
    approach: '#d9b98a', pinDeck: '#f6e3c0', others: '#b9a586', gutter: '#3b3a4a', cap: '#26243d',
    curtain: '#0b0a14', wall: '#2b2950', strip: '#7b6ee0', steps: '#2b2a3a',
    sideWall: '#1d1b33', trim: '#4b3cb3', line: '#05040a',
  },
  day: {
    bg: '#dbe8f6', fog: [70, 160], sky: '#ffffff', ground: '#d8ccb0', hemi: 1.7, sun: 1.3, deck: 15,
    approach: '#efd6aa', pinDeck: '#fbefd8', others: '#ead7b2', gutter: '#a9b4c8', cap: '#8f84e6',
    curtain: '#3d4a66', wall: '#f4f7fc', strip: '#7b6ee0', steps: '#c3cede',
    sideWall: '#e3e9f4', trim: '#7b6ee0', line: '#2b2a3a',
  },
  fun: {
    bg: '#ffe0f0', fog: [70, 160], sky: '#fff7dc', ground: '#a9dcff', hemi: 1.8, sun: 1.3, deck: 15,
    approach: '#ffe08a', pinDeck: '#fff4cc', others: '#ffd6a8', gutter: '#4f9fe0', cap: '#ff7aa8',
    curtain: '#3b2f8f', wall: '#fff1a8', strip: '#46b37a', steps: '#9d8cff',
    sideWall: '#ffcfe5', trim: '#ff7aa8', line: '#3b2f8f',
  },
};

export interface Lane3DProps {
  look?: LaneLook;
  w: number;
  h: number;
  board: number;
  standing: number;
  moving?: MovingPin[];
  ball?: { x: number; y: number } | null;
  pose?: 'ready' | 'throw';
  heavy?: boolean;
  guide?: boolean;
  sign?: string;
  zoom?: number;
  sponsor?: { name: string; color: string } | null;
  leader?: { name: string; total: number; score: number; frames: LanesFrame[]; isMe: boolean } | null;
  hideBall?: boolean;
}

export function Lane3D(props: Lane3DProps) {
  const { w, h } = props;
  // The GL view only while this screen shows and Hound is in front (useGlLive).
  const live = useGlLive();
  return (
    <View style={{ width: w, height: h, backgroundColor: LOOKS[props.look ?? 'day'].bg }}>
      {/* flat: no tone mapping, so the colours are the hex they're given
          (the default muted the purple shirt to navy, Dec 2026). A
          narrower view brings the far end, and the pins, closer. */}
      {live ? (
        <Canvas flat style={{ flex: 1 }} camera={{ fov: LANE3D_FOV, near: 0.1, far: 200, position: [0, 3.6, -9] }}>
          <Scene {...props} />
        </Canvas>
      ) : null}
    </View>
  );
}

function Scene({ look = 'day', board, standing, moving, ball, pose = 'ready', heavy, guide, zoom = 0, hideBall, sign = 'HOUND', sponsor, leader }: Lane3DProps) {
  const L = LOOKS[look];
  const bx = X((20 - board) * 1.064);
  const movingBy = new Map((moving ?? []).map((m) => [m.p, m]));
  const wood = useWood();
  const pinGeo = useMemo(
    () =>
      new THREE.LatheGeometry(
        [[0, 0], [0.1, 0], [0.17, 0.15], [0.2, 0.36], [0.17, 0.6], [0.09, 0.84], [0.065, 0.95], [0.085, 1.1], [0.06, 1.22], [0, 1.26]].map(
          ([r, y]) => new THREE.Vector2(r, y),
        ),
        20,
      ),
    [],
  );
  return (
    <>
      <color attach="background" args={[L.bg]} />
      <fog attach="fog" args={[L.bg, L.fog[0], L.fog[1]]} />
      <hemisphereLight args={[L.sky, L.ground, L.hemi]} />
      <directionalLight position={[4, 14, 20]} intensity={L.sun} color="#fff4e0" />
      <pointLight position={[0, 4, 58]} intensity={L.deck} distance={18} color="#fff0cc" />
      <CameraRig bx={bx} ball={ball ?? null} zoom={zoom} />

      {/* This lane, its approach, the pin deck, the foul line. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, LANE_END / 2]}>
        <planeGeometry args={[LANE_HALF * 2, LANE_END]} />
        <meshStandardMaterial map={wood.lane} color="#f6d29c" roughness={0.5} metalness={0.02} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, (HEAD_Z - 2.5 + LANE_END) / 2]}>
        <planeGeometry args={[LANE_HALF * 2, LANE_END - HEAD_Z + 2.5]} />
        <meshStandardMaterial map={wood.deck} color={L.pinDeck} roughness={0.3} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, -7]}>
        <planeGeometry args={[LANE_HALF * 2 + 1.6, 14]} />
        <meshStandardMaterial map={wood.approach} color={L.approach} roughness={0.4} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <planeGeometry args={[LANE_HALF * 2, 0.06]} />
        <meshBasicMaterial color="#b7414a" />
      </mesh>
      {/* The arrows at 15 feet and the dots at 7. */}
      {[-3, -2, -1, 0, 1, 2, 3].map((k) => (
        <React.Fragment key={k}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[k * 0.43, 0.004, 15 + (3 - Math.abs(k)) * 0.35]}>
            <circleGeometry args={[0.09, 3]} />
            <meshBasicMaterial color="#9a6a2f" />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[k * 0.43, 0.004, 7]}>
            <circleGeometry args={[0.035, 10]} />
            <meshBasicMaterial color="#9a6a2f" />
          </mesh>
        </React.Fragment>
      ))}
      {/* The gutters and the caps, then the next lanes either side. */}
      {[-1, 1].map((s) => (
        <React.Fragment key={s}>
          <mesh rotation={[Math.PI / 2, 0, Math.PI]} position={[s * (LANE_HALF + 0.19), 0.02, LANE_END / 2]}>
            <cylinderGeometry args={[0.19, 0.19, LANE_END, 14, 1, true, 0, Math.PI]} />
            <meshStandardMaterial color={L.gutter} roughness={0.5} metalness={0.3} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[s * (LANE_HALF + 0.6), 0.17, LANE_END / 2 - 7]}>
            <boxGeometry args={[0.45, 0.35, LANE_END + 14]} />
            <meshStandardMaterial color={L.cap} roughness={0.5} />
          </mesh>
          {[1, 2].map((n) => (
            <mesh key={n} rotation={[-Math.PI / 2, 0, 0]} position={[s * n * (LANE_HALF * 2 + 1.5), 0, LANE_END / 2]}>
              <planeGeometry args={[LANE_HALF * 2, LANE_END]} />
              <meshStandardMaterial map={wood.lane} color={L.others} roughness={0.3} />
            </mesh>
          ))}
        </React.Fragment>
      ))}
      {/* The pit's curtain, the lit wall over it, and the stand above. */}
      <mesh position={[0, 1.3, LANE_END + 1.2]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[30, 2.6]} />
        <meshStandardMaterial color={L.curtain} roughness={1} />
      </mesh>
      <mesh position={[0, 8.4, LANE_END + 1.3]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[ROOM_HALF * 2, 11.6]} />
        {/* Unlit: the lights are behind it, so a lit wall came out grey. */}
        <meshBasicMaterial color={L.wall} />
      </mesh>
      <mesh position={[0, 2.68, LANE_END + 1.25]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[30, 0.16]} />
        <meshBasicMaterial color={L.strip} />
      </mesh>
      <WallBoard sign={sign} sponsor={sponsor ?? null} leader={leader ?? null} trim={L.trim} line={L.line} />
      <Room L={L} />
      <Stand steps={L.steps} />

      {/* The pins: standing on their spots, or where the replay has them. */}
      {PIN_SPOTS.map((sp, i) => {
        const p = i + 1;
        const m = movingBy.get(p);
        if (!m && !isUp(standing, p)) return null;
        return <Pin key={p} geo={pinGeo} spot={sp} m={m ?? null} line={L.line} />;
      })}

      <Hound x={bx + 1.25} throwing={pose === 'throw'} line={L.line} />
      {!hideBall && <Ball bx={bx} ball={ball ?? null} heavy={!!heavy} line={L.line} />}
      {guide &&
        Array.from({ length: 9 }, (_, k) => (
          <mesh key={k} position={[bx, 0.01, 2.2 + k * 2.2]}>
            <boxGeometry args={[0.07, 0.01, 0.9]} />
            <meshBasicMaterial color="#7b6ee0" transparent opacity={0.8} />
          </mesh>
        ))}
    </>
  );
}

// The boards (Steve, Dec 2026: "start on ballpark, Golf, Putt-Putt and Kennel
// Lanes"): 39 maple boards across with their grain and joints (texKit's
// boardsTint, light so each look's colours tint it), one tile 15 ft along;
// the approach and the pin deck the same boards. No canvas on a phone: the
// texture is painted into pixels once a session.
function useWood() {
  return useMemo(() => {
    const t = boardsTint();
    const W = LANE_HALF * 2;
    return {
      lane: tintTex(t, 1, LANE_END / 15),
      deck: tintTex(t, 1, (LANE_END - HEAD_Z + 2.5) / 15),
      approach: tintTex(t, (W + 1.6) / W, 14 / 15),
    };
  }, []);
}

function Pin({ geo, spot, m, line }: { geo: THREE.BufferGeometry; spot: { x: number; y: number }; m: MovingPin | null; line: string }) {
  const x = m ? m.x : spot.x;
  const y = m ? m.y : spot.y;
  const fall = m ? m.fall : 0;
  // Falls the way it's going: the axis across its path, flat at fall 1. A
  // new value each time, as R3F only applies a prop that changed.
  const q = new THREE.Quaternion();
  if (fall > 0) {
    const dx = X(x - spot.x);
    const dz = Z(y - spot.y);
    const len = Math.hypot(dx, dz);
    const axis = len > 0.001 ? new THREE.Vector3(dz / len, 0, -dx / len) : new THREE.Vector3(1, 0, 0);
    q.setFromAxisAngle(axis, fall * (Math.PI / 2));
  }
  return (
    <group position={[X(x), 0, HEAD_Z + Z(y)]} quaternion={[q.x, q.y, q.z, q.w]}>
      <mesh geometry={geo}>
        <meshStandardMaterial color="#ffffff" roughness={0.25} />
      </mesh>
      <Hull geo={geo} color={line} scale={[1.1, 1.025, 1.1]} />
      {[0.88, 0.96].map((sy) => (
        <mesh key={sy} position={[0, sy, 0]}>
          <cylinderGeometry args={[0.072, 0.072, 0.035, 16]} />
          <meshStandardMaterial color="#e5484d" roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function Ball({ bx, ball, heavy, line }: { bx: number; ball: { x: number; y: number } | null; heavy: boolean; line: string }) {
  // In the hound's care on the line until it rolls; in the gutter it drops.
  const gutter = !!ball && Math.abs(ball.x) > 21.5;
  const px = ball ? X(ball.x) : bx;
  const pz = ball ? Z(ball.y) : 0.4;
  const py = gutter ? BALL_R - 0.22 : BALL_R;
  return (
    <group position={[px, 0, pz]}>
      <group position={[0, py, 0]} rotation={[pz / BALL_R, 0, 0]}>
        <mesh>
          <sphereGeometry args={[BALL_R, 28, 20]} />
          <meshStandardMaterial color={heavy ? '#1d1846' : '#3a2f7a'} roughness={0.18} metalness={0.15} />
        </mesh>
        <mesh scale={1.07}>
          <sphereGeometry args={[BALL_R, 20, 14]} />
          <meshBasicMaterial color={line} side={THREE.BackSide} />
        </mesh>
        {/* The finger holes, turning with it, so it's seen rolling. */}
        {[-0.06, 0.06, 0].map((dx, i) => (
          <mesh key={i} position={[dx, BALL_R * 0.99, i === 2 ? 0.09 : 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.03, 10]} />
            <meshBasicMaterial color="#0b0a14" />
          </mesh>
        ))}
      </group>
      {!gutter && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
          <circleGeometry args={[BALL_R * 0.95, 20]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.25} />
        </mesh>
      )}
    </group>
  );
}

// Your hound, left of its line, seen from behind: purple shirt, floppy ears.
function Hound({ x, throwing, line }: { x: number; throwing: boolean; line: string }) {
  const fur = '#e0b27a';
  return (
    <group position={[x, 0, -0.2]} scale={0.8}>
      <group rotation={[throwing ? 0.35 : 0, 0, 0]}>
        <mesh position={[0, 1.55, 0]}>
          <cylinderGeometry args={[0.42, 0.5, 1.3, 16]} />
          <meshStandardMaterial color="#7b6ee0" roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.55, 0]} scale={[1.07, 1.03, 1.07]}>
          <cylinderGeometry args={[0.42, 0.5, 1.3, 16]} />
          <meshBasicMaterial color={line} side={THREE.BackSide} />
        </mesh>
        <mesh position={[0, 2.55, 0]}>
          <sphereGeometry args={[0.42, 20, 16]} />
          <meshStandardMaterial color={fur} roughness={0.8} />
        </mesh>
        <mesh position={[0, 2.55, 0]} scale={1.07}>
          <sphereGeometry args={[0.42, 16, 12]} />
          <meshBasicMaterial color={line} side={THREE.BackSide} />
        </mesh>
        {/* Floppy ears, hanging down the sides of the head. */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.4, 2.36, 0.02]} rotation={[0, 0, s * 0.12]}>
            <boxGeometry args={[0.14, 0.62, 0.28]} />
            <meshStandardMaterial color="#9a6a3a" roughness={0.8} />
          </mesh>
        ))}
        {/* Arms: the right one (screen right, -X) swings the ball through. */}
        {[-1, 1].map((s) => (
          <mesh
            key={s}
            position={[s * 0.56, 1.62, s < 0 && throwing ? 0.3 : 0]}
            rotation={[s < 0 && throwing ? -1.2 : 0, 0, s * 0.12]}
          >
            <cylinderGeometry args={[0.13, 0.12, 1.0, 10]} />
            <meshStandardMaterial color={fur} roughness={0.8} />
          </mesh>
        ))}
      </group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.22, 0.45, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.9, 10]} />
          <meshStandardMaterial color="#2b2a3a" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 1.0, -0.45]} rotation={[-0.9, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.1, 0.6, 8]} />
        <meshStandardMaterial color={fur} roughness={0.8} />
      </mesh>
    </group>
  );
}

const SHIRTS = ['#7b6ee0', '#ffd24a', '#e5484d', '#4f9fe0', '#46b37a', '#f08a24'];
function Stand({ steps }: { steps: string }) {
  const fans = useMemo(() => {
    const out: { x: number; row: number; c: string; fur: string }[] = [];
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 18; k++) {
        if ((k * 7 + row * 3) % 5 === 0) continue;
        out.push({ x: -15 + k * 1.75 + (row % 2) * 0.6, row, c: SHIRTS[(k + row) % SHIRTS.length], fur: (k + row) % 3 ? '#d9a96a' : '#9a6a3a' });
      }
    return out;
  }, []);
  return (
    <group position={[0, 12.6, LANE_END + 3]} scale={0.6}>
      {[0, 1, 2, 3].map((row) => (
        <mesh key={row} position={[0, 3.2 + row * 1.1, row * 1.4]}>
          <boxGeometry args={[34, 0.6, 1.4]} />
          <meshStandardMaterial color={steps} roughness={0.8} />
        </mesh>
      ))}
      {fans.map((f, i) => (
        <group key={i} position={[f.x, 3.95 + f.row * 1.1, f.row * 1.4]}>
          <mesh>
            <boxGeometry args={[0.8, 0.9, 0.5]} />
            <meshStandardMaterial color={f.c} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.7, 0]}>
            <sphereGeometry args={[0.3, 10, 8]} />
            <meshStandardMaterial color={f.fur} roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// The outline: the same shape a little bigger, its inside showing, in the
// look's line colour, so the pins, the ball and the hound read like
// LaneArt's cartoon ones.
function Hull({ geo, color, scale }: { geo: THREE.BufferGeometry; color: string; scale: [number, number, number] }) {
  return (
    <mesh geometry={geo} scale={scale}>
      <meshBasicMaterial color={color} side={THREE.BackSide} />
    </mesh>
  );
}

// The alley's room: side walls from behind the approach to the far wall,
// a stripe of trim along them, and trim round the top of the far wall.
const ROOM_HALF = 12.6;
const ROOM_H = 14.2;
function Room({ L }: { L: Look }) {
  const z0 = -15;
  const z1 = LANE_END + 1.3;
  // Cinderblock relief (texKit's block, a block 16 in): only its normal map,
  // so the joints catch the light and each look keeps its own colour (its
  // colour map turned Fun's yellow olive).
  const wall = useMemo(() => {
    const b = block(11);
    return { normal: b.normal ? tintTex(b.normal, (z1 - z0) / b.ft, ROOM_H / b.ft) : null };
  }, [z0, z1]);
  return (
    <>
      {[-1, 1].map((s) => (
        <React.Fragment key={s}>
          <mesh position={[s * ROOM_HALF, ROOM_H / 2, (z0 + z1) / 2]} rotation={[0, (-s * Math.PI) / 2, 0]}>
            <planeGeometry args={[z1 - z0, ROOM_H]} />
            <meshStandardMaterial color={L.sideWall} normalMap={wall.normal} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[s * (ROOM_HALF - 0.05), 3, (z0 + z1) / 2]}>
            <boxGeometry args={[0.1, 0.5, z1 - z0]} />
            <meshBasicMaterial color={L.trim} />
          </mesh>
          <mesh position={[s * (ROOM_HALF - 0.2), ROOM_H / 2, z1 - 0.1]}>
            <boxGeometry args={[0.5, ROOM_H, 0.3]} />
            <meshBasicMaterial color={L.trim} />
          </mesh>
        </React.Fragment>
      ))}
      <mesh position={[0, ROOM_H, z1 - 0.1]}>
        <boxGeometry args={[ROOM_HALF * 2, 0.5, 0.3]} />
        <meshBasicMaterial color={L.trim} />
      </mesh>
    </>
  );
}

// The frames board and the sign on the wall over the pins, in LED dots
// (ledBoard.ts), high enough to read from the line. Unlit and out of the
// fog, so they glow like a scoreboard.
function useLed(p: Pixels) {
  return useMemo(() => {
    const tex = new THREE.DataTexture(p.data, p.w, p.h, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }, [p]);
}

function WallBoard({
  sign,
  sponsor,
  leader,
  trim,
  line,
}: {
  sign: string;
  sponsor: { name: string; color: string } | null;
  leader: Lane3DProps['leader'];
  trim: string;
  line: string;
}) {
  const label = leader ? (leader.isMe ? 'YOU LEAD' : 'LEADING') : sponsor ? sponsor.name : 'KENNEL LANES';
  const name = leader ? `${leader.name.slice(0, 12)} ${leader.total}` : 'NO GAMES YET';
  const framesKey = JSON.stringify(leader?.frames ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const boardPx = useMemo(() => drawBoard(label, name, leader?.frames ?? []), [label, name, framesKey]);
  const signText = sign === 'HOUND' && sponsor ? sponsor.name : sign;
  const signBg = sign === 'HOUND' ? (sponsor?.color ?? '#6a4fd3') : '#ffd24a';
  const signPx = useMemo(() => drawSign(signText, signBg, sign === 'HOUND' ? '#ffffff' : '#1d1c2b'), [signText, signBg, sign]);
  const boardTex = useLed(boardPx);
  const signTex = useLed(signPx);
  // Inside the side walls (the board was 30 ft, the room 25: its ends hid).
  const bw = ROOM_HALF * 2 - 1.4;
  // The sign at the board's dot size (0.15 ft a dot), never wider than it.
  const dot = Math.min(0.15, bw / signPx.w);
  const sw = signPx.w * dot;
  const sh = SIGN_H * dot;
  return (
    <group position={[0, 0, LANE_END + 1.2]} rotation={[0, Math.PI, 0]}>
      {/* Bezels behind the board and the sign, in the look's trim. */}
      <mesh position={[0, 10.2, -0.03]}>
        <planeGeometry args={[bw + 1, (bw * BOARD_H) / BOARD_W + 1]} />
        <meshBasicMaterial color={trim} fog={false} />
      </mesh>
      <mesh position={[0, 6.8, -0.03]}>
        <planeGeometry args={[sw + 0.5, sh + 0.5]} />
        <meshBasicMaterial color={line} fog={false} />
      </mesh>
      <mesh position={[0, 10.2, 0]}>
        <planeGeometry args={[bw, (bw * BOARD_H) / BOARD_W]} />
        <meshBasicMaterial map={boardTex} fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 6.8, 0]}>
        <planeGeometry args={[sw, sh]} />
        <meshBasicMaterial map={signTex} fog={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

// The camera: over your hound's right shoulder at the line, then riding
// behind the ball, then (zoom, from LanesScreen) in on the pins.
function CameraRig({ bx, ball, zoom }: { bx: number; ball: { x: number; y: number } | null; zoom: number }) {
  const { camera } = useThree();
  const target = useRef({ pos: new THREE.Vector3(bx * 0.35 + 0.2, 3.6, -9), look: new THREE.Vector3(bx * 0.15, -0.8, 40) });
  const look = useRef(new THREE.Vector3(bx * 0.4, 0.2, 26));
  const props = useRef({ bx, ball, zoom });
  props.current = { bx, ball, zoom };
  useFrame((_, dt) => {
    const { bx: b, ball: bl, zoom: z } = props.current;
    const pos = new THREE.Vector3();
    const at = new THREE.Vector3();
    if (bl) {
      const zb = Z(bl.y);
      const xb = X(bl.x);
      // Far enough back that it starts behind your hound, not beside it
      // (Steve's video: the hound filled the left half as the ball left).
      pos.set(xb * 0.5, 2.4 - 0.01 * Math.min(zb, 44), Math.min(zb, 44) - 7.5);
      at.set(xb * 0.3, 0.3, Math.min(zb, 44) + 14);
    } else if (z > 0) {
      pos.set(0, 3.0, 51.5);
      at.set(0, 0.3, 61.5);
    } else {
      // Near the middle, not following your hound along the line, so a move
      // along it shows (Steve's video, Dec 2026: the board changed and the
      // picture didn't).
      // Tipped down a little, so the ball on the line sits above the hint.
      // restCamera3D (lanesAim.ts) is this same place: a swipe is read
      // through it, so change them together.
      pos.set(b * 0.35 + 0.2, 3.6, -9);
      at.set(b * 0.15, -0.8, 40);
    }
    const e = z * z * (3 - 2 * z);
    if (e > 0) {
      pos.lerp(new THREE.Vector3(0, 3.0, 51.5), e);
      at.lerp(new THREE.Vector3(0, 0.3, 61.5), e);
    }
    target.current.pos.copy(pos);
    target.current.look.copy(at);
    // Close behind a rolling ball (it covers the lane in 1.6 s; at 6 the
    // camera fell behind and caught up at the pins), gentler otherwise.
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * (bl ? 14 : 4));
    camera.position.lerp(target.current.pos, k);
    look.current.lerp(target.current.look, k);
    camera.lookAt(look.current);
  });
  return null;
}

