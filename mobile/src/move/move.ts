// Move points (0270_move_points.sql): the pure part. The guided routines
// and strength templates Hound ships, the activities' names, and how a
// day's points read. Mock-ups: claude.ai/artifact/LXZQp7xBLLJdXTGicvTojm.

export interface RoutineMove {
  name: string;
  cue: string;
}

export interface Routine {
  // Sent to the server as the session's ref; a stretch routine's id starts
  // with 'stretch' so it counts as stretching, not strength.
  id: string;
  name: string;
  short: string;
  gear: string;
  rounds: number;
  workSec: number;
  restSec: number;
  moves: RoutineMove[];
}

export const ROUTINES: Routine[] = [
  {
    id: 'full10',
    name: '10-minute full body',
    short: 'Full body',
    gear: 'Bodyweight',
    rounds: 2,
    workSec: 40,
    restSec: 20,
    moves: [
      { name: 'Squats', cue: 'Feet shoulder-width, sit back like there’s a chair behind you.' },
      { name: 'Push-ups', cue: 'Knees down is fine. Chest toward the floor, push away.' },
      { name: 'Glute bridge', cue: 'Feet flat, squeeze and lift your hips.' },
      { name: 'Plank', cue: 'Elbows under shoulders, one long straight line.' },
      { name: 'Reverse lunges', cue: 'Step back, back knee toward the floor, alternate legs.' },
    ],
  },
  {
    id: 'quick7',
    name: '7-minute quick start',
    short: 'Quick 7',
    gear: 'Bodyweight and a chair',
    rounds: 1,
    workSec: 30,
    restSec: 5,
    moves: [
      { name: 'Jumping jacks', cue: 'Or step side to side. Keep moving.' },
      { name: 'Wall sit', cue: 'Back on the wall, knees over ankles.' },
      { name: 'Push-ups', cue: 'Knees down, or hands on the chair seat.' },
      { name: 'Crunches', cue: 'Lift your shoulders, not your neck.' },
      { name: 'Step-ups', cue: 'Onto a sturdy chair or a step, alternate legs.' },
      { name: 'Squats', cue: 'Sit back and stand tall.' },
      { name: 'Chair dips', cue: 'Hands on the seat edge, bend your elbows back.' },
      { name: 'Plank', cue: 'Hold it straight. Knees down if you need.' },
      { name: 'High knees', cue: 'March or jog in place.' },
      { name: 'Lunges', cue: 'Alternate legs, upright chest.' },
      { name: 'Push-up and rotate', cue: 'Push up, then turn to a side plank. Alternate.' },
      { name: 'Side plank', cue: 'Switch sides halfway.' },
    ],
  },
  {
    id: 'db18',
    name: '18-minute dumbbells',
    short: 'Dumbbells',
    gear: 'A pair of dumbbells',
    rounds: 3,
    workSec: 45,
    restSec: 15,
    moves: [
      { name: 'Goblet squat', cue: 'Hold one dumbbell at your chest, sit between your heels.' },
      { name: 'Dumbbell row', cue: 'Hinge forward, pull to your hip, alternate arms.' },
      { name: 'Shoulder press', cue: 'Press overhead, ribs down.' },
      { name: 'Romanian deadlift', cue: 'Soft knees, push your hips back, flat back.' },
      { name: 'Floor press', cue: 'Lying down, press up, elbows touch the floor.' },
      { name: 'Dead bug', cue: 'Back flat, opposite arm and leg reach out.' },
    ],
  },
  {
    id: 'stretch5',
    name: '5-minute desk stretch',
    short: 'Desk stretch',
    gear: 'Just you',
    rounds: 1,
    workSec: 50,
    restSec: 10,
    moves: [
      { name: 'Neck rolls', cue: 'Slow half circles, ear toward shoulder.' },
      { name: 'Shoulder circles', cue: 'Big circles back, then forward.' },
      { name: 'Chair squats', cue: 'Stand up and sit down, slowly.' },
      { name: 'Calf raises', cue: 'Up on your toes, hold, and down.' },
      { name: 'Hip flexor stretch', cue: 'Lunge back, tuck your hips. Switch halfway.' },
    ],
  },
];

