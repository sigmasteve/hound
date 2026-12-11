// Counting reps (0317): the exercises, and two counters that turn a stream
// of numbers into reps. The camera's comes from your pose (MoveNet's 17
// points: angles at the elbow, knee and hip, or how high your hands are);
// the motion one from the phone's accelerometer. Pure, so both are tested
// off the phone (and the same rules can run anywhere).

export type RepMethod = 'camera' | 'motion';

// MoveNet's points: [y, x, score] each, 0..1.
export const KP = {
  nose: 0,
  lShoulder: 5,
  rShoulder: 6,
  lElbow: 7,
  rElbow: 8,
  lWrist: 9,
  rWrist: 10,
  lHip: 11,
  rHip: 12,
  lKnee: 13,
  rKnee: 14,
  lAnkle: 15,
  rAnkle: 16,
} as const;
export type Keypoints = Float32Array | number[]; // 17 × [y, x, score]

type Metric = 'elbow' | 'knee' | 'kneeMin' | 'hip' | 'handsUp' | 'squat' | 'lunge' | 'pushup';

export interface Exercise {
  id: string;
  name: string;
  methods: RepMethod[];
  // How the camera counts it: the metric, where a rep starts and how far it
  // has to go (degrees, or torso lengths for handsUp). startAbove: the rep
  // starts with the metric high (an arm straight) and goes low.
  pose: { metric: Metric; startAbove: boolean; start: number; mid: number; cue: string } | null;
  // Where the phone goes for the motion counter.
  motionHint: string | null;
  cameraHint: string;
}

export const EXERCISES: Exercise[] = [
  {
    id: 'pushups',
    name: 'Push-ups',
    methods: ['camera'],
    // Side on or facing the phone (Steve, Dec 2026: "Not counting", filmed
    // from the front: the elbow's angle on screen went 160° to 144°, never
    // 100°). See pushDepth.
    pose: { metric: 'pushup', startAbove: false, start: 0.15, mid: 0.45, cue: 'A little lower: chest to fist height' },
    motionHint: null,
    cameraHint: 'Set the phone on the floor a few steps away, in front of you or to your side, so it sees your head and hands all the way down.',
  },
  {
    id: 'squats',
    name: 'Squats',
    methods: ['camera', 'motion'],
    // Side on or facing the phone (Steve, Dec 2026: "All of these are good
    // squats", filmed from the front: the knee's angle on screen hardly
    // changes then, so none counted). See squatDepth.
    pose: { metric: 'squat', startAbove: false, start: 0.15, mid: 0.35, cue: 'Sit back a little deeper' },
    motionHint: 'Hold the phone against your chest, or keep it in a front pocket.',
    cameraHint: 'Prop the phone up facing you or to your side, a few steps away, so it sees you head to toe.',
  },
  {
    id: 'situps',
    name: 'Sit-ups',
    methods: ['camera'],
    pose: { metric: 'hip', startAbove: true, start: 110, mid: 75, cue: 'All the way up' },
    motionHint: null,
    cameraHint: 'Set the phone on the floor to your side, so it sees you lying down.',
  },
  {
    id: 'jacks',
    name: 'Jumping jacks',
    methods: ['camera', 'motion'],
    pose: { metric: 'handsUp', startAbove: false, start: -0.3, mid: 0.3, cue: 'Hands all the way up' },
    motionHint: 'Keep the phone in a zipped pocket or an arm band.',
    cameraHint: 'Prop the phone up facing you, far enough back to see your hands over your head.',
  },
  {
    id: 'curls',
    name: 'Dumbbell curls',
    methods: ['motion', 'camera'],
    pose: { metric: 'elbow', startAbove: true, start: 140, mid: 60, cue: 'Squeeze to the top' },
    motionHint: 'Hold the phone against the dumbbell, screen out, or strap it to your forearm.',
    cameraHint: 'Prop the phone up to your side, so it sees your arm.',
  },
  {
    id: 'press',
    name: 'Shoulder press',
    methods: ['motion', 'camera'],
    pose: { metric: 'handsUp', startAbove: false, start: 0.15, mid: 0.7, cue: 'Press all the way up' },
    motionHint: 'Hold the phone against the weight, or strap it to your forearm.',
    cameraHint: 'Prop the phone up facing you, far enough back to see your hands overhead.',
  },
  {
    id: 'lunges',
    name: 'Lunges',
    methods: ['camera', 'motion'],
    pose: { metric: 'lunge', startAbove: false, start: 0.15, mid: 0.35, cue: 'Drop the back knee a little more' },
    motionHint: 'Keep the phone in a front pocket.',
    cameraHint: 'Prop the phone up facing you or to your side, a few steps away, so it sees you head to toe.',
  },
];

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id) ?? EXERCISES[0];

