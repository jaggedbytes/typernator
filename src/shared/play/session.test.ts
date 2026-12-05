import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICTIONARY } from '../words/dictionary';
import { EPIC_WORDS, RARE_EXTRAS, UNCOMMON_EXTRAS } from '../words/obscure';
import { rarityMultiplier, wordDamage, wordPoints } from '../words/rarity';
import { bankSize, lengthForKey, LETTER_LENGTHS, MAX_WORD_LENGTH, mixSeed, pickWordBank } from '../words/pick-bank';
import {
  approach,
  backspace,
  BONUS_SECONDS,
  FUSE_SECONDS,
  pendingBankDamage,
  blockCount,
  blocksForLevel,
  changeLetterLength,
  createPlayStore,
  createSnapshot,
  cycleAim,
  fireWord,
  HIT_HOLD_SECONDS,
  landLetter,
  landShot,
  releaseBonus,
  setLetterLength,
  startReadyRound,
  sendWord,
  submitWord,
  typeLetter,
  type Block,
  type PlaySnapshot,
} from './session';

function brick(hp: number, maxHp = hp): Block {
  return {
    id: hp,
    hp,
    maxHp,
    speed: 0,
    progress: 0,
    lane: 0,
    columns: 1,
    fuse: 0,
    hold: 0,
    inbound: 0,
    volleys: [],
    scored: 0,
    doomed: false,
  };
}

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

test('longer words score on a curve and rare words score more', () => {
  assert.equal(rarityMultiplier('cat'), 1);
  assert.equal(rarityMultiplier('intelligence'), 1);
  assert.equal(wordPoints('cat'), 5);
  assert.equal(wordDamage('cat'), 3);
  assert.equal(wordDamage('peer'), 6);
  assert.equal(wordDamage('cite'), 8);
  assert.equal(wordDamage('quixotic'), 24);
  assert.equal(wordPoints('intelligence'), 42);
  assert.equal(rarityMultiplier('cholesterol'), 1.5);
  assert.equal(wordPoints('cholesterol'), 55);
  assert.equal(rarityMultiplier('guideline'), 2);
  assert.equal(rarityMultiplier('restriction'), 2);
  assert.equal(wordPoints('restriction'), 73);
  assert.equal(rarityMultiplier('quixotic'), 3);
  assert.equal(wordPoints('quixotic'), 68);
  assert.equal(DICTIONARY.includes('quixotic'), true);
  assert.ok(EPIC_WORDS.length > 500);
  assert.equal(new Set(DICTIONARY).size, DICTIONARY.length);
  for (const word of EPIC_WORDS) assert.equal(rarityMultiplier(word), 3);
  for (const word of UNCOMMON_EXTRAS) assert.equal(rarityMultiplier(word), 1.5);
  for (const word of RARE_EXTRAS) assert.equal(rarityMultiplier(word), 2);
});

test('banks favor common words over uncommon, rare, and epic', () => {
  const tally = (length: number) => {
    const counts = { common: 0, uncommon: 0, rare: 0, epic: 0 };
    for (let seed = 1; seed <= 400; seed += 1) {
      for (const word of pickWordBank(DICTIONARY, seed, 5, length)) {
        const tier = rarityMultiplier(word);
        if (tier === 1) counts.common += 1;
        else if (tier === 1.5) counts.uncommon += 1;
        else if (tier === 2) counts.rare += 1;
        else counts.epic += 1;
      }
    }
    return counts;
  };

  for (const length of [5, 6, 7, 8, 9, 10, 11, 12]) {
    const counts = tally(length);
    assert.ok(counts.common > counts.uncommon, `${length} common ${counts.common} uncommon ${counts.uncommon}`);
    assert.ok(counts.uncommon > counts.rare, `${length} uncommon ${counts.uncommon} rare ${counts.rare}`);
    assert.ok(counts.rare > counts.epic, `${length} rare ${counts.rare} epic ${counts.epic}`);
    for (let seed = 1; seed <= 40; seed += 1) {
      const seen = { common: 0, uncommon: 0, rare: 0, epic: 0 };
      for (const word of pickWordBank(DICTIONARY, seed, 5, length)) {
        const tier = rarityMultiplier(word);
        if (tier === 1) seen.common += 1;
        else if (tier === 1.5) seen.uncommon += 1;
        else if (tier === 2) seen.rare += 1;
        else seen.epic += 1;
      }
      assert.ok(seen.common >= seen.uncommon);
      assert.ok(seen.uncommon >= seen.rare);
      assert.ok(seen.rare >= seen.epic);
    }
  }
});

