// Self-contained (no app imports), so its tests run in plain node.
export type DistanceUnit = 'mi' | 'km';
const toUnit = (mi: number, u: DistanceUnit) => (u === 'km' ? mi * 1.609344 : mi);
const unitShort = (u: DistanceUnit) => u;
function paceText(minutes: number, mi: number, u: DistanceUnit): string | null {
  const d = toUnit(mi, u);
  if (!(d > 0.01) || !(minutes > 0)) return null;
  const total = Math.round((minutes / d) * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /${u}`;
}

// Today's work (Jan 2027; Steve, training for a race of six 5Ks: "a card ...
// that has the runs and walks ... a 5K, a walk, another 5K, a walk, another 5K
// and a cooldown ... work that Steve did today"; he picked B, "Runs first", of
// TW A-C, project files todays-work/options.png). The day's parts in the order
// they were done: the runs are big tiles with their time and pace, the walks
// between them thin lines. A day with no runs makes tiles of its rides and
// hikes, and a day with no distance at all of its workouts, with their minutes
// and Move points. Pure: MoveScreen hands it the recordings and Move's list.

export type WorkKind = 'run' | 'walk' | 'hike' | 'ride' | 'other';

// What kind a workout from Move's list is: a walk, run or hike by its name
// (Health's "Outdoor Run", "Hiking"), a ride by its activity, else a workout.
export function workKindOf(activity: string, name: string): WorkKind {
  const n = name.toLowerCase();
  if (activity === 'steps') return /run|jog/.test(n) ? 'run' : /hike|hiking/.test(n) ? 'hike' : 'walk';
  if (activity === 'cycling' || activity === 'spin') return /spin|indoor|peloton/.test(n) || activity === 'spin' ? 'other' : 'ride';
  return 'other';
}

export interface WorkPart {
  id: string;
  kind: WorkKind;
  // What Move calls it ("Bootcamp", "Stretch"); runs and walks are named here.
  name: string;
  startedAt: string;
  seconds: number;
  distanceMi: number | null;
  pts: number;
  // Recorded in Hound (Record): its copies in Move's list are left out.
  recorded?: boolean;
}

export interface WorkRow {
  id: string;
  kind: WorkKind;
  label: string;
  // A tile (the day's headline parts) or a thin line between them.
  tile: boolean;
  // "RUN 2 · 8:55 AM" over a tile.
  kicker: string;
  time: string;
  // The pace ("8:54 /mi"), a ride's speed, else the Move points.
  side: string | null;
  // A line's distance ("0.80 mi").
  dist: string | null;
}

export interface WorkCard {
  day: string;
  big: { v: string; u: string | null };
  stats: { v: string; l: string }[];
  rows: WorkRow[];
  // How many lines were folded into the last one (a long day).
  folded: number;
  line: string;
}

// The most rows a story card holds, and how many can be tiles at full size.
export const MAX_ROWS = 8;
export const BIG_TILES = 4;

// 27:40, or 1:02:05 past an hour.
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

// A race distance when the run is one (a watch reads a 5K as 3.08 to 3.2), else
// the miles or km: "5K", "10K", "Half", "Marathon", "4.02 mi".
export function raceName(mi: number): string | null {
  const near = (target: number) => mi >= target * 0.985 && mi <= target * 1.035;
  if (near(3.107)) return '5K';
  if (near(6.214)) return '10K';
  if (near(13.109)) return 'Half';
  if (near(26.219)) return 'Marathon';
  return null;
}

function distText(mi: number, u: DistanceUnit): string {
  return `${toUnit(mi, u).toFixed(2)} ${unitShort(u)}`;
}

function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const KIND_WORD: Record<WorkKind, string> = { run: 'Run', walk: 'Walk', hike: 'Hike', ride: 'Ride', other: 'Workout' };

function sideOf(p: WorkPart, u: DistanceUnit): string | null {
  if (p.distanceMi != null && p.distanceMi >= 0.05 && p.seconds > 0) {
    if (p.kind === 'ride') return `${(toUnit(p.distanceMi, u) / (p.seconds / 3600)).toFixed(1)} ${u === 'km' ? 'km/h' : 'mph'}`;
    return paceText(p.seconds / 60, p.distanceMi, u);
  }
  return p.pts > 0 ? `${p.pts.toLocaleString('en-US')} pts` : null;
}

// Each part's name: a run by its race distance, the last walk after a run the
// cooldown, a walk before the first run the warm-up.
export function labelOf(p: WorkPart, i: number, parts: WorkPart[], u: DistanceUnit): string {
  if (p.kind === 'run') {
    const race = p.distanceMi != null ? raceName(p.distanceMi) : null;
    if (race === 'Half' || race === 'Marathon') return race === 'Half' ? 'Half marathon' : 'Marathon';
    return race ? `${race} run` : 'Run';
  }
  if (p.kind === 'walk') {
    const runs = parts.map((x, j) => (x.kind === 'run' ? j : -1)).filter((j) => j >= 0);
    if (runs.length > 0 && i === parts.length - 1 && i > runs[runs.length - 1]) return 'Cooldown';
    if (runs.length > 0 && i < runs[0]) return 'Warm-up';
    return 'Walk';
  }
  return p.kind === 'other' ? p.name : KIND_WORD[p.kind];
}

// A copy of a Hound recording: Health's own copy of it (Move lists it as
// "Running · Hound", Steve's 5K on Jan 2 2027) or another app's (WHOOP), so
// anything not recorded that shares half its time with a recording.
const span = (p: WorkPart) => {
  const a = new Date(p.startedAt).getTime();
  return [a, a + p.seconds * 1000] as const;
};
export function isRecordingCopy(p: WorkPart, all: WorkPart[]): boolean {
  if (p.recorded) return false;
  const [a0, a1] = span(p);
  return all.some((r) => {
    if (!r.recorded) return false;
    const [b0, b1] = span(r);
    const shared = Math.min(a1, b1) - Math.max(a0, b0);
    return shared > 0 && shared >= 0.5 * Math.min(a1 - a0, b1 - b0);
  });
}

export function buildWorkCard(input: WorkPart[], u: DistanceUnit, day: string): WorkCard | null {
  const parts = [...input].filter((p) => p.seconds > 0 && !isRecordingCopy(p, input)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  if (parts.length === 0) return null;
  const has = (k: WorkKind) => parts.some((p) => p.kind === k);
  // The headline parts: the runs; with none, the rides and hikes; with none of
  // those, everything that isn't a walk; a day of walks alone, the walks.
  const tileKinds: WorkKind[] = has('run') ? ['run'] : has('ride') || has('hike') ? ['ride', 'hike'] : parts.some((p) => p.kind !== 'walk') ? ['other'] : ['walk'];
  const isTile = (p: WorkPart) => tileKinds.includes(p.kind);
  const unit = unitShort(u);

  const totalS = parts.reduce((a, p) => a + p.seconds, 0);
  const totalMi = parts.reduce((a, p) => a + (p.distanceMi ?? 0), 0);
  const runs = parts.filter((p) => p.kind === 'run' && (p.distanceMi ?? 0) > 0);
  const runMi = runs.reduce((a, p) => a + (p.distanceMi ?? 0), 0);
  const runS = runs.reduce((a, p) => a + p.seconds, 0);
  const pts = parts.reduce((a, p) => a + p.pts, 0);

  // The big number: "3 × 5K" when every run is the same race, one run's name,
  // else the distance, or the time on a day with no distance.
  const races = runs.map((p) => raceName(p.distanceMi!));
  let big: WorkCard['big'];
  if (runs.length > 1 && races[0] && races.every((r) => r === races[0])) big = { v: `${runs.length} × ${races[0]}`, u: null };
  else if (runs.length === 1 && races[0]) big = { v: races[0], u: null };
  else if (totalMi >= 0.05) big = { v: toUnit(totalMi, u).toFixed(2), u: unit };
  else if (totalS >= 3600) big = { v: `${Math.floor(totalS / 3600)}:${String(Math.floor((totalS % 3600) / 60)).padStart(2, '0')}`, u: 'h:min' };
  else big = { v: String(Math.round(totalS / 60)), u: 'min' };

  const stats: WorkCard['stats'] = [];
  if (big.u !== unit && totalMi >= 0.05) stats.push({ v: distText(totalMi, u), l: 'In all' });
  if (big.u !== 'min' && big.u !== 'h:min') stats.push({ v: clock(totalS), l: 'Time' });
  if (runs.length > 0 && runS > 0) {
    const pace = paceText(runS / 60, runMi, u);
    if (pace) stats.push({ v: pace.replace(/ \/(mi|km)$/, ''), l: `Run pace /${unit}` });
  } else if (pts > 0) stats.push({ v: pts.toLocaleString('en-US'), l: 'Move points' });
  if (stats.length < 3 && runs.length === 0 && totalMi >= 0.05 && big.u === unit && pts === 0) stats.push({ v: String(parts.length), l: parts.length === 1 ? 'Workout' : 'Workouts' });

  let n = 0;
  let rows: WorkRow[] = parts.map((p, i) => {
    const tile = isTile(p);
    if (tile) n += 1;
    const label = labelOf(p, i, parts, u);
    return {
      id: p.id,
      kind: p.kind,
      label,
      tile,
      kicker: `${tileKinds[0] === 'run' ? 'RUN' : label.toUpperCase()}${tileKinds[0] === 'run' ? ` ${n}` : ''} · ${clockTime(p.startedAt)}`,
      time: clock(p.seconds),
      side: sideOf(p, u),
      dist: p.distanceMi != null && p.distanceMi >= 0.05 ? distText(p.distanceMi, u) : null,
    };
  });
  // Too many rows for a story: fold the lines after the last tile that fits
  // into one ("+3 more · 41:00").
  let folded = 0;
  if (rows.length > MAX_ROWS) {
    const keep = rows.slice(0, MAX_ROWS - 1);
    const rest = rows.slice(MAX_ROWS - 1);
    folded = rest.length;
    const restS = parts.slice(MAX_ROWS - 1).reduce((a, p) => a + p.seconds, 0);
    const restMi = parts.slice(MAX_ROWS - 1).reduce((a, p) => a + (p.distanceMi ?? 0), 0);
    rows = [...keep, { id: 'more', kind: 'walk', label: `+${folded} more`, tile: false, kicker: '', time: clock(restS), side: null, dist: restMi >= 0.05 ? distText(restMi, u) : null }];
  }

  const bits = [big.u ? `${big.v} ${big.u}` : big.v];
  if (runs.length > 0 && big.u !== unit && totalMi >= 0.05) bits.push(`${distText(totalMi, u)} in all`);
  const line = `Today's work on Hound: ${bits.join(', ')} in ${clock(totalS)}.`;
  return { day, big, stats: stats.slice(0, 3), rows, folded, line };
}
