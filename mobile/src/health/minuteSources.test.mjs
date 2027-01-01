// Checks for minuteSources.ts: pure, so it runs in plain node in CI:
//   node --experimental-strip-types --test src/health/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minuteSources } from './minuteSources.ts';

const T0 = Date.parse('2027-01-01T15:36:00Z');
const min = (m) => T0 + m * 60_000;
const WATCH = 'com.apple.health.9C1A';
const PHONE = 'com.apple.health.iPhone';
const WHOOP = 'com.whoop.iphone';

// A watch record every 3 minutes across an hour's class.
const watch = Array.from({ length: 20 }, (_, i) => ({ start: min(i * 3), end: min(i * 3 + 3), bundle: WATCH }));

test('only watch and phone: read as before', () => {
  const phone = [{ start: min(5), end: min(12), bundle: PHONE }];
  assert.deepEqual(minuteSources([...watch, ...phone], [WATCH, PHONE]), { mode: 'all' });
});

test('a WHOOP day record: read the watch and phone only', () => {
  const day = { start: Date.parse('2027-01-01T05:00:00Z'), end: Date.parse('2027-01-02T05:00:00Z'), bundle: WHOOP };
  assert.deepEqual(minuteSources([day, ...watch], [WATCH, PHONE, WHOOP]), { mode: 'some', bundles: [PHONE, WATCH].sort() });
});

test('hourly records are long too', () => {
  const hour = { start: min(0), end: min(60), bundle: WHOOP };
  assert.deepEqual(minuteSources([hour, ...watch], [WATCH, WHOOP]), { mode: 'some', bundles: [WATCH] });
});

test('a WHOOP and nothing else: no minute can be placed', () => {
  const day = { start: min(-600), end: min(840), bundle: WHOOP };
  assert.deepEqual(minuteSources([day], [WHOOP]), { mode: 'none' });
});

test('a short record from the same source as a long one still leaves it out', () => {
  const recs = [{ start: min(-600), end: min(840), bundle: WHOOP }, { start: min(1), end: min(2), bundle: WHOOP }, ...watch];
  assert.deepEqual(minuteSources(recs, [WATCH, WHOOP]), { mode: 'some', bundles: [WATCH] });
});

test("Apple's own sources are never left out, however long a record", () => {
  const typed = { start: min(-600), end: min(840), bundle: 'com.apple.Health' };
  const longWatch = { start: min(0), end: min(60), bundle: WATCH };
  assert.deepEqual(minuteSources([typed, longWatch], ['com.apple.Health', WATCH]), { mode: 'all' });
  const day = { start: min(-600), end: min(840), bundle: WHOOP };
  assert.deepEqual(minuteSources([typed, day, ...watch], ['com.apple.Health', WATCH, WHOOP]), { mode: 'some', bundles: ['com.apple.Health', WATCH].sort() });
});

test('a 30-minute record is not long', () => {
  assert.deepEqual(minuteSources([{ start: min(0), end: min(30), bundle: PHONE }], [PHONE]), { mode: 'all' });
});

test('no records at all', () => {
  assert.deepEqual(minuteSources([], []), { mode: 'all' });
});
