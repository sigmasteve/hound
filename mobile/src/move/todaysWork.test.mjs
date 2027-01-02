// Checks for Today's work (todaysWork.ts), pure, run in CI's App typecheck job:
//   node --experimental-strip-types --test src/move/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkCard, clock, workKindOf } from './todaysWork.ts';

const at = (h, m) => new Date(2027, 0, 2, h, m).toISOString();
const part = (id, kind, start, seconds, mi, extra = {}) => ({ id, kind, name: kind, startedAt: start, seconds, distanceMi: mi, pts: 0, ...extra });

// Steve's session, Jan 2 2027: 5K, walk, 5K, walk, 5K, cooldown (out of order, as the lists come).
const steve = [
  part('c', 'walk', at(10, 10), 18 * 60, 1.0),
  part('r1', 'run', at(8, 10), 27 * 60 + 40, 3.11),
  part('w1', 'walk', at(8, 38), 15 * 60, 0.8),
  part('r2', 'run', at(8, 55), 28 * 60 + 5, 3.1),
  part('w2', 'walk', at(9, 23), 14 * 60, 0.7),
  part('r3', 'run', at(9, 40), 28 * 60 + 30, 3.12),
];

test("Steve's 3 × 5K day: runs are tiles, walks lines, the last walk the cooldown", () => {
  const c = buildWorkCard(steve, 'mi', 'Saturday, Jan 2');
  assert.deepEqual(c.big, { v: '3 × 5K', u: null });
  assert.deepEqual(
    c.rows.map((r) => [r.label, r.tile]),
    [
      ['5K run', true],
      ['Walk', false],
      ['5K run', true],
      ['Walk', false],
      ['5K run', true],
      ['Cooldown', false],
    ],
  );
  assert.equal(c.rows[0].time, '27:40');
  assert.equal(c.rows[0].side, '8:54 /mi');
  assert.match(c.rows[2].kicker, /^RUN 2 · /);
  assert.deepEqual(c.stats.map((s) => s.l), ['In all', 'Time', 'Run pace /mi']);
  assert.equal(c.stats[0].v, '11.83 mi');
  assert.equal(c.stats[1].v, '2:11:15');
  assert.equal(c.folded, 0);
});

test('one run of no race distance: the miles are the big number', () => {
  const c = buildWorkCard([part('r', 'run', at(7, 0), 36 * 60, 4.02)], 'mi', 'x');
  assert.deepEqual(c.big, { v: '4.02', u: 'mi' });
  assert.equal(c.rows[0].label, 'Run');
});

test('in km', () => {
  const c = buildWorkCard([part('r', 'run', at(7, 0), 25 * 60, 3.107)], 'km', 'x');
  assert.deepEqual(c.big, { v: '5K', u: null });
  assert.equal(c.rows[0].side, '5:00 /km');
});

test('a day with no distance: time is the big number, workouts the tiles', () => {
  const c = buildWorkCard(
    [part('b', 'other', at(6, 0), 45 * 60, null, { name: 'Bootcamp', pts: 6120 }), part('s', 'other', at(18, 0), 15 * 60, null, { name: 'Stretch', pts: 600 })],
    'mi',
    'x',
  );
  assert.deepEqual(c.big, { v: '1:00', u: 'h:min' });
  assert.deepEqual(c.rows.map((r) => [r.label, r.tile, r.side]), [
    ['Bootcamp', true, '6,120 pts'],
    ['Stretch', true, '600 pts'],
  ]);
  assert.ok(c.stats.some((s) => s.l === 'Move points' && s.v === '6,720'));
});

test('a long day folds the rest into one line', () => {
  const ps = Array.from({ length: 12 }, (_, i) => part(`p${i}`, i % 2 ? 'walk' : 'run', at(6, i * 20), 600, 1));
  const c = buildWorkCard(ps, 'mi', 'x');
  assert.equal(c.rows.length, 8);
  assert.equal(c.folded, 5);
  assert.equal(c.rows[7].label, '+5 more');
});

test('nothing today is no card', () => {
  assert.equal(buildWorkCard([], 'mi', 'x'), null);
});

test('clock and kinds', () => {
  assert.equal(clock(3723), '1:02:03');
  assert.equal(clock(59.6), '1:00');
  assert.equal(workKindOf('steps', 'Outdoor Run'), 'run');
  assert.equal(workKindOf('steps', 'Hiking'), 'hike');
  assert.equal(workKindOf('steps', 'Walk'), 'walk');
  assert.equal(workKindOf('cycling', 'Outdoor Cycling'), 'ride');
  assert.equal(workKindOf('strength_light', 'Strength'), 'other');
});

// Jan 2 2027: Steve's 5K recorded in Hound also came back from Health as
// "Running · Hound · 34 min" (and WHOOP writes one too): one 5K, not two runs.
test("A recording's copies from Health or another app count once", () => {
  const rec = part('rec', 'run', at(6, 26), 34 * 60, 3.1, { recorded: true });
  const healthCopy = part('hk', 'run', at(6, 26), 34 * 60, 3.1);
  const whoop = part('wh', 'other', at(6, 27), 32 * 60, null, { name: 'Running', pts: 0 });
  const laterWalk = part('w', 'walk', at(7, 5), 15 * 60, 0.8);
  const c = buildWorkCard([healthCopy, rec, whoop, laterWalk], 'mi', 'Saturday, Jan 2');
  assert.deepEqual(c.big, { v: '5K', u: null });
  assert.deepEqual(c.rows.map((r) => [r.id, r.label]), [['rec', '5K run'], ['w', 'Cooldown']]);
});