// ── The camera ──

const MIN_SCORE = 0.3;
function pt(k: Keypoints, i: number): { x: number; y: number; s: number } {
  return { y: k[i * 3], x: k[i * 3 + 1], s: k[i * 3 + 2] };
}
function angle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d === 0) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180) / Math.PI;
}
// The joint's angle on the side the camera sees best (both points' scores).
function sideAngle(k: Keypoints, l: [number, number, number], r: [number, number, number]): number | null {
  const sides = [l, r]
    .map(([a, b, c]) => ({ a: pt(k, a), b: pt(k, b), c: pt(k, c) }))
    .filter((s) => s.a.s > MIN_SCORE && s.b.s > MIN_SCORE && s.c.s > MIN_SCORE)
    .sort((p, q) => q.a.s + q.b.s + q.c.s - (p.a.s + p.b.s + p.c.s));
  return sides.length ? angle(sides[0].a, sides[0].b, sides[0].c) : null;
}

export function poseMetric(k: Keypoints, metric: Metric): number | null {
  switch (metric) {
    case 'elbow':
      return sideAngle(k, [KP.lShoulder, KP.lElbow, KP.lWrist], [KP.rShoulder, KP.rElbow, KP.rWrist]);
    case 'knee':
      return sideAngle(k, [KP.lHip, KP.lKnee, KP.lAnkle], [KP.rHip, KP.rKnee, KP.rAnkle]);
    case 'kneeMin': {
      const a = [
        [KP.lHip, KP.lKnee, KP.lAnkle],
        [KP.rHip, KP.rKnee, KP.rAnkle],
      ]
        .map(([h, kn, an]) => ({ h: pt(k, h), k: pt(k, kn), a: pt(k, an) }))
        .filter((s) => s.h.s > MIN_SCORE && s.k.s > MIN_SCORE && s.a.s > MIN_SCORE)
        .map((s) => angle(s.h, s.k, s.a));
      return a.length ? Math.min(...a) : null;
    }
    case 'hip':
      return sideAngle(k, [KP.lShoulder, KP.lHip, KP.lKnee], [KP.rShoulder, KP.rHip, KP.rKnee]);
    case 'pushup':
    case 'squat':
    case 'lunge':
      return null; // needs where you stand: squatDepth, in poseStep
    case 'handsUp': {
      // How far the higher wrist is above the shoulders, in torso lengths.
      const ls = pt(k, KP.lShoulder);
      const rs = pt(k, KP.rShoulder);
      const lh = pt(k, KP.lHip);
      const rh = pt(k, KP.rHip);
      if (ls.s < MIN_SCORE || rs.s < MIN_SCORE) return null;
      const shoulderY = (ls.y + rs.y) / 2;
      const hips = [lh, rh].filter((h) => h.s > MIN_SCORE);
      const torso = hips.length ? Math.abs(hips.reduce((a, h) => a + h.y, 0) / hips.length - shoulderY) : 0.25;
      const wrists = [pt(k, KP.lWrist), pt(k, KP.rWrist)].filter((w) => w.s > MIN_SCORE);
      if (!wrists.length || torso < 0.02) return null;
      return (shoulderY - Math.min(...wrists.map((w) => w.y))) / torso;
    }
  }
}

