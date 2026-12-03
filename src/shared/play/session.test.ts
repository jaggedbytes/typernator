import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICTIONARY } from '../words/dictionary';
import { lengthForKey, LETTER_LENGTHS, MAX_WORD_LENGTH, pickWordBank } from '../words/pick-bank';
import {
  changeLetterLength,
  createSnapshot,
  fireWord,
  setLetterLength,
  typeLetter,
  type PlaySnapshot,
} from './session';

const blocked = ['ass', 'bitch', 'cunt', 'dick', 'fuck', 'porn', 'sex', 'shit', 'slut'];

test('dictionary words are lowercase and at least 3 letters', () => {
  assert.ok(DICTIONARY.length > 1000);
  for (const word of DICTIONARY) {
    assert.match(word, /^[a-z]{3,45}$/);
  }
  for (const word of blocked) {
    assert.equal(DICTIONARY.includes(word), false);
  }
});

test('a bank is one letter length and defaults to 3', () => {
  const bank = pickWordBank(DICTIONARY, 42);
  assert.equal(bank.length, 5);
  assert.ok(bank.every((word) => word.length === 3));
  assert.deepEqual(pickWordBank(DICTIONARY, 42), bank);
  const fives = pickWordBank(DICTIONARY, 42, 8, 5);
  assert.ok(fives.every((word) => word.length === 5));
});

test('left and right step the letter length and stop at the ends', () => {
  const seed = 7;
  const start = createSnapshot(seed);
  assert.equal(start.letterLength, 3);
  assert.ok(start.bank.every((word) => word.length === 3));

  const longer = changeLetterLength(start, 1, seed);
  assert.equal(longer.letterLength, 4);
  assert.ok(longer.bank.every((word) => word.length === 4));
  assert.equal(longer.buffer, '');

  const shorter = changeLetterLength(longer, -1, seed);
  assert.equal(shorter.letterLength, 3);
  assert.equal(changeLetterLength(start, -1, seed), start);

  let stepped = start;
  for (let index = 0; index < LETTER_LENGTHS.length + 2; index += 1) {
    stepped = changeLetterLength(stepped, 1, seed);
  }
  assert.equal(stepped.letterLength, MAX_WORD_LENGTH);
  assert.equal(LETTER_LENGTHS.at(-1), MAX_WORD_LENGTH);
  assert.ok(stepped.bank.every((word) => word.length === stepped.letterLength));
});

test('number keys jump to a letter length, with 1 at 3 and 0 at 12', () => {
  assert.deepEqual(
    LETTER_LENGTHS,
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  );
  assert.equal(lengthForKey('1'), 3);
  assert.equal(lengthForKey('2'), 4);
  assert.equal(lengthForKey('9'), 11);
  assert.equal(lengthForKey('0'), 12);
  assert.equal(lengthForKey('a'), undefined);

  const seed = 7;
  const start = createSnapshot(seed);
  const twelves = setLetterLength(start, lengthForKey('0') ?? 0, seed);
  assert.equal(twelves.letterLength, 12);
  assert.ok(twelves.bank.every((word) => word.length === 12));

  const sixes = setLetterLength(twelves, lengthForKey('4') ?? 0, seed);
  assert.equal(sixes.letterLength, 6);
  assert.ok(sixes.bank.every((word) => word.length === 6));
  assert.equal(setLetterLength(sixes, 13, seed), sixes);

  const back = setLetterLength(sixes, lengthForKey('1') ?? 0, seed);
  assert.deepEqual(back.bank, start.bank);
});

test('typing a bank word damages the nearest block by its length', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cat', 'planet'],
    buffer: '',
    blocks: [
      { hp: 10, maxHp: 10 },
      { hp: 4, maxHp: 4 },
    ],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
  };

  const typed = typeLetter(typeLetter(typeLetter(snapshot, 'c', 1), 'a', 1), 't', 1);
  assert.equal(typed.lastShot, 'cat');
  assert.equal(typed.score, 3);
  assert.equal(typed.blocks.at(-1)?.hp, 1);
  assert.deepEqual(typed.bank, ['planet']);
});

test('a longer word carries leftover damage into the next block', () => {
  const snapshot: PlaySnapshot = {
    bank: ['planet', 'cat'],
    buffer: '',
    blocks: [
      { hp: 10, maxHp: 10 },
      { hp: 4, maxHp: 4 },
    ],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 6,
  };

  const fired = fireWord(snapshot, 'planet', 1);
  assert.equal(fired.score, 6);
  assert.equal(fired.blocks.length, 1);
  assert.equal(fired.blocks[0]?.hp, 8);
});
