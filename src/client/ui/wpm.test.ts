import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginWpm, currentWpm, freezeWpm, noteWordEntered, pauseWpm, resumeWpm, wordsPerMinute } from './wpm';

test('words per minute is entered words over elapsed minutes', () => {
  assert.equal(wordsPerMinute(0, 60_000), 0);
  assert.equal(wordsPerMinute(3, 0), 0);
  assert.equal(wordsPerMinute(3, 60_000), 3);
  assert.equal(wordsPerMinute(3, 30_000), 6);
  assert.equal(wordsPerMinute(1, 10_000), 6);
});

test('the running rate starts at the clock, counts entries, and freezes', () => {
  beginWpm(1_000);
  assert.equal(currentWpm(1_000), 0);
  noteWordEntered(11_000);
  noteWordEntered(21_000);
  assert.equal(currentWpm(31_000), 4);
  freezeWpm(31_000);
  assert.equal(currentWpm(91_000), 4);
  beginWpm(100_000);
  assert.equal(currentWpm(130_000), 0);
});

test('the ready pause is left out of the minutes', () => {
  beginWpm(1_000);
  noteWordEntered(11_000);
  assert.equal(currentWpm(21_000), 3);
  pauseWpm(21_000);
  assert.equal(currentWpm(51_000), 3);
  resumeWpm(51_000);
  assert.equal(currentWpm(61_000), 2);
});
