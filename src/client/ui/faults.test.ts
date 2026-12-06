import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginFaults, currentFaults, noteFault, totalScore } from './faults.ts';

test('faults come off the score and the total stops at zero', () => {
  assert.equal(totalScore(38, 3), 35);
  assert.equal(totalScore(38, 0), 38);
  assert.equal(totalScore(5, 5), 0);
  assert.equal(totalScore(5, 12), 0);
});

test('faults count rejected keystrokes and reset with the run', () => {
  beginFaults();
  assert.equal(currentFaults(), 0);
  noteFault();
  noteFault();
  assert.equal(currentFaults(), 2);
  beginFaults();
  assert.equal(currentFaults(), 0);
});
