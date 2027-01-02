import test from 'node:test';
import assert from 'node:assert/strict';
import { restingFor, savedRest } from './restingBaseline.ts';

// Jan 20 2027, 10 AM by the phone's clock; `day(n)` is midnight n days before.
const START = new Date(2027, 0, 20, 10).getTime();
const day = (n, h = 0) => new Date(2027, 0, 20 - n, h).getTime();
const days = (bpms) => bpms.map((bpm, i) => ({ at: day(i + 1), bpm }));

test("today's reading, however it changes, doesn't move the rate", () => {
  const past = days([53, 54, 53, 52, 53]);
  const base = restingFor(past, START);
  assert.equal(base, 53);
  for (const bpm of [45, 54, 70]) assert.equal(restingFor([...past, { at: day(0), bpm }], START), base);
  // The same at 7 AM and at 11 PM that day.
  assert.equal(restingFor([...past, { at: day(0), bpm: 45 }], day(0, 23)), base);
});

test('the lower of 14 days and the last 3', () => {
  assert.equal(restingFor(days([50, 50, 50, 60, 60, 60, 60, 60]), START), 50);
  assert.equal(restingFor(days([60, 60, 60, 50, 50, 50, 50, 50]), START), 50);
});

test('two earlier readings: the latest of them', () => {
  assert.equal(restingFor(days([58, 52]), START), 58);
});

test("a brand-new watch: today's reading from before it started", () => {
  assert.equal(restingFor([{ at: day(0), bpm: 61 }], START), 61);
  assert.equal(restingFor([{ at: day(0, 12), bpm: 61 }], START), null);
  assert.equal(restingFor([], START), null);
});

test('a WHOOP and a watch together', () => {
  const both = days([52, 52, 52, 52]).concat(days([58, 58, 58, 58]));
  assert.equal(restingFor(both, START), 55);
  assert.equal(restingFor([...both, { at: day(0, 6), bpm: 58 }], START), 55);
});

test('the saved rate', () => {
  assert.equal(savedRest({ rest: 53, walk: 0 }), 53);
  for (const x of [null, undefined, {}, { rest: 'x' }, { rest: 0 }]) assert.equal(savedRest(x), null);
});
