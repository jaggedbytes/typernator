import { DICTIONARY } from './dictionary';

export const BANK_SIZE = 8;
export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 45;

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

function lengthsIn(dictionary: readonly string[]): number[] {
  const found = new Set<number>();
  for (const word of dictionary) {
    if (word.length >= MIN_WORD_LENGTH && word.length <= MAX_WORD_LENGTH) {
      found.add(word.length);
    }
  }
  return [...found].sort((left, right) => left - right);
}

function chooseLengths(lengths: readonly number[], size: number): number[] {
  if (lengths.length === 0 || size <= 0) return [];
  if (lengths.length <= size) return [...lengths];

  const chosen: number[] = [];
  const used = new Set<number>();
  for (let slot = 0; slot < size; slot += 1) {
    const index = Math.round((slot * (lengths.length - 1)) / (size - 1));
    let cursor = index;
    while (cursor < lengths.length && used.has(lengths[cursor] ?? -1)) cursor += 1;
    if (cursor >= lengths.length) {
      cursor = index;
      while (cursor >= 0 && used.has(lengths[cursor] ?? -1)) cursor -= 1;
    }
    const length = lengths[cursor];
    if (length === undefined || used.has(length)) continue;
    used.add(length);
    chosen.push(length);
  }
  return chosen;
}

function pickWordOfLength(
  dictionary: readonly string[],
  length: number,
  used: ReadonlySet<string>,
  random: RandomSource
): string | undefined {
  const choices = dictionary.filter((word) => word.length === length && !used.has(word));
  if (choices.length === 0) return undefined;
  const index = Math.floor(random() * choices.length);
  return choices[index];
}

export function pickWordBank(
  dictionary: readonly string[] = DICTIONARY,
  seed = 1,
  size = BANK_SIZE
): string[] {
  const random = mulberry32(seed);
  const lengths = chooseLengths(lengthsIn(dictionary), size);
  const used = new Set<string>();
  const bank: string[] = [];

  for (const length of lengths) {
    const word = pickWordOfLength(dictionary, length, used, random);
    if (!word) continue;
    used.add(word);
    bank.push(word);
  }

  if (bank.length < size) {
    const remaining = dictionary.filter(
      (word) =>
        word.length >= MIN_WORD_LENGTH &&
        word.length <= MAX_WORD_LENGTH &&
        !used.has(word)
    );
    while (bank.length < size && remaining.length > 0) {
      const index = Math.floor(random() * remaining.length);
      const word = remaining.splice(index, 1)[0];
      if (!word) break;
      used.add(word);
      bank.push(word);
    }
  }

  return bank.sort((left, right) => left.length - right.length || left.localeCompare(right));
}
