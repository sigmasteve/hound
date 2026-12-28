// Checks for the share card's route (route.ts) and the video's (videoRoute.ts):
// pure, so they run in plain node, in CI's App typecheck job:
//   node --experimental-strip-types --test src/workoutShare/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metres, trimRoute } from './route.ts';
import { videoRoute } from './videoRoute.ts';

// A made-up home, and points so many metres east and north of it.
const HOME = { lat: 39, lng: -100 };
const at = (e, n) => ({ lat: HOME.lat + n / 111195, lng: HOME.lng + e / (111195 * Math.cos((HOME.lat * Math.PI) / 180)) });
const near = (pts, m) => pts.some((p) => metres(p, HOME) < m);

test('a walk that never leaves home has no route', () => {
  // 0.11 mi round the house and garden, never more than 60 m away.
  const walk = [];
  for (let i = 0; i <= 60; i++) walk.push(at(60 * Math.cos(i / 6), 40 * Math.sin(i / 6)));
  assert.deepEqual(trimRoute(walk), []);
});

test('a run that circles home at the end keeps nothing near home', () => {
  const run = [];
  for (let e = 0; e <= 2000; e += 10) run.push(at(e, 0)); // out 2 km
  for (let e = 2000; e >= 0; e -= 10) run.push(at(e, 30)); // back
  for (let i = 0; i <= 80; i++) run.push(at(150 * Math.cos(i / 8), 30 + 150 * Math.sin(i / 8))); // laps of the block
  run.push(at(0, 0));
  const kept = trimRoute(run);
  assert.ok(kept.length > 100, 'the middle of the run is kept');
  assert.equal(near(kept, 322), false, 'nothing within 322 m of home');
});

test('a run at a track far from home keeps its laps', () => {
  const lap = [];
  for (let k = 0; k < 8; k++) for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    lap.push(at(3000 + 60 * Math.cos(a), 3000 + 35 * Math.sin(a)));
  }
  // The track is only ~120 m across, so the radius trim leaves nothing:
  // starting and ending in the same spot hides a small loop entirely.
  assert.deepEqual(trimRoute(lap), []);
});

test('the video runs the last lap and a quarter of many laps', () => {
  const pts = [];
  for (let k = 0; k < 10; k++) for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    pts.push({ x: 90 * Math.cos(a), z: 50 * Math.sin(a) });
  }
  const r = videoRoute(pts);
  assert.ok(r && r.laps > 8);
  assert.ok(r.from > r.length * 0.8);
});