export interface PoseCounterState {
  reps: number;
  phase: 'start' | 'mid' | 'unknown';
  smoothed: number | null;
  // The furthest the current rep went (for the cue), and the cue to show.
  furthest: number | null;
  cue: string | null;
  // 0 at the start of a rep, 1 at its far end (the depth bar).
  depth: number;
  seenAt: number;
  // Reps that turned back before the far end (each one showed the cue):
  // the coach's "lower!", and a × among the paw stamps.
  shallow: number;
  // Squats and lunges: where you stand (squatDepth).
  stand?: Stand | null;
  // Push-ups: the top of the rep (pushDepth).
  top?: PushTop | null;
}

export const newPoseCounter = (): PoseCounterState => ({ reps: 0, phase: 'unknown', smoothed: null, furthest: null, cue: null, depth: 0, seenAt: 0, shallow: 0, stand: null, top: null });

// ── Squats and lunges, side on or facing the phone ──
//
// Side on, the knee's angle shows the squat (160° standing, 110° deep).
// Facing the phone it hardly changes (the thighs point at the camera), but
// you drop: in Steve's front-on set (Dec 2026) the shoulders went down 0.7
// to 1.3 torso lengths and the hips 0.3 to 0.85 at the bottom, against how
// he stood. So a squat's depth is whichever says more: the knee's bend, or
// the drop of your shoulders and hips (their average, in torso lengths, from
// where you stand), as long as the hips drop too (a bow at the waist drops
// only the shoulders). Depth 0 is standing, 0.35 a squat that counts; the
// knee's 160° to 110° maps onto 0 to 0.4, so side on counts a little before
// 110° as before.
export interface Stand {
  sy: number; // shoulders' height standing (0 top .. 1 bottom)
  hy: number; // hips'
  torso: number; // shoulders to hips, standing
}
const KNEE_TOP = 160;
const KNEE_DEEP = 110;
const DEEP = 0.4;
const HIPS_MUST_DROP = 0.12;

function center(k: Keypoints, a: number, b: number): number | null {
  const p = [pt(k, a), pt(k, b)].filter((q) => q.s > MIN_SCORE);
  return p.length ? p.reduce((t, q) => t + q.y, 0) / p.length : null;
}

export function squatDepth(k: Keypoints, metric: 'squat' | 'lunge', stand: Stand | null | undefined): { depth: number | null; stand: Stand | null } {
  const knee = poseMetric(k, metric === 'squat' ? 'knee' : 'kneeMin');
  const kneeDepth = knee == null ? null : ((KNEE_TOP - knee) / (KNEE_TOP - KNEE_DEEP)) * DEEP;
  const sy = center(k, KP.lShoulder, KP.rShoulder);
  const hy = center(k, KP.lHip, KP.rHip);
  if (sy == null || hy == null || hy - sy < 0.02) return { depth: kneeDepth, stand: stand ?? null };
  let st = stand ?? { sy, hy, torso: hy - sy };
  const dropS = (sy - st.sy) / st.torso;
  const dropH = (hy - st.hy) / st.torso;
  let drop = (dropS + dropH) / 2;
  if (dropH < HIPS_MUST_DROP) drop = Math.min(drop, DEEP * 0.75);
  // Standing follows you up at once and down slowly (stepping back, the
  // phone settling), and the torso is learned while you stand.
  const up = (base: number, now: number) => (now < base ? base * 0.6 + now * 0.4 : base * 0.995 + now * 0.005);
  const standing = drop < 0.1;
  st = { sy: up(st.sy, sy), hy: up(st.hy, hy), torso: standing ? st.torso * 0.9 + (hy - sy) * 0.1 : st.torso };
  const depth = kneeDepth == null ? drop : Math.max(drop, kneeDepth);
  return { depth, stand: st };
}

