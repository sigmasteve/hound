// Kennel Lanes: where a swipe points on the lane itself (Steve, Dec 2026:
// "see the line I draw and the ball doesn't go that way").
//
// The lane is drawn in perspective, so an angle on the flat screen is not
// the angle on the lane: a line from the ball to the head pin is tilted a
// few degrees on screen and under one on the lane. So the swipe's points
// go back through the same view that draws the lane (the 3D camera at the
// line, or LaneArt's project()), and the ball is aimed to finish where the
// line you drew reaches the pins. LaneSwipe also draws the path the ball
// will take while you drag, worked out with the server's own formula
// (lanes_lane in 0313: only its small per-ball wobble is left out).
//
// Lane inches: x from the middle (+ right), y from the foul line, the
// head pin at 720.

import { perspective } from '../components/perspective';

export interface LanePt {
  x: number;
  y: number;
}

export interface LaneProjector {
  // Screen (px in the lane's view) to the lane; null above the horizon.
  toLane(sx: number, sy: number): LanePt | null;
  // The lane to the screen; null behind the camera.
  toScreen(x: number, y: number): LanePt | null;
}

export const HEAD_PIN_Y = 720;
export const boardX = (board: number) => (20 - board) * 1.064;

// ── 3D: the camera at the line (Lane3D's CameraRig when nothing is rolling) ──

export const LANE3D_FOV = 34;
// Feet in the scene: + right on the lane is -X, down the lane is +Z.
export function restCamera3D(board: number): { pos: [number, number, number]; look: [number, number, number] } {
  const bx = -boardX(board) / 12;
  return { pos: [bx * 0.35 + 0.2, 3.6, -9], look: [bx * 0.15, -0.8, 40] };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// three.js's lookAt and PerspectiveCamera, worked out by hand so this runs
// on every build (three loads only on 1.3.0).
export function lane3DProjector(board: number, w: number, h: number): LaneProjector {
  const { pos, look } = restCamera3D(board);
  const zA = norm(sub(pos, look)); // the camera looks down -z
  const xA = norm(cross([0, 1, 0], zA));
  const yA = cross(zA, xA);
  const t = Math.tan((LANE3D_FOV * Math.PI) / 360);
  const aspect = w / h;
  return {
    toLane(sx, sy) {
      const nx = (sx / w) * 2 - 1;
      const ny = 1 - (sy / h) * 2;
      const cx = nx * t * aspect;
      const cy = ny * t;
      const d: V3 = [xA[0] * cx + yA[0] * cy - zA[0], xA[1] * cx + yA[1] * cy - zA[1], xA[2] * cx + yA[2] * cy - zA[2]];
      if (d[1] >= -1e-6) return null;
      const k = -pos[1] / d[1];
      const X = pos[0] + d[0] * k;
      const Z = pos[2] + d[2] * k;
      return { x: -X * 12, y: Z * 12 };
    },
    toScreen(x, y) {
      const p: V3 = [-x / 12, 0, y / 12];
      const r = sub(p, pos);
      const cz = -dot(r, zA);
      if (cz <= 0.05) return null;
      const nx = dot(r, xA) / cz / (t * aspect);
      const ny = dot(r, yA) / cz / t;
      return { x: ((nx + 1) / 2) * w, y: ((1 - ny) / 2) * h };
    },
  };
}

// ── 2D: LaneArt's view (laneView and L(), repeated here to stay free of SVG) ──

const GROUND_HALF = 34;
export function lane2DProjector(w: number, h: number): LaneProjector {
  const v = perspective(w, h, { stand: h * 0.25, a: 0.17, b: 0.46, near: 0, gap: h * 0.012, botW: w });
  return {
    toLane(sx, sy) {
      const u = (sy - v.y0) / (v.y1 - v.y0);
      if (u <= 0.001) return null;
      const gy = u / (v.b + u * (1 - v.b));
      const s = v.a + (1 - v.a) * u;
      const gx = 0.5 + (sx - v.w / 2) / (v.botW * s);
      return { x: (gx - 0.5) * 2 * GROUND_HALF, y: 780 - gy * 840 };
    },
    toScreen(x, y) {
      const gy = (780 - y) / 840;
      const u = (v.b * gy) / (1 - gy * (1 - v.b));
      const s = v.a + (1 - v.a) * u;
      return { x: v.w / 2 + (x / (2 * GROUND_HALF)) * v.botW * s, y: v.y0 + u * (v.y1 - v.y0) };
    },
  };
}

// ── The server's lane (lanes_lane, 0313), without the wobble ──

const AIM_FULL = 0.06; // the slope at aim 100
function hookShape(speed: number) {
  const yb = HEAD_PIN_Y * (0.5 + (speed - 50) / 400);
  const k = 3.0e-4 * (1.25 - speed / 200);
  return { yb, k };
}
// How far the hook carries the ball left of its line by y.
function hookDrop(hook: number, speed: number, y: number) {
  const { yb, k } = hookShape(speed);
  return 0.5 * (hook / 100) * k * Math.max(0, y - yb) ** 2;
}

// The aim that finishes at x on the head pin's row, with this hook and speed.
export function aimToFinish(board: number, xTarget: number, speed: number, hook: number): number {
  const s = (xTarget - boardX(board) + hookDrop(hook, speed, HEAD_PIN_Y)) / HEAD_PIN_Y;
  return Math.max(-100, Math.min(100, Math.round((s / AIM_FULL) * 100)));
}

// The ball's path: from the line to the pins, or to where it drops into
// the gutter.
export function lanePath(board: number, aim: number, speed: number, hook: number): LanePt[] {
  const x0 = boardX(board);
  const s = (aim / 100) * AIM_FULL;
  const out: LanePt[] = [];
  for (let y = 0; y <= HEAD_PIN_Y; y += 12) {
    const x = x0 + s * y - hookDrop(hook, speed, y);
    if (Math.abs(x) > 19.5) {
      out.push({ x: Math.sign(x) * 19.5, y });
      break;
    }
    out.push({ x, y });
  }
  return out;
}
