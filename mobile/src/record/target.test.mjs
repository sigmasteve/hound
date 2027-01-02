// Checks for stopping a recording at a distance (target.ts):
//   node --experimental-strip-types --test src/record/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossedAt, progressLine, targetById, targetChoices, MILE_M } from './target.ts';

test('the crossing time is between the two fixes, at an even pace', () => {
  // 4,990 m at t=1000 s, 5,010 m at t=1006 s: 5,000 m is halfway, t=1003 s.
  assert.equal(crossedAt(4990, 1_000_000, 5010, 1_006_000, 5000), 1_003_000);
});

test('no crossing before the target, or once past it', () => {
  assert.equal(crossedAt(4000, 0, 4990, 1000, 5000), null);
  assert.equal(crossedAt(5000, 0, 5020, 1000, 5000), null);
  assert.equal(crossedAt(5001, 0, 5020, 1000, 5000), null);
});

test('landing exactly on it counts', () => {
  assert.equal(crossedAt(4990, 0, 5000, 3000, 5000), 3000);
});

test('no target, no crossing', () => {
  assert.equal(crossedAt(0, 0, 10, 1000, 0), null);
});

test('the choices follow the unit', () => {
  assert.equal(targetChoices('mi')[0].m, MILE_M);
  assert.equal(targetChoices('km')[0].m, 1000);
  assert.equal(targetById('5k').m, 5000);
  assert.equal(targetById('nope'), null);
  assert.equal(targetById(null), null);
});

test('the progress line stops at the target', () => {
  assert.equal(progressLine(5166, targetById('5k'), 'mi'), '3.11 of 5K');
  assert.equal(progressLine(9000, targetById('5k'), 'km'), '5.00 of 5K');
});
