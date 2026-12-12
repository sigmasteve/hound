import type { DunkId, Grade, Swipe } from './rules';

// What Hound Dunk's 3D world (dunkWorld.ts) draws each frame: the screen hands
// it a fresh one (DunkScreen's view()). All times are Date.now() ms. The
// world works out the flight from these and rules.ts's timing (takeZ, leadMs,
// hangMs, apexFt), so the picture lands on the beats the screen grades.
export interface DunkView {
  phase: 'idle' | 'run' | 'air' | 'land';
  dunk: DunkId; // picked (idle) or being done
  car: boolean; // the sponsor's car parked under the rim and jumped this dunk
  carShown: boolean; // the car is parked there at all (unlocked today), even when idle
  t0: number; // Go: the run-up starts
  takeAt: number | null; // the jump (the swipe up)
  take: Grade | null; // the take-off's grade
  early: boolean; // a missed take-off was early (lands short of the rim); else late (runs under it)
  beats: { k: Swipe; at: number }[]; // each swipe's beat in the air
  hits: { k: Swipe | null; g: Grade; at: number }[]; // each swipe as it came (k null: none, a miss)
  landAt: number | null; // the dunk ends: the slam or off the rim
  made: boolean | null; // known at landAt
  dunkNo: number; // 1..3, the scoreboard
  score: number; // the round so far (best two), the scoreboard
  cards: number[] | null; // the five judges' cards, once the server answers
  sponsor: { name: string; color: string; sign: string; court: boolean; rafters: boolean; car: boolean } | null;
}

export const IDLE_VIEW: DunkView = {
  phase: 'idle',
  dunk: 'slam',
  car: false,
  carShown: false,
  t0: 0,
  takeAt: null,
  take: null,
  early: false,
  beats: [],
  hits: [],
  landAt: null,
  made: null,
  dunkNo: 1,
  score: 0,
  cards: null,
  sponsor: null,
};