// ── Recover: stretching (C1-C11 on the design canvas; Steve, Dec 2026:
// "Recovery for runners, cyclists, lifters"). Every id starts with
// 'stretch', so the server counts it as stretching (move_session_finish),
// at the stretching rate. A two-sided stretch is two moves, left then right,
// with a few seconds between to switch.

export interface Stretch {
  name: string;
  cue: string;
  sided?: boolean;
}

const S: Record<string, Stretch> = {
  calf: { name: 'Calf stretch', cue: 'Hands on a wall, back leg straight, heel down.', sided: true },
  quad: { name: 'Quad stretch', cue: 'Stand tall, heel toward your seat, knees together. Hold a wall.', sided: true },
  hamFold: { name: 'Hamstring fold', cue: 'Feet hip-width, soft knees, let your upper body hang.' },
  lunge: { name: 'Low lunge', cue: 'Back knee down, tuck your hips under, ease forward.', sided: true },
  figure4: { name: 'Figure four', cue: 'On your back, ankle over the other knee, pull that thigh in.', sided: true },
  child: { name: 'Child’s pose', cue: 'Knees wide, sit back toward your heels, arms long.' },
  pigeon: { name: 'Pigeon', cue: 'Front shin across, back leg long behind you. Stay tall or fold over.', sided: true },
  twist: { name: 'Lying twist', cue: 'On your back, knees to one side, look the other way.', sided: true },
  couch: { name: 'Couch stretch', cue: 'Back knee by a couch or wall, shin up it, squeeze your glute.', sided: true },
  catCow: { name: 'Cat-cow', cue: 'On hands and knees: round your back, then arch it, slowly.' },
  chest: { name: 'Chest opener', cue: 'Hands clasped behind you, lift your chest, shoulders down.' },
  neck: { name: 'Neck side stretch', cue: 'Ear toward your shoulder, the other shoulder down.', sided: true },
  squat: { name: 'Deep squat hold', cue: 'Heels down, elbows gently press your knees out.' },
  butterfly: { name: 'Butterfly', cue: 'Soles together, knees falling out, sit tall.' },
  ankle: { name: 'Ankle rocks', cue: 'Half kneeling, rock your front knee over your toes, heel down.', sided: true },
  doorway: { name: 'Doorway chest stretch', cue: 'Forearm on a door frame, step through until you feel your chest.', sided: true },
  lat: { name: 'Kneeling lat stretch', cue: 'Elbows on a chair or couch, sink your chest toward the floor.' },
  crossArm: { name: 'Cross-body shoulder', cue: 'Arm across your chest, the other hand pulls it in.', sided: true },
  triceps: { name: 'Overhead triceps', cue: 'Hand down your back, the other hand eases the elbow.', sided: true },
  wrists: { name: 'Wrist stretch', cue: 'Arm out, gently pull your fingers back, then palm down.' },
  thread: { name: 'Thread the needle', cue: 'On hands and knees, slide one arm under, shoulder to the floor.', sided: true },
  shin: { name: 'Shin stretch', cue: 'Toes behind you on the floor, press the top of your foot down.', sided: true },
  reach: { name: 'Reach and side bend', cue: 'Arms up, reach tall, then lean to one side and the other.' },
  hips: { name: 'Hip circles', cue: 'Hands on hips, big slow circles, then the other way.' },
  happyBaby: { name: 'Happy baby', cue: 'On your back, hold your feet, knees toward your armpits.' },
  wall: { name: 'Legs up the wall', cue: 'Lie down, legs resting up a wall. Just breathe.' },
};

export type RecoverFor = 'run' | 'ride' | 'legs' | 'upper' | 'walk' | 'wake' | 'bed' | 'desk' | 'rest';

export interface StretchRoutine extends Routine {
  for: RecoverFor;
  // Who it's for, on the list ("Runners").
  who: string;
  // The parts it works, one line.
  parts: string;
  // The longer one of a pair.
  long?: boolean;
}

function stretchRoutine(id: string, forWhat: RecoverFor, who: string, parts: string, holdSec: number, stretches: Stretch[], long = false): StretchRoutine {
  const moves: RoutineMove[] = [];
  for (const st of stretches) {
    if (st.sided) {
      moves.push({ name: `${st.name}, left`, cue: st.cue });
      moves.push({ name: `${st.name}, right`, cue: st.cue });
    } else moves.push({ name: st.name, cue: st.cue });
  }
  return { id, name: `${who}${long ? ', longer' : ''}`, short: who, gear: 'Just you', rounds: 1, workSec: holdSec, restSec: 5, moves, for: forWhat, who, parts, long };
}

