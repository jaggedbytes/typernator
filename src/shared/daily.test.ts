import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateFromUtcDay, daysBetweenUtcDays, isUtcDay, utcDay } from './daily';
import { createPlayStore } from './play/session';
import { seedFromDay } from './words/pick-bank';

test('daily dates validate and round-trip as UTC calendar days', () => {
  assert.equal(utcDay(dateFromUtcDay('2025-03-08') ?? new Date(0)), '2025-03-08');
  assert.equal(isUtcDay('2024-02-29'), true);
  assert.equal(isUtcDay('2025-02-29'), false);
  assert.equal(isUtcDay('2025-3-08'), false);
  assert.equal(daysBetweenUtcDays('2025-03-01', '2025-03-08'), 7);
  assert.equal(daysBetweenUtcDays('2025-03-08', '2025-03-01'), undefined);
});

test('a day seed produces the same starting word bank for every run on that UTC day', () => {
  const morning = new Date('2025-03-08T01:00:00.000Z');
  const evening = new Date('2025-03-08T22:00:00.000Z');
  const nextDay = new Date('2025-03-09T01:00:00.000Z');
  const seed = seedFromDay(morning);
  const store = createPlayStore(seed);
  const startingBank = [...store.get().bank];

  assert.equal(seed, seedFromDay(evening));
  assert.notEqual(seed, seedFromDay(nextDay));
  store.restart(seedFromDay(evening));
  assert.deepEqual(store.get().bank, startingBank);
});
