import { DICTIONARY } from './dictionary';

export const BANK_SIZE = 5;
export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 12;

type RandomSource = () => number;

export function seedFromDay(date: Date): number {
  const day = date.toISOString().slice(0, 10);
  let hash = 2166136261;
  for (let index = 0; index < day.length; index += 1) {
    hash = Math.imul(hash ^ day.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

export function mixSeed(seed: number, salt: number): number {
  return (Math.imul(seed ^ salt, 0x9e3779b1) ^ (seed >>> 16)) >>> 0;
}

function mulberry32(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function availableLengths(dictionary: readonly string[] = DICTIONARY): number[] {
  const found = new Set<number>();
  for (const word of dictionary) {
    if (word.length >= MIN_WORD_LENGTH && word.length <= MAX_WORD_LENGTH) {
      found.add(word.length);
    }
  }
  return [...found].sort((left, right) => left - right);
}

export const LETTER_LENGTHS = availableLengths();

/** Keyboard 1 is the shortest bank, then each key adds one letter. 0 is the longest. */
export function lengthForKey(key: string): number | undefined {
  if (!/^[0-9]$/.test(key)) return undefined;
  const digit = Number(key);
  const length = digit === 0 ? MAX_WORD_LENGTH : MIN_WORD_LENGTH + digit - 1;
  return LETTER_LENGTHS.includes(length) ? length : undefined;
}

export function pickWordBank(
  dictionary: readonly string[] = DICTIONARY,
  seed = 1,
  size = BANK_SIZE,
  length = MIN_WORD_LENGTH
): string[] {
  const choices = dictionary.filter((word) => word.length === length);
  if (choices.length === 0 || size <= 0) return [];

  const random = mulberry32(seed);
  const pool = [...choices];
  const bank: string[] = [];
  while (bank.length < size && pool.length > 0) {
    const index = Math.floor(random() * pool.length);
    const word = pool.splice(index, 1)[0];
    if (!word) break;
    bank.push(word);
  }

  return bank.sort((left, right) => left.localeCompare(right));
}