export const STRETCHES: StretchRoutine[] = [
  stretchRoutine('stretch_run', 'run', 'Runners', 'Calves, quads, hamstrings, hips', 35, [S.calf, S.quad, S.hamFold, S.lunge, S.child]),
  stretchRoutine('stretch_run_long', 'run', 'Runners', 'Calves, quads, hamstrings, hips', 50, [S.calf, S.quad, S.hamFold, S.lunge, S.figure4, S.pigeon, S.child], true),
  stretchRoutine('stretch_ride', 'ride', 'Cyclists', 'Hip flexors, quads, low back, neck', 40, [S.lunge, S.couch, S.catCow, S.chest, S.neck, S.child]),
  stretchRoutine('stretch_ride_long', 'ride', 'Cyclists', 'Hip flexors, quads, low back, neck', 50, [S.lunge, S.couch, S.catCow, S.chest, S.neck, S.hamFold, S.pigeon, S.twist, S.child], true),
  stretchRoutine('stretch_legs', 'legs', 'Lifters: legs day', 'Glutes, quads, adductors, ankles', 40, [S.squat, S.butterfly, S.pigeon, S.quad, S.ankle, S.child]),
  stretchRoutine('stretch_upper', 'upper', 'Lifters: upper day', 'Chest, lats, shoulders, wrists', 35, [S.doorway, S.lat, S.crossArm, S.triceps, S.wrists, S.thread]),
  stretchRoutine('stretch_walk', 'walk', 'Walkers & hikers', 'Calves, shins, hamstrings, hips', 35, [S.calf, S.shin, S.hamFold, S.lunge]),
  stretchRoutine('stretch_wake', 'wake', 'Wake up', 'Spine, hips, neck, standing', 40, [S.reach, S.catCow, S.hamFold, S.neck, S.hips]),
  stretchRoutine('stretch_bed', 'bed', 'Before bed', 'Slow holds on the floor', 60, [S.child, S.twist, S.happyBaby, S.figure4, S.wall]),
  stretchRoutine('stretch_rest', 'rest', 'Rest-day mobility', 'Every joint, slowly', 45, [S.catCow, S.hips, S.squat, S.pigeon, S.thread, S.couch, S.hamFold, S.butterfly, S.chest, S.neck], true),
];

// The open session (C11): no list, a clock and you, for stretching through a
// show. Its points stop at the server's open_max_min (stretch_config, 60).
export const STRETCH_OPEN = 'stretch_open';
export const STRETCH_OPEN_MAX_MIN = 60;

export function routineById(id: string): Routine | undefined {
  return ROUTINES.find((r) => r.id === id) ?? STRETCHES.find((r) => r.id === id);
}

export function isStretchRoutine(id: string): boolean {
  return id.startsWith('stretch');
}

// What to stretch now (C1): the latest workout of the last 6 hours picks it
// (a run, a ride, a walk or hike, a strength log by its template), else the
// time of day (morning: Wake up; from 8 PM: Before bed; else the desk one).
export interface RecoverPick {
  routineId: string;
  why: string;
}

export function recoverPick(
  items: { activity: string; name: string; ref: string | null; occurredAt: string; minutes: number; kind?: string }[],
  now: Date = new Date(),
): RecoverPick {
  const since = now.getTime() - 6 * 3600000;
  const recent = items
    .filter((i) => i.kind !== 'dup' && !isStretchRoutine(i.ref ?? '') && i.activity !== 'stretching' && i.activity !== 'yoga')
    .filter((i) => new Date(i.occurredAt).getTime() + i.minutes * 60000 >= since)
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  for (const i of recent) {
    const f = recoverForWorkout(i.activity, i.name, i.ref);
    if (f) return { routineId: f.id, why: f.why };
  }
  const h = now.getHours();
  if (h >= 5 && h < 11) return { routineId: 'stretch_wake', why: 'Good morning' };
  if (h >= 20 || h < 5) return { routineId: 'stretch_bed', why: 'Winding down' };
  return { routineId: 'stretch5', why: 'A quick break' };
}

