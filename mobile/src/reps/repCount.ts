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

type Metric = 'elbow' | 'knee' | 'kneeMin' | 'hip' | 'handsUp';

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
    pose: { metric: 'elbow', startAbove: true, start: 150, mid: 100, cue: 'A little lower: chest to fist height' },
    motionHint: null,
    cameraHint: 'Set the phone on the floor a few feet to your side, so it sees all of you.',
  },
  {
    id: 'squats',
    name: 'Squats',
    methods: ['camera', 'motion'],
    pose: { metric: 'knee', startAbove: true, start: 160, mid: 110, cue: 'Sit back a little deeper' },
    motionHint: 'Hold the phone against your chest, or keep it in a front pocket.',
    cameraHint: 'Prop the phone up to your side, about hip height, a few steps away.',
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
    pose: { metric: 'kneeMin', startAbove: true, start: 160, mid: 110, cue: 'Drop the back knee a little more' },
    motionHint: 'Keep the phone in a front pocket.',
    cameraHint: 'Prop the phone up to your side, about hip height, a few steps away.',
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
}

export const newPoseCounter = (): PoseCounterState => ({ reps: 0, phase: 'unknown', smoothed: null, furthest: null, cue: null, depth: 0, seenAt: 0, shallow: 0 });

export function poseStep(st: PoseCounterState, ex: Exercise, k: Keypoints, t: number): PoseCounterState {
  const rule = ex.pose;
  if (!rule) return st;
  const raw = poseMetric(k, rule.metric);
  if (raw == null) return { ...st, smoothed: st.smoothed };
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
  return { reps, phase, smoothed: v, furthest, cue, depth, seenAt: t, shallow };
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
