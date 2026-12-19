// Tests for scripts/lib/stats.mjs. Expected values are computed by hand.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mean, median, stdev, rate, agreement, summarize, pairedDifference } from '../scripts/lib/stats.mjs';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not within ${eps} of ${b}`);

test('mean, median and stdev match hand-computed values', () => {
  near(mean([1, 2, 3, 4]), 2.5);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  near(stdev([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(32 / 7)); // sample standard deviation, n - 1
  assert.equal(stdev([5]), null, 'one value has no sample deviation');
});

test('missing measurements are ignored, never counted as zero', () => {
  near(mean([2, null, undefined, 4, Number.NaN]), 3);
  assert.equal(mean([]), null);
  assert.equal(median([null]), null);
  const s = summarize([null, 1, 3]);
  assert.deepEqual([s.n, s.mean, s.min, s.max, s.range], [2, 2, 1, 3, 2]);
  assert.equal(summarize([]).mean, null);
});

test('rate ignores non-booleans and agreement is the share of the most common item', () => {
  assert.equal(rate([true, false, true, null]), 2 / 3);
  assert.equal(rate([null]), null);
  assert.equal(agreement(['a', 'a', 'b']), 2 / 3);
  assert.equal(agreement(['a', 'a', 'a']), 1);
  assert.equal(agreement([null, undefined]), null);
});

test('paired differences count better, tied and worse cases', () => {
  const p = pairedDifference([[1, 3], [2, 2], [4, 3], [null, 5]]);
  assert.equal(p.n, 3);
  assert.equal(p.better, 1);
  assert.equal(p.tied, 1);
  assert.equal(p.worse, 1);
  near(p.meanDifference, (2 + 0 - 1) / 3);
  assert.equal(pairedDifference([]).meanDifference, null);
});
