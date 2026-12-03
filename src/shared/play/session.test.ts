import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICTIONARY } from '../words/dictionary';
import { pickWordBank } from '../words/pick-bank';
import { fireWord, typeLetter, type PlaySnapshot } from './session';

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

test('a bank mixes word lengths and stays stable for a seed', () => {
  const bank = pickWordBank(DICTIONARY, 42);
  assert.equal(bank.length, 8);
  assert.ok(new Set(bank.map((word) => word.length)).size >= 4);
  assert.deepEqual(pickWordBank(DICTIONARY, 42), bank);
  assert.notDeepEqual(pickWordBank(DICTIONARY, 99), bank);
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
  };

  const fired = fireWord(snapshot, 'planet', 1);
  assert.equal(fired.score, 6);
  assert.equal(fired.blocks.length, 1);
  assert.equal(fired.blocks[0]?.hp, 8);
});
