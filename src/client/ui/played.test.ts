import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highestScoredPlayed, longestPlayed, mostScoredPlayed, type PlayedWord } from './played.ts';
import { wordPoints } from '../../shared/words/rarity.ts';

function played(word: string): PlayedWord {
  return { word, points: wordPoints(word) };
}

test('the longest word is the one with the most letters', () => {
  const words = [played('cat'), played('peer'), played('intelligence')];
  assert.equal(longestPlayed(words)?.word, 'intelligence');
  assert.equal(longestPlayed([]), undefined);
});

test('the highest scored word is hidden when it has no multiplier', () => {
  const words = [played('cat'), played('peer'), played('intelligence')];
  assert.equal(highestScoredPlayed(words), undefined);
  assert.equal(mostScoredPlayed(words)?.word, 'intelligence');
});

test('the highest scored word keeps a rarity multiplier', () => {
  const words = [played('intelligence'), played('restriction'), played('quixotic')];
  assert.equal(longestPlayed(words)?.word, 'intelligence');
  assert.equal(highestScoredPlayed(words)?.word, 'restriction');
  assert.ok(wordPoints('restriction') > wordPoints('quixotic'));
});
