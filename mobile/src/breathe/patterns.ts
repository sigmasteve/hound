// Breathe (0469; C3, C4, C7-C9 on the design canvas). Two tracks of five
// levels; each level opens after the server's unlock_after (5) sessions of
// the one before (breath_why_locked). The phone paces every breath and times
// every hold; the server keeps the sessions and checks the levels.

export type BreathTrack = 'calm' | 'cardio';

// Breathe's colour.
export const BREATHE_TEAL = '#4fc3b8';

export type PhaseKind = 'in' | 'top' | 'hold' | 'out' | 'rest';
export interface Phase {
  kind: PhaseKind;
  sec: number;
  // What the chip says ("In 4").
  label: string;
}

export interface CalmLevel {
  level: number;
  name: string;
  how: string;
  phases: Phase[];
  // The lengths to pick from, in minutes, and the first one.
  lengths: number[];
  length: number;
  // Fewer cues: no chips and no words, only the tone.
  quiet?: boolean;
}

const p = (kind: PhaseKind, sec: number, label: string): Phase => ({ kind, sec, label });

export const CALM: CalmLevel[] = [
  { level: 1, name: 'Calm', how: 'In 4, out 6. About 6 breaths a minute', phases: [p('in', 4, 'In 4'), p('out', 6, 'Out 6')], lengths: [2, 3, 5], length: 3 },
  { level: 2, name: 'Box', how: 'In 4, hold 4, out 4, hold 4', phases: [p('in', 4, 'In 4'), p('hold', 4, 'Hold 4'), p('out', 4, 'Out 4'), p('rest', 4, 'Hold 4')], lengths: [3, 5], length: 3 },
  { level: 3, name: 'Sigh it out', how: 'Two breaths in through the nose, a long sigh out', phases: [p('in', 2.5, 'In'), p('top', 1, 'In again'), p('out', 6.5, 'Sigh out')], lengths: [3, 5], length: 5 },
  { level: 4, name: 'Wind down', how: 'In 4, hold 7, out 8. For bed', phases: [p('in', 4, 'In 4'), p('hold', 7, 'Hold 7'), p('out', 8, 'Out 8')], lengths: [5, 8], length: 5 },
  { level: 5, name: 'Steady', how: 'Long, slow breathing, fewer cues', phases: [p('in', 5.5, 'In'), p('out', 5.5, 'Out')], lengths: [10, 15], length: 10, quiet: true },
];

// Under 16 (they told Fasting so): no hold longer than 4 s, and Wind down
// has none (C4).
export function calmPhases(l: CalmLevel, under16: boolean): Phase[] {
  if (!under16) return l.phases;
  if (l.level === 4) return [p('in', 4, 'In 4'), p('out', 8, 'Out 8')];
  return l.phases.map((x) => (x.kind === 'hold' || x.kind === 'rest' ? { ...x, sec: Math.min(x.sec, 4) } : x));
}

export function cycleSec(phases: Phase[]): number {
  return phases.reduce((s, x) => s + x.sec, 0);
}

// Where in the pattern t seconds in is: the phase, how far through it (0..1),
// and the breath number.
export function phaseAt(phases: Phase[], t: number): { i: number; frac: number; breath: number; left: number } {
  const c = cycleSec(phases);
  const breath = Math.floor(t / c);
  let r = t - breath * c;
  for (let i = 0; i < phases.length; i++) {
    if (r < phases[i].sec) return { i, frac: r / phases[i].sec, breath, left: phases[i].sec - r };
    r -= phases[i].sec;
  }
  return { i: phases.length - 1, frac: 1, breath, left: 0 };
}

// How big the ring is (0 empty .. 1 full) through a phase.
export function lungs(kind: PhaseKind, frac: number): number {
  const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2;
  if (kind === 'in') return ease(frac) * 0.85;
  if (kind === 'top') return 0.85 + ease(frac) * 0.15;
  if (kind === 'hold') return 1;
  if (kind === 'out') return 1 - ease(frac);
  return 0;
}

export function phaseWord(kind: PhaseKind): string {
  return kind === 'in' ? 'Breathe in' : kind === 'top' ? 'A little more' : kind === 'out' ? 'Breathe out' : 'Hold';
}

// Cardio (C7, C8). Level 1 is Nose only, done on a recorded run or ride.
// The others are rounds of a hold you end yourself, then easy breaths paced
// by Hound before the next: never fast breathing before a hold.
export interface CardioLevel {
  level: number;
  name: string;
  how: string;
  minutes: number;
  rounds: number;
  // How the hold starts.
  start: 'out' | 'in';
  // Easy breaths after each hold (in 4, out 6).
  recover: number;
  // The cap for round r (0-based), from the server's cap for the level.
  capFor?: (cap: number, r: number, rounds: number) => number;
  // Walking: Hound counts steps during the hold.
  walking?: boolean;
  // The line before every session.
  where: string;
}

export const CARDIO: CardioLevel[] = [
  { level: 1, name: 'Nose only', how: 'Breathe through your nose on an easy run or ride. A cue in Record', minutes: 0, rounds: 0, start: 'out', recover: 0, where: '' },
  { level: 2, name: 'Exhale holds', how: 'Sitting. Breathe out, hold till the urge, 6 easy breaths', minutes: 6, rounds: 6, start: 'out', recover: 6, where: 'Sit down. Not in water.' },
  { level: 3, name: 'Walking holds', how: 'Walk, breathe out, hold. Hound counts your steps', minutes: 8, rounds: 6, start: 'out', recover: 6, walking: true, where: 'Walk somewhere safe: not near water or traffic.' },
  { level: 4, name: 'Long holds', how: 'Sitting or lying. A normal breath in, then hold', minutes: 8, rounds: 5, start: 'in', recover: 8, where: 'Sit or lie down. Not in water.' },
  {
    level: 5,
    name: 'Hold ladder',
    how: 'Holds that build round by round, lying down',
    minutes: 12,
    rounds: 6,
    start: 'in',
    recover: 10,
    capFor: (cap, r, rounds) => Math.round(cap * (0.4 + (0.6 * r) / Math.max(1, rounds - 1))),
    where: 'Lie down. Not in water.',
  },
];

export const EASY: Phase[] = [p('in', 4, 'In 4'), p('out', 6, 'Out 6')];
// Easy breaths before the first hold, so no one starts a hold out of breath.
export const SETTLE_BREATHS = 3;

export function holdCap(l: CardioLevel, cap: number, round: number): number {
  return l.capFor ? l.capFor(cap, round, l.rounds) : cap;
}

export function levelName(track: BreathTrack, level: number): string {
  return (track === 'calm' ? CALM : CARDIO).find((x) => x.level === level)?.name ?? `Level ${level}`;
}

export function fmtHold(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
