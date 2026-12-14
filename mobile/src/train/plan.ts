// Training for a race (0404): the plan builder. Pure, so the setup screen
// can preview a plan as you change it, and the server only keeps what it's
// sent. Days are 0 = Monday .. 6 = Sunday; dates are local 'YYYY-MM-DD'.
//
// A plan: base, build, peak and taper. The long run grows from where you are
// now (Health's longest run in 4 weeks, or what you typed) to the distance's
// peak, every 4th week easier; the other runs are about half the long run;
// one quality run a week (intervals or tempo) once there's a base, for
// runners with 3 days or more; a strength day on a rest day; race week is
// two short runs and the race. Run / walk is the same weeks in intervals of
// running and walking; Walk it is all brisk walking.

export type RaceDistance = '5k' | '10k' | 'half' | 'marathon' | 'custom';
export type RunStyle = 'run' | 'runwalk' | 'walk';
export type RunLevel = 'starting' | 'some' | 'raced';
export type WorkoutKind = 'easy' | 'long' | 'intervals' | 'tempo' | 'strength' | 'race';
export type StepKind = 'warm' | 'easy' | 'run' | 'walk' | 'fast' | 'recover' | 'tempo' | 'cool' | 'race';
export type Unit = 'mi' | 'km';

// One part of a run, for Record's coach: by time ('s', seconds) or distance
// ('m', metres).
export interface Step {
  k: StepKind;
  by: 's' | 'm';
  n: number;
  label: string;
}

export interface PlanWorkout {
  day: string;
  kind: WorkoutKind;
  title: string;
  miles: number;
  steps: Step[];
  target: { pace_s?: number; hr_max?: number };
}

export interface PlanInput {
  distance: RaceDistance;
  customMi?: number;
  raceDate: string | null;
  // With no race day: how many weeks.
  weeks?: number;
  today: string;
  runDays: number[];
  longDay: number;
  style: RunStyle;
  level: RunLevel;
  baseLongMi?: number | null;
  easyPaceS?: number | null;
  restHr?: number | null;
  maxHr?: number | null;
  raceName?: string;
  unit: Unit;
}

export interface Phase {
  name: 'Base' | 'Build' | 'Peak' | 'Taper';
  from: number;
  to: number;
}

export interface BuiltPlan {
  startDate: string;
  raceDate: string;
  weeks: number;
  raceMi: number;
  workouts: PlanWorkout[];
  phases: Phase[];
  easyPaceS: number;
  goalPaceS: number;
  finishS: number;
  startLongMi: number;
  peakLongMi: number;
  hrMax: number | null;
  // Fewer weeks than the distance wants (still made, with a word about it).
  short: boolean;
}

export const RACE_MI: Record<Exclude<RaceDistance, 'custom'>, number> = { '5k': 3.107, '10k': 6.214, half: 13.109, marathon: 26.219 };
export const RACE_NAME: Record<RaceDistance, string> = { '5k': '5K', '10k': '10K', half: 'Half marathon', marathon: 'Marathon', custom: 'Your distance' };
export const MIN_WEEKS: Record<RaceDistance, number> = { '5k': 4, '10k': 6, half: 8, marathon: 12, custom: 6 };
export const MAX_WEEKS = 30;
const M_PER_MI = 1609.344;

export function raceMiles(d: RaceDistance, customMi?: number): number {
  return d === 'custom' ? Math.max(0.5, Math.min(100, customMi ?? 5)) : RACE_MI[d];
}

