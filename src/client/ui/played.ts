import { rarityMultiplier, wordPoints } from '../../shared/words/rarity';

export type PlayedWord = {
  word: string;
  points: number;
};

let played: PlayedWord[] = [];

/** Drop the words from the run that just ended. */
export function beginPlayed(): void {
  played = [];
}

/** A bank word was entered. */
export function noteWordPlayed(word: string): void {
  played = [...played, { word, points: wordPoints(word) }];
}

export function playedWords(): readonly PlayedWord[] {
  return played;
}

/** The longest word entered. A tie goes to the higher score. */
export function longestPlayed(words: readonly PlayedWord[]): PlayedWord | undefined {
  let longest: PlayedWord | undefined;
  for (const entry of words) {
    if (!longest || entry.word.length > longest.word.length) {
      longest = entry;
      continue;
    }
    if (entry.word.length === longest.word.length && entry.points > longest.points) longest = entry;
  }
  return longest;
}

/** The highest-point word, including common words. */
export function mostScoredPlayed(words: readonly PlayedWord[]): PlayedWord | undefined {
  let best: PlayedWord | undefined;
  for (const entry of words) {
    if (!best || entry.points > best.points) {
      best = entry;
      continue;
    }
    if (entry.points === best.points && rarityMultiplier(entry.word) > rarityMultiplier(best.word)) best = entry;
  }
  return best;
}

/** The highest-scoring word, when that word carried a rarity multiplier. */
export function highestScoredPlayed(words: readonly PlayedWord[]): PlayedWord | undefined {
  const best = mostScoredPlayed(words);
  if (!best || rarityMultiplier(best.word) === 1) return undefined;
  return best;
}