// ── Push-ups, side on or facing the phone ──
//
// Side on, the elbow's angle shows the push-up (150° up, 100° down). Facing
// the phone it hardly changes (the arms bend toward the camera), but either
// way your shoulders come down to your hands: depth is how much of the gap
// between them (shoulders to wrists, up and down the picture) has gone, from
// the top of the rep, or the elbow's bend if that says more. 0 is the top,
// 0.45 counts (a chest-to-fist push-up closes it by 0.6 to 0.7). The wrists
// are the anchor: if they move (you got up, picked the phone up) the drop
// isn't read. Facing a phone set close, you fill the picture at the bottom
// and the points go (Steve's set, Dec 2026): see poseStep.
export interface PushTop {
  sy: number; // shoulders' height at the top (0 top .. 1 bottom)
  wy: number; // wrists'
  share: number; // how wide the shoulders were, last seen (a share of the frame)
}
const ELBOW_TOP = 150;
const ELBOW_DEEP = 100;
const PUSH_DEEP = 0.5;

export function pushDepth(k: Keypoints, top: PushTop | null | undefined): { depth: number | null; top: PushTop | null } {
  const elbow = poseMetric(k, 'elbow');
  const elbowDepth = elbow == null ? null : ((ELBOW_TOP - elbow) / (ELBOW_TOP - ELBOW_DEEP)) * PUSH_DEEP;
  const sy = center(k, KP.lShoulder, KP.rShoulder);
  const wy = center(k, KP.lWrist, KP.rWrist);
  const ls = pt(k, KP.lShoulder);
  const rs = pt(k, KP.rShoulder);
  const share = ls.s > MIN_SCORE && rs.s > MIN_SCORE ? Math.abs(ls.x - rs.x) : top?.share ?? 0;
  if (sy == null || wy == null || wy - sy < 0.03) return { depth: elbowDepth, top: top ? { ...top, share } : null };
  let t = top ?? { sy, wy, share };
  // Hands moved: start again from here.
  if (Math.abs(wy - t.wy) > 0.12) t = { sy, wy, share };
  const gap = t.wy - t.sy;
  const drop = gap > 0.03 ? 1 - (wy - sy) / gap : 0;
  // The top follows you up at once and down slowly (the phone settling).
  const up = (base: number, now: number) => (now < base ? base * 0.6 + now * 0.4 : base * 0.995 + now * 0.005);
  t = { sy: up(t.sy, sy), wy: t.wy * 0.9 + wy * 0.1, share };
  const depth = elbowDepth == null ? drop : Math.max(drop, elbowDepth);
  return { depth, top: t };
}

// Close to the phone, where a rep that's well on its way down and then
// leaves the picture has gone down past it.
const CLOSE_SHARE = 0.35;

export function poseStep(st: PoseCounterState, ex: Exercise, k: Keypoints, t: number): PoseCounterState {
  const rule = ex.pose;
  if (!rule) return st;
  let stand = st.stand ?? null;
  let top = st.top ?? null;
  let raw: number | null;
  if (rule.metric === 'squat' || rule.metric === 'lunge') {
    const r = squatDepth(k, rule.metric, stand);
    raw = r.depth;
    stand = r.stand;
  } else if (rule.metric === 'pushup') {
    const r = pushDepth(k, top);
    raw = r.depth;
    top = r.top;
  } else raw = poseMetric(k, rule.metric);
  if (raw == null) {
    // A push-up past halfway that leaves the picture went down past it
    // (you filled the frame): the bottom, once you come back up.
    const span = rule.mid - rule.start;
    const gone = rule.metric === 'pushup' && st.phase === 'start' && st.smoothed != null && (st.smoothed - rule.start >= span * 0.8 || (st.smoothed - rule.start >= span * 0.4 && (top?.share ?? 0) >= CLOSE_SHARE));
    if (gone) return { ...st, phase: 'mid', cue: null, furthest: null, depth: 1, stand, top };
    return { ...st, smoothed: st.smoothed, stand, top };
  }
  const v = st.smoothed == null ? raw : st.smoothed * 0.5 + raw * 0.5;
  // "past" a threshold in the rep's direction.
  const atStart = rule.startAbove ? v >= rule.start : v <= rule.start;
  const atMid = rule.startAbove ? v <= rule.mid : v >= rule.mid;
  const depth = Math.max(0, Math.min(1, (v - rule.start) / (rule.mid - rule.start)));
  let { reps, phase, furthest, cue, shallow } = st;
  const further = (a: number, b: number | null) => (b == null ? a : rule.startAbove ? Math.min(a, b) : Math.max(a, b));
  if (phase === 'unknown') {
    if (atStart) phase = 'start';
  } else if (phase === 'start') {
    if (!atStart) furthest = further(v, furthest);
    if (atMid) {
      phase = 'mid';
      cue = null;
    } else if (atStart && furthest != null) {
      // Back to the start without getting there: say how to.
      const halfway = (rule.start + rule.mid) / 2;
      if (rule.startAbove ? furthest < halfway + (rule.start - rule.mid) * 0.25 : furthest > halfway - (rule.mid - rule.start) * 0.25) {
        cue = rule.cue;
        shallow += 1;
      }
      furthest = null;
    }
  } else if (phase === 'mid' && atStart) {
    phase = 'start';
    reps += 1;
    furthest = null;
  }
  return { reps, phase, smoothed: v, furthest, cue, depth, seenAt: t, shallow, stand, top };
}