test('a new play rolls a new word bank', () => {
  const firstSeed = 4;
  const secondSeed = 11;
  const firstBank = pickWordBank(DICTIONARY, mixSeed(firstSeed, 3), 5, 3);
  const secondBank = pickWordBank(DICTIONARY, mixSeed(secondSeed, 3), 5, 3);
  assert.notDeepEqual(firstBank, secondBank);

  const seeds = [firstSeed, secondSeed];
  let cursor = 0;
  const store = createPlayStore(firstSeed, () => {
    cursor += 1;
    return seeds[cursor] ?? cursor;
  });
  assert.deepEqual(store.get().bank, firstBank);
  store.restart();
  assert.deepEqual(store.get().bank, secondBank);
  assert.equal(store.get().wave, 1);
  assert.equal(store.get().score, 0);
  assert.equal(store.get().status, 'play');
});

test('a word is dealt once in a play and a list can be all common words', () => {
  let allCommon = 0;
  for (let seed = 1; seed <= 80; seed += 1) {
    const bank = pickWordBank(DICTIONARY, seed, 5, 6);
    if (bank.every((word) => rarityMultiplier(word) === 1)) allCommon += 1;
  }
  assert.ok(allCommon > 0);

  let snapshot = createSnapshot(5);
  const dealt = new Set(snapshot.bank);
  for (let step = 0; step < 8; step += 1) {
    const length = snapshot.letterLength === 3 ? 4 : 3;
    snapshot = setLetterLength(snapshot, length, 5);
    for (const word of snapshot.bank) {
      assert.equal(dealt.has(word), false, word);
      dealt.add(word);
    }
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
  assert.equal(back.letterLength, 3);
  assert.ok(back.bank.every((word) => !start.bank.includes(word)));
});

test('a rarer word removes more hit points than its letters', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cite', 'peer'],
    buffer: '',
    blocks: [brick(6)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 4,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const sent = sendWord(snapshot, 'cite', 1);
  assert.equal(sent.blocks[0]?.hp, 6);
  assert.equal(sent.blocks[0]?.inbound, 4);
  assert.equal(sent.blocks[0]?.doomed, true);

  let current = sent;
  for (const hp of [4, 2, 0]) {
    current = landLetter(current, 1, 6);
    assert.equal(current.blocks[0]?.hp, hp);
  }
  assert.equal(landLetter(current, 1, 6).blocks.length, 0);

  const uncommon = sendWord({ ...snapshot, blocks: [brick(5)] }, 'peer', 1);
  assert.equal(uncommon.blocks[0]?.inbound, 4);
  assert.equal(uncommon.blocks[0]?.doomed, true);
});

test('typing a bank word damages the nearest block by its length', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cat', 'planet'],
    buffer: '',
    blocks: [brick(10), brick(4, 4)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'idle',
    aim: 1,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const typed = typeLetter(typeLetter(typeLetter(snapshot, 'c', 1), 'a', 1), 't', 1);
  assert.equal(typed.buffer, 'cat');
  assert.equal(typed.keystroke, 'match');
  assert.equal(typed.score, 0);

  const early = submitWord(typeLetter(snapshot, 'c', 1), 1);
  assert.equal(early.buffer, 'c');
  assert.equal(early.keystroke, 'miss');
  assert.equal(early.score, 0);

  const submitted = submitWord(typed, 1);
  assert.equal(submitted.lastShot, 'cat');
  assert.equal(submitted.score, wordPoints('cat'));
  assert.equal(submitted.blocks.at(-1)?.hp, 1);
  assert.deepEqual(submitted.bank, ['planet']);
});

test('a word destroys only the aimed block', () => {
  const snapshot: PlaySnapshot = {
    bank: ['planet', 'cat'],
    buffer: '',
    blocks: [brick(10), brick(4, 4)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 6,
    keystroke: 'idle',
    aim: 1,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const fired = fireWord(snapshot, 'planet', 1);
  assert.equal(fired.score, wordPoints('planet'));
  assert.equal(fired.blocks.length, 1);
  assert.equal(fired.blocks[0]?.hp, 10);
  assert.equal(fired.wave, 1);
});

test('a matching keystroke stays green and a miss leaves the buffer unchanged', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cat', 'cow'],
    buffer: '',
    blocks: [brick(4)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const matched = typeLetter(snapshot, 'c', 1);
  assert.equal(matched.buffer, 'c');
  assert.equal(matched.keystroke, 'match');

  const missed = typeLetter(matched, 'z', 1);
  assert.equal(missed.buffer, 'c');
  assert.equal(missed.keystroke, 'miss');
  assert.notEqual(typeLetter(missed, 'q', 1), missed);

  const edited = backspace(missed);
  assert.equal(edited.buffer, '');
  assert.equal(edited.keystroke, 'idle');
});

test('a sent word frees the next word before its shot lands', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cat', 'cow'],
    buffer: 'cat',
    blocks: [brick(4)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'match',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const sent = sendWord(snapshot, 'cat', 1);
  assert.equal(sent.buffer, '');
  assert.equal(sent.score, 0);
  assert.equal(sent.blocks[0]?.hp, 4);
  assert.deepEqual(sent.bank, ['cow']);

  const next = typeLetter(typeLetter(typeLetter(sent, 'c', 1), 'o', 1), 'w', 1);
  assert.equal(next.buffer, 'cow');
  assert.equal(next.score, 0);

  const landed = landShot(next, 'cat', 1);
  assert.equal(landed.score, wordPoints('cat'));
  assert.equal(landed.blocks[0]?.hp, 1);
  assert.equal(landed.buffer, 'cow');
});

test('letters damage the block one at a time and leave the typed word alone', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cow'],
    buffer: 'co',
    blocks: [brick(4)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'match',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const first = landLetter(snapshot, 1);
  assert.equal(first.score, 0);
  assert.equal(first.blocks[0]?.hp, 3);
  assert.equal(first.buffer, 'co');
  assert.deepEqual(first.bank, ['cow']);

  const second = landLetter(first, 1);
  assert.equal(second.score, 0);
  assert.equal(second.blocks[0]?.hp, 2);
});

test('extra missiles from one word stay on that block', () => {
  const snapshot: PlaySnapshot = {
    bank: ['planet'],
    buffer: '',
    blocks: [
      { ...brick(2), id: 4, speed: 0.4 },
      { ...brick(8), id: 8, speed: 0.4 },
    ],
    wave: 1,
    score: 0,
    lastShot: 'planet',
    letterLength: 6,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const grazed = landLetter(snapshot, 1, 4);
  assert.equal(grazed.blocks[0]?.hp, 1);
  assert.equal(grazed.blocks[0]?.speed, 0.4);
  assert.equal(grazed.blocks[0]?.hold, HIT_HOLD_SECONDS);
  assert.equal(grazed.blocks[1]?.hp, 8);
  assert.equal(grazed.blocks[1]?.speed, 0.4);

  const killed = landLetter(grazed, 1, 4);
  assert.equal(killed.blocks.length, 1);
  assert.equal(killed.blocks[0]?.id, 8);
  assert.equal(killed.blocks[0]?.hp, 8);

  const overkill = landLetter(killed, 1, 4);
  assert.equal(overkill, killed);
});

test('an overkill word stays on its block until the last missile, then the next word aims elsewhere', () => {
  const snapshot: PlaySnapshot = {
    bank: ['environment', 'cat'],
    buffer: 'environment',
    blocks: [
      { ...brick(1), id: 4, speed: 0.4 },
      { ...brick(8), id: 8, speed: 0.4 },
    ],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 11,
    keystroke: 'match',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const sent = sendWord(snapshot, 'environment', 1);
  assert.equal(sent.score, 0);
  assert.equal(sent.blocks[0]?.hp, 1);
  assert.equal(sent.blocks[0]?.doomed, true);
  assert.equal(sent.blocks[0]?.inbound, 11);
  assert.equal(sent.aim, 1);
  assert.equal(sent.blocks[sent.aim]?.id, 8);

  let current = sent;
  let previousScore = current.score;
  for (let count = 0; count < 10; count += 1) {
    current = landLetter(current, 1, 4);
    assert.equal(current.blocks.some((block) => block.id === 4), true);
    assert.ok(current.score > previousScore);
    previousScore = current.score;
  }
  assert.ok(current.score < wordPoints('environment'));
  assert.equal(current.blocks.find((block) => block.id === 4)?.scored, current.score);
  assert.equal(current.blocks.find((block) => block.id === 4)?.hp, 0);
  assert.equal(current.blocks.find((block) => block.id === 8)?.hp, 8);

  const done = landLetter(current, 1, 4);
  assert.equal(done.blocks.some((block) => block.id === 4), false);
  assert.equal(done.blocks[0]?.id, 8);
  assert.equal(done.score, wordPoints('environment'));
  assert.equal(landLetter(done, 1, 4), done);

  const next = sendWord(sent, 'cat', 1);
  assert.equal(next.blocks.find((block) => block.id === 8)?.inbound, 3);
  assert.equal(next.blocks.find((block) => block.id === 4)?.inbound, 11);
  assert.equal(next.aim, 1);
});

test('the next level waits until every block from this one is gone', () => {
  const snapshot: PlaySnapshot = {
    bank: ['environment', 'sentence'],
    buffer: '',
    blocks: [{ ...brick(1), id: 10, speed: 0.4, progress: 0.2 }],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 11,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const sent = sendWord(snapshot, 'environment', 1);
  assert.equal(sent.status, 'play');
  assert.equal(sent.wave, 1);
  assert.equal(sent.blocks.length, 1);
  assert.equal(sent.blocks[0]?.id, 10);
  assert.equal(sent.blocks[0]?.doomed, true);
  assert.equal(sent.letterLength, 11);
  assert.deepEqual(sent.bank, ['sentence']);
  assert.equal(sent.bank.includes('environment'), false);
  assert.equal(setLetterLength(sent, 4, 1), sent);
  assert.equal(typeLetter(sent, 'c', 1), sent);
  assert.equal(sendWord(sent, 'cat', 1), sent);

  let current = sent;
  for (let count = 0; count < 10; count += 1) {
    current = landLetter(current, 1, 10);
    assert.equal(current.wave, 1);
    assert.equal(current.status, 'play');
    assert.equal(current.blocks[0]?.id, 10);
  }
  const cleared = landLetter(current, 1, 10);
  assert.equal(cleared.status, 'play');
  assert.equal(cleared.wave, 1);
  assert.equal(cleared.blocks.length, 0);
  assert.equal(approach(cleared, 2).snapshot.status, 'play');

  const ready = startReadyRound(cleared);
  assert.equal(ready.status, 'bonus');
  assert.equal(BONUS_SECONDS, 5);
  assert.equal(ready.bonus, BONUS_SECONDS);
  assert.equal(ready.bonusHeld, true);
  assert.deepEqual(ready.bank, []);

  const open = releaseBonus(ready);
  const early = approach(open, BONUS_SECONDS - 0.1);
  assert.equal(early.snapshot.status, 'bonus');
  assert.equal(early.snapshot.wave, 1);
  const done = approach(early.snapshot, 0.1);
  assert.equal(done.snapshot.status, 'play');
  assert.equal(done.snapshot.wave, 2);
  assert.equal(done.snapshot.blocks.length, 1);
  assert.equal(done.snapshot.blocks[0]?.id, 20);
  assert.equal(done.snapshot.blocks[0]?.doomed, false);
  assert.equal(ready.letterLength, 11);
  assert.equal(done.snapshot.letterLength, 3);
  assert.equal(done.snapshot.bank.length, bankSize(3));
  assert.ok(done.snapshot.bank.every((word) => word.length === 3));
});

test('only a cleared 3-letter list is replaced, and longer lists show fewer words', () => {
  const sizes = new Map<number, number>([
    [3, 5],
    [4, 5],
    [5, 5],
    [6, 4],
    [7, 4],
    [8, 4],
    [9, 3],
    [10, 3],
    [11, 3],
    [12, 2],
  ]);
  let sized = createSnapshot(9);
  for (const length of LETTER_LENGTHS) {
    if (length !== sized.letterLength) sized = setLetterLength(sized, length, 9);
    assert.equal(bankSize(length), sizes.get(length));
    assert.equal(sized.bank.length, sizes.get(length));
    assert.ok(sized.bank.every((word) => word.length === length));
  }

  const open: PlaySnapshot = {
    bank: ['cat', 'dog'],
    buffer: '',
    blocks: [brick(40)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: ['cat', 'dog'],
  };
  const refilled = sendWord(sendWord(open, 'cat', 1), 'dog', 1);
  assert.equal(refilled.bank.length, 5);
  assert.ok(refilled.bank.every((word) => word.length === 3 && word !== 'cat' && word !== 'dog'));
  const fired = fireWord(fireWord(open, 'cat', 2), 'dog', 2);
  assert.equal(fired.bank.length, 5);
  assert.ok(fired.bank.every((word) => word.length === 3 && word !== 'cat' && word !== 'dog'));

  const fours: PlaySnapshot = { ...open, bank: ['care', 'deal'], letterLength: 4, seen: ['care', 'deal'] };
  const used = sendWord(sendWord(fours, 'care', 1), 'deal', 1);
  assert.equal(used.letterLength, 3);
  assert.equal(used.bank.length, 5);
  assert.ok(used.bank.every((word) => word.length === 3));
  const switched = setLetterLength(used, 6, 1);
  assert.equal(switched.bank.length, 4);
  assert.ok(switched.bank.every((word) => word.length === 6));
});

test('a hit holds the block still, then it falls once the hits stop', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cow'],
    buffer: '',
    blocks: [{ ...brick(4), id: 4, speed: 0.5, progress: 0.2 }],
    wave: 1,
    score: 0,
    lastShot: 'cow',
    letterLength: 3,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const hit = landLetter(snapshot, 1, 4);
  assert.equal(hit.blocks[0]?.progress, 0.2);
  assert.equal(hit.blocks[0]?.speed, 0.5);
  assert.equal(hit.blocks[0]?.hold, HIT_HOLD_SECONDS);

  const held = approach(hit, 0.2);
  assert.equal(held.snapshot.blocks[0]?.progress, 0.2);
  assert.ok((held.snapshot.blocks[0]?.hold ?? 0) > 0);

  const released = approach(held.snapshot, HIT_HOLD_SECONDS);
  assert.ok((released.snapshot.blocks[0]?.progress ?? 0) > 0.2);
  assert.equal(released.snapshot.blocks[0]?.hold, 0);
});

test('missile hits pause the explosion timer of a block sitting on the bank', () => {
  const sitting: PlaySnapshot = {
    bank: ['cow'],
    buffer: '',
    blocks: [{ ...brick(4), id: 4, speed: 0.5, progress: 1, fuse: 1 }],
    wave: 1,
    score: 0,
    lastShot: 'cow',
    letterLength: 3,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const hit = landLetter(sitting, 1, 4);
  assert.equal(hit.blocks[0]?.fuse, 1);
  assert.equal(hit.blocks[0]?.hold, HIT_HOLD_SECONDS);
  assert.equal(pendingBankDamage(hit), 3);

  const paused = approach(hit, 0.2);
  assert.equal(paused.breaches.length, 0);
  assert.equal(paused.snapshot.bankHp, 10);
  assert.equal(paused.snapshot.blocks[0]?.fuse, 1);
  assert.ok((paused.snapshot.blocks[0]?.hold ?? 0) > 0);

  const resumed = approach(paused.snapshot, HIT_HOLD_SECONDS);
  assert.equal(resumed.breaches.length, 0);
  assert.ok((resumed.snapshot.blocks[0]?.fuse ?? 1) < 1);
  assert.equal(resumed.snapshot.blocks[0]?.hold, 0);
});

test('later levels add tougher blocks and smaller ones', () => {
  const first = createSnapshot(3);
  assert.equal(blockCount(1), 1);
  assert.equal(first.blocks.length, 1);
  assert.equal(first.blocks[0]?.hp, 4);
  assert.equal(first.aim, 0);

  assert.equal(blockCount(3), 2);
  const third = blocksForLevel(3);
  assert.equal(third.length, 2);
  assert.ok((third[0]?.hp ?? 0) > (first.blocks[0]?.hp ?? 0));
  assert.ok((third[1]?.hp ?? 0) < (third[0]?.hp ?? 0));
  assert.equal(blockCount(9), 4);

  const leading = (level: number) =>
    blocksForLevel(level).reduce((lead, block) => (block.progress > lead.progress ? block : lead)).lane;
  assert.notEqual(leading(3), leading(4));
});

test('tab cycles the aimed block and a block that reaches the bank hurts it', () => {
  const snapshot: PlaySnapshot = {
    bank: ['cat'],
    buffer: '',
    blocks: [
      { ...brick(6), speed: 0.5, progress: 0, lane: 0 },
      { ...brick(3), id: 2, speed: 0.5, progress: 0.2, lane: 1 },
    ],
    wave: 3,
    score: 0,
    lastShot: '',
    letterLength: 3,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusHeld: false,
    seen: [],
  };

  const aimed = cycleAim(snapshot);
  assert.equal(aimed.aim, 1);
  assert.equal(cycleAim(aimed).aim, 0);
  assert.equal(cycleAim(snapshot, -1).aim, 1);

  const middle: PlaySnapshot = {
    ...snapshot,
    blocks: [
      { ...brick(6), id: 1, lane: 0 },
      { ...brick(3), id: 2, lane: 1 },
      { ...brick(3), id: 3, lane: 2 },
    ],
    aim: 1,
  };
  assert.equal(cycleAim(middle, 1).aim, 2);
  assert.equal(cycleAim(middle, -1).aim, 0);

  const struck = landLetter(aimed, 1);
  assert.equal(struck.blocks[1]?.hp, 2);
  assert.equal(struck.blocks[0]?.hp, 6);

  const arrived = approach(snapshot, 2);
  assert.equal(arrived.breaches.length, 0);
  assert.equal(arrived.snapshot.bankHp, 10);
  assert.equal(arrived.snapshot.blocks[0]?.progress, 1);
  assert.ok((arrived.snapshot.blocks[0]?.fuse ?? 0) > 0);
  assert.equal(pendingBankDamage(arrived.snapshot), 9);

  const saved = landLetter({ ...arrived.snapshot, aim: 1, blocks: arrived.snapshot.blocks.map((block) => ({ ...block, hp: 1 })) }, 1);
  assert.equal(saved.bankHp, 10);
  assert.equal(saved.blocks.length, 1);

  const hit = approach(arrived.snapshot, FUSE_SECONDS);
  assert.equal(hit.breaches.length, 2);
  assert.equal(hit.snapshot.blocks[0]?.id, 30);
  assert.equal(hit.snapshot.bankHp, 1);
  assert.equal(hit.snapshot.status, 'play');

  const armed = approach({ ...snapshot, bankHp: 4 }, 2);
  const ended = approach(armed.snapshot, FUSE_SECONDS);
  assert.equal(ended.snapshot.status, 'over');
  assert.equal(ended.snapshot.bankHp, 0);
  assert.equal(typeLetter(ended.snapshot, 'c', 1), ended.snapshot);
});