// ── Dates ──
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function dayDiff(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}
// 0 = Monday.
export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
export const mondayOf = (day: string) => addDays(day, -weekday(day));
export function localToday(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ── Paces ──
export const DEFAULT_EASY: Record<RunLevel, number> = { starting: 750, some: 645, raced: 570 };
const STYLE_EASY: Record<RunStyle, number | null> = { run: null, runwalk: 840, walk: 1080 };
const RACE_GAIN: Record<Exclude<RaceDistance, 'custom'>, number> = { '5k': 75, '10k': 55, half: 40, marathon: 25 };

export function goalPace(easyPaceS: number, d: RaceDistance, raceMi: number, style: RunStyle): number {
  if (style === 'walk') return easyPaceS - 30;
  const gain = d === 'custom' ? (raceMi <= 4 ? 75 : raceMi <= 8 ? 55 : raceMi <= 16 ? 40 : 25) : RACE_GAIN[d];
  return Math.round(easyPaceS - (style === 'runwalk' ? gain * 0.6 : gain));
}

// From the plan's runs done so far: the race time they point to (the easy
// and long runs' pace, less the distance's gain). Null until 2 runs.
export function predictFinish(
  done: { kind: WorkoutKind; done_mi: number | null; done_s: number | null }[],
  d: RaceDistance,
  raceMi: number,
  style: RunStyle,
): number | null {
  const runs = done.filter((w) => (w.kind === 'easy' || w.kind === 'long') && (w.done_mi ?? 0) > 0.5 && (w.done_s ?? 0) > 0).slice(-4);
  if (runs.length < 2) return null;
  const s = runs.reduce((a, w) => a + (w.done_s as number), 0);
  const mi = runs.reduce((a, w) => a + (w.done_mi as number), 0);
  const easy = s / mi;
  if (easy < 240 || easy > 1500) return null;
  return Math.round(goalPace(easy, d, raceMi, style) * raceMi);
}

// Heart rate kept under for easy runs: 70% of the way from resting to max
// (Karvonen), the zone Breathless counts from above.
export function easyHr(rest?: number | null, max?: number | null): number | null {
  if (!rest || !max || max <= rest + 30) return null;
  return Math.round(rest + 0.7 * (max - rest));
}

// ── Words ──
export function distText(mi: number, unit: Unit): string {
  const v = unit === 'km' ? mi * 1.609344 : mi;
  const r = Math.round(v * 2) / 2;
  return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)} ${unit}`;
}
export function paceClock(sPerMi: number, unit: Unit): string {
  const s = Math.round(unit === 'km' ? sPerMi / 1.609344 : sPerMi);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function finishClock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

const half = (x: number) => Math.max(0.5, Math.round(x * 2) / 2);

function peakLong(d: RaceDistance, raceMi: number, level: RunLevel): number {
  switch (d) {
    case '5k':
      return level === 'starting' ? 3.5 : 4.5;
    case '10k':
      return 7;
    case 'half':
      return 11;
    case 'marathon':
      return 20;
    default:
      return Math.min(Math.max(raceMi * 0.85, 3), 20);
  }
}
function taperWeeks(d: RaceDistance, raceMi: number): number {
  if (d === '5k' || d === '10k') return 1;
  if (d === 'half') return 2;
  if (d === 'marathon') return 3;
  return raceMi < 10 ? 1 : raceMi < 20 ? 2 : 3;
}

// ── The steps of a run ──
function runSteps(kind: WorkoutKind, miles: number, p: { style: RunStyle; level: RunLevel; easy: number; goal: number; d: RaceDistance; unit: Unit }): Step[] {
  const m = Math.round(miles * M_PER_MI);
  if (kind === 'race') return [{ k: 'race', by: 'm', n: m, label: 'Race! Start easy, finish strong' }];
  if (p.style === 'walk') {
    return [
      { k: 'warm', by: 's', n: 300, label: 'Warm up: an easy walk' },
      { k: 'walk', by: 'm', n: Math.max(400, m - Math.round((300 / p.easy) * M_PER_MI)), label: kind === 'long' ? 'Long walk: steady, brisk' : 'Brisk walk' },
    ];
  }
  if (p.style === 'runwalk') {
    const run = p.level === 'starting' ? 120 : 240;
    const walk = 60;
    const total = miles * p.easy;
    const reps = Math.max(1, Math.ceil((total - 300) / (run + walk)));
    const steps: Step[] = [{ k: 'warm', by: 's', n: 300, label: 'Warm up: walk' }];
    for (let i = 0; i < reps; i++) {
      steps.push({ k: 'run', by: 's', n: run, label: `Run ${run / 60} min (${i + 1} of ${reps})` });
      steps.push({ k: 'walk', by: 's', n: walk, label: 'Walk 1 min' });
    }
    return steps;
  }
  if (kind === 'intervals') {
    const longReps = p.d === 'half' || p.d === 'marathon' || (p.d === 'custom' && miles > 5);
    const steps: Step[] = [{ k: 'warm', by: 's', n: 600, label: 'Warm up: 10 min easy' }];
    const reps = longReps ? 4 : 6;
    for (let i = 0; i < reps; i++) {
      steps.push(
        longReps
          ? { k: 'fast', by: 'm', n: 1609, label: `${p.unit === 'km' ? '1.6 km' : '1 mile'} hard (${i + 1} of ${reps})` }
          : { k: 'fast', by: 'm', n: 400, label: `400 m fast (${i + 1} of ${reps})` },
      );
      if (i < reps - 1) steps.push(longReps ? { k: 'recover', by: 's', n: 180, label: 'Easy 3 min' } : { k: 'recover', by: 'm', n: 200, label: 'Walk or jog 200 m' });
    }
    steps.push({ k: 'cool', by: 's', n: 600, label: 'Cool down: 10 min easy' });
    return steps;
  }
  if (kind === 'tempo') {
    const min = p.d === '5k' ? 15 : p.d === 'marathon' ? 30 : 20;
    return [
      { k: 'warm', by: 's', n: 600, label: 'Warm up: 10 min easy' },
      { k: 'tempo', by: 's', n: min * 60, label: `Tempo ${min} min: comfortably hard` },
      { k: 'cool', by: 's', n: 600, label: 'Cool down: 10 min easy' },
    ];
  }
  return [
    { k: 'warm', by: 's', n: 300, label: 'Warm up: walk or jog 5 min' },
    { k: 'easy', by: 'm', n: Math.max(400, m - Math.round((300 / p.easy) * M_PER_MI * 0.6)), label: kind === 'long' ? 'Long run: easy, you can talk' : 'Easy: you can talk' },
  ];
}

// The miles an intervals or tempo session covers, about.
function qualityMiles(kind: 'intervals' | 'tempo', d: RaceDistance, easy: number, miles?: number): number {
  if (kind === 'tempo') {
    const min = d === '5k' ? 15 : d === 'marathon' ? 30 : 20;
    return half((1200 / easy) + (min * 60) / (easy - 50));
  }
  const longReps = d === 'half' || d === 'marathon' || (d === 'custom' && (miles ?? 0) > 5);
  return longReps ? half(1200 / easy + 4 + 3 * (180 / easy)) : half(1200 / easy + (6 * 400 + 5 * 200) / M_PER_MI);
}

export function buildPlan(inp: PlanInput): BuiltPlan {
  const raceMi = raceMiles(inp.distance, inp.customMi);
  const unit = inp.unit;
  const thisMonday = mondayOf(inp.today);
  let raceDate: string;
  let weeks: number;
  if (inp.raceDate) {
    raceDate = inp.raceDate;
    weeks = Math.floor(dayDiff(mondayOf(raceDate), thisMonday) / 7) + 1;
  } else {
    weeks = Math.max(1, Math.min(MAX_WEEKS, inp.weeks ?? 12));
    raceDate = addDays(thisMonday, (weeks - 1) * 7 + inp.longDay);
    if (dayDiff(raceDate, inp.today) < 0) raceDate = inp.today;
  }
  weeks = Math.max(1, Math.min(MAX_WEEKS, weeks));
  const startDate = addDays(mondayOf(raceDate), -(weeks - 1) * 7);
  const short = weeks < MIN_WEEKS[inp.distance];

  const style = inp.style;
  const easy = Math.round(inp.easyPaceS && inp.easyPaceS > 240 ? inp.easyPaceS : STYLE_EASY[style] ?? DEFAULT_EASY[inp.level]);
  const goal = goalPace(easy, inp.distance, raceMi, style);
  const hr = easyHr(inp.restHr, inp.maxHr);

  // The long run: from now to the peak, at most +1.5 mi a week.
  const taper = Math.min(taperWeeks(inp.distance, raceMi), Math.max(0, weeks - 1));
  const build = Math.max(1, weeks - taper);
  const defaultStart = inp.level === 'starting' ? 1.5 : inp.level === 'some' ? 3 : 4;
  let peak = peakLong(inp.distance, raceMi, inp.level);
  const start = Math.min(peak, Math.max(1, inp.baseLongMi && inp.baseLongMi > 0 ? inp.baseLongMi : defaultStart));
  peak = Math.min(peak, start + 1.5 * Math.max(0, build - 1));
  const longFor = (w: number): number => {
    if (w <= build) {
      const t = build <= 1 ? 1 : (w - 1) / (build - 1);
      let x = start + (peak - start) * t;
      if (w % 4 === 0 && w < build) x *= 0.75;
      return half(x);
    }
    const k = w - build; // 1..taper
    return half(peak * (k === taper ? 0.5 : k === 1 ? 0.75 : 0.6));
  };

  const runDays = [...new Set(inp.runDays)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (!runDays.includes(inp.longDay)) runDays.push(inp.longDay);
  runDays.sort((a, b) => a - b);
  const others = runDays.filter((d) => d !== inp.longDay);
  // The quality day: the other run day furthest from the long run (round the week).
  const dist = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
  const qualityDay = others.length >= 2 ? [...others].sort((a, b) => dist(b, inp.longDay) - dist(a, inp.longDay))[0] : null;
  // Strength on a rest day, not the day before the long run.
  const strengthDay = [0, 1, 2, 3, 4, 5, 6].find((d) => !runDays.includes(d) && d !== (inp.longDay + 6) % 7 && d !== (inp.longDay + 1) % 7)
    ?? [0, 1, 2, 3, 4, 5, 6].find((d) => !runDays.includes(d) && d !== (inp.longDay + 6) % 7)
    ?? null;

  const baseEnd = Math.max(1, Math.round(build / 3));
  const peakFrom = Math.max(baseEnd + 1, build - 1);
  const phases: Phase[] = [];
  if (build >= 3) {
    phases.push({ name: 'Base', from: 1, to: baseEnd });
    if (peakFrom - 1 >= baseEnd + 1) phases.push({ name: 'Build', from: baseEnd + 1, to: peakFrom - 1 });
    phases.push({ name: 'Peak', from: peakFrom, to: build });
  } else phases.push({ name: 'Build', from: 1, to: build });
  if (taper > 0) phases.push({ name: 'Taper', from: build + 1, to: weeks });

  const sp = { style, level: inp.level, easy, goal, d: inp.distance, unit };
  const workouts: PlanWorkout[] = [];
  const raceName = inp.raceName?.trim() || RACE_NAME[inp.distance];
  const add = (day: string, kind: WorkoutKind, miles: number) => {
    if (dayDiff(day, inp.today) < 0 || dayDiff(day, raceDate) > 0) return;
    if (workouts.some((w) => w.day === day)) return;
    const walk = style === 'walk';
    const title =
      kind === 'race'
        ? `Race day: ${raceName}`
        : kind === 'strength'
          ? 'Strength: a routine in Move'
          : kind === 'intervals'
            ? sp.d === 'half' || sp.d === 'marathon' || (sp.d === 'custom' && raceMi > 5)
              ? `Intervals: 4 × ${unit === 'km' ? '1.6 km' : '1 mile'}`
              : 'Intervals: 6 × 400 m'
            : kind === 'tempo'
              ? `Tempo run ${distText(miles, unit)}`
              : kind === 'long'
                ? `Long ${walk ? 'walk' : 'run'} ${distText(miles, unit)}`
                : `Easy ${walk ? 'walk' : 'run'} ${distText(miles, unit)}`;
    const pace = kind === 'race' ? goal : kind === 'tempo' ? easy - 50 : kind === 'intervals' ? easy - 90 : kind === 'strength' ? undefined : easy;
    workouts.push({
      day,
      kind,
      title,
      miles: kind === 'strength' ? 0 : Math.round(miles * 100) / 100,
      steps: kind === 'strength' ? [] : runSteps(kind, miles, sp),
      target: kind === 'strength' ? {} : { pace_s: pace, ...(hr && (kind === 'easy' || kind === 'long') ? { hr_max: hr } : {}) },
    });
  };

  for (let w = 1; w <= weeks; w++) {
    const monday = addDays(startDate, (w - 1) * 7);
    const last = w === weeks;
    if (last) {
      // Race week: two short runs early on, then the race.
      add(raceDate, 'race', raceMi);
      const before = runDays.map((d) => addDays(monday, d)).filter((d) => dayDiff(raceDate, d) >= 2).slice(0, 2);
      for (const d of before) add(d, 'easy', half(Math.max(1.5, Math.min(longFor(w) * 0.5, raceMi * 0.4))));
      continue;
    }
    const long = longFor(w);
    const cutback = w % 4 === 0 && w < build;
    add(addDays(monday, inp.longDay), 'long', long);
    for (const d of others) {
      const day = addDays(monday, d);
      const quality = d === qualityDay && style === 'run' && inp.level !== 'starting' && w > 2 && w <= build && !cutback;
      if (quality) {
        const kind: 'intervals' | 'tempo' = w % 2 === 0 ? 'intervals' : 'tempo';
        add(day, kind, qualityMiles(kind, inp.distance, easy, raceMi));
      } else {
        add(day, 'easy', half(Math.min(8, Math.max(1.5, long * (others.length >= 3 ? 0.45 : 0.55)))));
      }
    }
    if (strengthDay != null) add(addDays(monday, strengthDay), 'strength', 0);
  }
  workouts.sort((a, b) => (a.day < b.day ? -1 : 1));

  return {
    startDate,
    raceDate,
    weeks,
    raceMi,
    workouts,
    phases,
    easyPaceS: easy,
    goalPaceS: goal,
    finishS: Math.round(goal * raceMi),
    startLongMi: start,
    peakLongMi: peak,
    hrMax: hr,
    short,
  };
}

export const phaseOf = (phases: Phase[], week: number): Phase['name'] => phases.find((p) => week >= p.from && week <= p.to)?.name ?? 'Build';

// ── Ease this week (0410's Monday check-in) ──
// After a light week: this week's runs not yet done get easier with the same
// rules: the long run three quarters as long, but no more than 1.5 mi past
// the longest run done last week; intervals and tempo become an easy run.
// Nothing gets longer; the race is never touched.
export interface EasedWorkout {
  id: number;
  kind: 'easy' | 'long';
  title: string;
  miles: number;
  steps: Step[];
  target: { pace_s?: number; hr_max?: number };
}
export function easeWeek(
  week: { id: number; kind: WorkoutKind; miles: number; done: boolean; target: { pace_s?: number; hr_max?: number } }[],
  p: { distance: RaceDistance; race_mi: number; style: RunStyle; level: RunLevel; easy_pace_s: number | null; goal_pace_s: number | null; unit: Unit; lastLongestDoneMi: number },
): EasedWorkout[] {
  const easy = p.easy_pace_s && p.easy_pace_s > 240 ? p.easy_pace_s : DEFAULT_EASY[p.level];
  const sp = { style: p.style, level: p.level, easy, goal: p.goal_pace_s ?? easy, d: p.distance, unit: p.unit };
  const walk = p.style === 'walk';
  const hr = week.find((w) => w.target.hr_max)?.target.hr_max;
  const out: EasedWorkout[] = [];
  for (const w of week) {
    if (w.done || w.kind === 'race' || w.kind === 'strength' || w.kind === 'easy') continue;
    if (w.kind === 'long') {
      const miles = Math.min(w.miles, half(Math.min(w.miles * 0.75, Math.max(1.5, p.lastLongestDoneMi) + 1.5)));
      if (miles >= w.miles) continue;
      out.push({ id: w.id, kind: 'long', title: `Long ${walk ? 'walk' : 'run'} ${distText(miles, p.unit)}`, miles, steps: runSteps('long', miles, sp), target: { pace_s: easy, ...(hr ? { hr_max: hr } : {}) } });
    } else {
      const miles = Math.min(w.miles, half(Math.max(1.5, w.miles * 0.8)));
      out.push({ id: w.id, kind: 'easy', title: `Easy ${walk ? 'walk' : 'run'} ${distText(miles, p.unit)}`, miles, steps: runSteps('easy', miles, sp), target: { pace_s: easy, ...(hr ? { hr_max: hr } : {}) } });
    }
  }
  return out;
}