// ── The phone's motion ──

export interface MotionCounterState {
  reps: number;
  t0: number | null;
  g: [number, number, number] | null; // gravity, slowly followed
  mean: number;
  amp: number;
  high: boolean;
  lastRepAt: number;
  // The last few rep intervals (for up / down timing).
  lastUpMs: number | null;
  lastDownMs: number | null;
  peakAt: number;
  troughAt: number;
  trace: number[];
}

export const newMotionCounter = (): MotionCounterState => ({
  reps: 0,
  t0: null,
  g: null,
  mean: 0,
  amp: 0,
  high: false,
  lastRepAt: 0,
  lastUpMs: null,
  lastDownMs: null,
  peakAt: 0,
  troughAt: 0,
  trace: [],
});

// One accelerometer reading (in g, gravity included) at t ms. The signal
// is the acceleration along gravity's direction (followed slowly, so a curl
// that turns the phone still swings it): a rep is the signal rising well
// above its running middle after dropping below it, at least 0.6 s apart.
export function motionStep(st: MotionCounterState, x: number, y: number, z: number, t: number): MotionCounterState {
  const g: [number, number, number] = st.g ? [st.g[0] * 0.97 + x * 0.03, st.g[1] * 0.97 + y * 0.03, st.g[2] * 0.97 + z * 0.03] : [x, y, z];
  const gl = Math.hypot(...g) || 1;
  const s = (x * g[0] + y * g[1] + z * g[2]) / gl;
  const t0 = st.t0 ?? t;
  const mean = st.t0 == null ? s : st.mean * 0.97 + s * 0.03;
  const amp = st.amp * 0.97 + Math.abs(s - mean) * 0.03;
  let { reps, high, lastRepAt, lastUpMs, lastDownMs, peakAt, troughAt } = st;
  const warm = t - t0 > 1200;
  const strong = amp > 0.04;
  if (!high && warm && strong && s > mean + amp * 0.9) {
    high = true;
    if (t - lastRepAt >= 600) {
      if (lastRepAt > 0 || reps > 0) {
        lastUpMs = troughAt ? t - troughAt : null;
      }
      reps += 1;
      lastRepAt = t;
    }
    peakAt = t;
  } else if (high && s < mean - amp * 0.4) {
    high = false;
    lastDownMs = peakAt ? t - peakAt : null;
    troughAt = t;
  }
  const trace = st.trace.length >= 120 ? [...st.trace.slice(1), s - mean] : [...st.trace, s - mean];
  return { reps, t0, g, mean, amp, high, lastRepAt, lastUpMs, lastDownMs, peakAt, troughAt, trace };
}