export function recoverForWorkout(activity: string, name: string, ref: string | null): { id: string; why: string } | null {
  const n = name.toLowerCase();
  if (activity === 'cycling' || activity === 'spin') return { id: 'stretch_ride', why: 'After your ride' };
  if (activity === 'steps' || /run|walk|hike/.test(n)) {
    if (/run|jog/.test(n) || ref === 'run') return { id: 'stretch_run', why: 'After your run' };
    if (/hike/.test(n) || ref === 'hike') return { id: 'stretch_walk', why: 'After your hike' };
    return { id: 'stretch_walk', why: 'After your walk' };
  }
  if (isStrength(activity)) {
    if (ref === 'push' || ref === 'pull') return { id: 'stretch_upper', why: 'After your upper day' };
    return { id: 'stretch_legs', why: activity === 'cross_training' ? 'After your class' : 'After your lift' };
  }
  return null;
}

// Record's kinds (walk, run, hike, ride) to their cool-down (C5).
export function coolDownFor(kind: string): string {
  return kind === 'run' ? 'stretch_run' : kind === 'ride' ? 'stretch_ride' : 'stretch_walk';
}

// Every step of a routine in order: a move, then rest (no rest after the last).
export interface RoutineStep {
  move: RoutineMove;
  round: number;
  work: boolean;
  sec: number;
}

export function routineSteps(r: Routine): RoutineStep[] {
  const steps: RoutineStep[] = [];
  for (let round = 0; round < r.rounds; round++) {
    r.moves.forEach((m, i) => {
      steps.push({ move: m, round, work: true, sec: r.workSec });
      const last = round === r.rounds - 1 && i === r.moves.length - 1;
      if (!last && r.restSec > 0) steps.push({ move: r.moves[(i + 1) % r.moves.length], round, work: false, sec: r.restSec });
    });
  }
  return steps;
}

export function routineSeconds(r: Routine): number {
  return routineSteps(r).reduce((s, x) => s + x.sec, 0);
}

export function routineMinutes(r: Routine): number {
  return Math.max(1, Math.round(routineSeconds(r) / 60));
}

// ── Strength log templates ──

export interface StrengthTemplate {
  id: string;
  name: string;
  exercises: string[];
}

export const TEMPLATES: StrengthTemplate[] = [
  { id: 'full', name: 'Full body', exercises: ['Goblet squat', 'Push-up', 'Dumbbell row', 'Romanian deadlift', 'Plank'] },
  { id: 'push', name: 'Push', exercises: ['Bench press', 'Shoulder press', 'Push-up', 'Triceps dip'] },
  { id: 'pull', name: 'Pull', exercises: ['Lat pulldown', 'Seated row', 'Dumbbell row', 'Biceps curl'] },
  { id: 'legs', name: 'Legs', exercises: ['Goblet squat', 'Romanian deadlift', 'Walking lunges', 'Leg press', 'Calf raise'] },
  { id: 'core', name: 'Core', exercises: ['Plank', 'Dead bug', 'Russian twist', 'Hanging knee raise'] },
  { id: 'own', name: 'Start empty', exercises: [] },
];

export function templateById(id: string): StrengthTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[TEMPLATES.length - 1];
}

// ── Activities ──

export const ACTIVITY_LABEL: Record<string, string> = {
  steps: 'Walk, run or hike',
  stretching: 'Stretching',
  yoga: 'Yoga',
  pilates: 'Pilates',
  housework: 'Housework',
  strength_heavy: 'Strength, hard',
  strength_light: 'Strength',
  pickleball: 'Pickleball',
  dance: 'Dance',
  elliptical: 'Elliptical',
  swim: 'Swimming',
  basketball: 'Basketball',
  spin: 'Spin class',
  cycling: 'Cycling',
  rowing: 'Rowing',
  tennis_soccer: 'Tennis or soccer',
  hiit: 'HIIT',
  cross_training: 'Cross training',
  other: 'Workout',
};

// A bootcamp (Cross Training) counts as strength too, as it does for the
// strength goal (0294; Steve, Nov 2026: 25+ minutes of weights).
export function isStrength(activity: string): boolean {
  return activity === 'strength_light' || activity === 'strength_heavy' || activity === 'cross_training';
}

export function fmtPts(n: number): string {
  return Math.round(n).toLocaleString();
}

export function clockMS(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
