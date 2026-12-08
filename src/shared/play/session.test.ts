import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICTIONARY } from '../words/dictionary';
import { EPIC_WORDS, RARE_EXTRAS, UNCOMMON_EXTRAS } from '../words/obscure';
import { rarityMultiplier, wordDamage, wordPoints } from '../words/rarity';
import {
  bankSize,
  LETTER_LENGTHS,
  MIXED_LENGTH,
  mixSeed,
  pickMixedBank,
  pickShuffleBank,
  pickWordBank,
  SHUFFLE_LENGTH,
  SHUFFLE_LETTER_BUDGET,
  SUPER_LENGTH,
  STARTER_LENGTHS,
} from '../words/pick-bank';
import {
  approach,
  backspace,
  BONUS_SECONDS,
  readySeconds,
  tuneBonusDuration,
  FUSE_SECONDS,
  FORM_SECONDS,
  FORM_SETTLE_SECONDS,
  pendingBankDamage,
  bankHealthForLevel,
  previewedBankHealth,
  blockCount,
  blocksForLevel,
  createPlayStore,
  createSnapshot,
  cycleAim,
  aimAtBlock,
  fireWord,
  HIT_HOLD_SECONDS,
  landLetter,
  landShot,
  leaveShuffle,
  returnToSurge,
  releaseBonus,
  startReadyRound,
  sendWord,
  submitWord,
  typeLetter,
  useShuffle,
  useSuperShuffle,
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
    forming: 0,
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
  const firstBank = pickMixedBank(DICTIONARY, mixSeed(firstSeed, MIXED_LENGTH));
  const secondBank = pickMixedBank(DICTIONARY, mixSeed(secondSeed, MIXED_LENGTH));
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

  let snapshot: PlaySnapshot = { ...createSnapshot(5, 4), blocks: [brick(500)] };
  const dealt = new Set(snapshot.bank);
  const remember = (bank: readonly string[]) => {
    for (const word of bank) {
      assert.equal(dealt.has(word), false, word);
      dealt.add(word);
    }
  };
  for (let step = 0; step < 3; step += 1) {
    for (const word of [...snapshot.bank]) snapshot = sendWord(snapshot, word, 5);
    assert.equal(snapshot.shuffles, step + 1, `pass ${step}`);
    remember(snapshot.bank);
    snapshot = useShuffle(snapshot, 5);
    assert.equal(snapshot.shuffles, step + 1);
    remember(snapshot.bank);
    snapshot = leaveShuffle(snapshot, 5);
    remember(snapshot.bank);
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

test('clearing a level earns a shuffle even when the word list remains', () => {
  const playing: PlaySnapshot = {
    bank: ['cat', 'dog'],
    buffer: '',
    blocks: [brick(3)],
    wave: 2,
    score: 0,
    lastShot: '',
    letterLength: MIXED_LENGTH,
    keystroke: 'idle',
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: ['cat', 'dog'],
    shuffles: 0,
    superShuffles: 0,
  };
  const won = sendWord(playing, 'cat', 1);
  assert.equal(won.blocks[0]?.doomed, true);
  assert.deepEqual(won.bank, ['dog']);
  assert.equal(won.shuffles, 1);
  assert.equal(sendWord(won, 'dog', 1), won);

  const lastWord: PlaySnapshot = { ...playing, bank: ['cat'], seen: ['cat'] };
  const both = sendWord(lastWord, 'cat', 1);
  assert.equal(both.blocks[0]?.doomed, true);
  assert.equal(both.bank.length, 0);
  assert.equal(both.shuffles, 2);

  const rareList: PlaySnapshot = { ...playing, bank: ['planet'], letterLength: SHUFFLE_LENGTH, seen: ['planet'] };
  const shuffledWin = sendWord(rareList, 'planet', 1);
  assert.equal(shuffledWin.blocks[0]?.doomed, true);
  assert.equal(shuffledWin.shuffles, 1);
  assert.equal(shuffledWin.superShuffles, 1);
});

test('a finished 3–5 list earns a shuffle, and the shuffle list does not', () => {
  const seed = 7;
  const start: PlaySnapshot = { ...createSnapshot(seed, 12), blocks: [brick(500)] };
  assert.equal(start.shuffles, 0);
  assert.equal(useShuffle(start, seed), start);
  assert.equal(leaveShuffle(start, seed), start);

  let mixed = start;
  for (const word of [...start.bank]) mixed = sendWord(mixed, word, seed);
  assert.equal(mixed.shuffles, 1);
  assert.equal(mixed.letterLength, MIXED_LENGTH);
  assert.ok(mixed.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
  assert.ok(mixed.bank.every((word) => !start.bank.includes(word)));

  const shuffled = useShuffle(mixed, seed);
  assert.equal(shuffled.shuffles, 1);
  assert.equal(shuffled.letterLength, SHUFFLE_LENGTH);
  assert.equal(shuffled.buffer, '');
  assert.ok(shuffled.bank.length > 0);
  assert.ok(shuffled.bank.length <= 5);
  const letters = shuffled.bank.reduce((sum, word) => sum + word.length, 0);
  assert.ok(letters <= SHUFFLE_LETTER_BUDGET);
  assert.ok(
    shuffled.bank.every((word) => word.length > 5 || rarityMultiplier(word) >= 2),
    shuffled.bank.join(' ')
  );
  assert.equal(useShuffle(shuffled, seed), shuffled);

  let finished = shuffled;
  for (const word of [...shuffled.bank]) finished = sendWord(finished, word, seed);
  assert.equal(finished.shuffles, 0);
  assert.equal(finished.superShuffles, 1);
  assert.equal(finished.letterLength, MIXED_LENGTH);
  assert.ok(finished.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
  assert.ok(finished.bank.every((word) => !shuffled.bank.includes(word)));
});

test('a super shuffle hits every block and is earned by finishing a shuffle list', () => {
  const board: PlaySnapshot = {
    bank: ['cat'],
    buffer: '',
    blocks: [brick(3), { ...brick(4), id: 8, lane: 1, columns: 2 }],
    wave: 3,
    score: 0,
    lastShot: '',
    letterLength: SUPER_LENGTH,
    keystroke: 'idle',
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: ['cat'],
    shuffles: 0,
    superShuffles: 0,
  };
  const hit = fireWord(board, 'cat', 1);
  assert.equal(hit.blocks.length, 1);
  assert.equal(hit.blocks[0]?.id, 8);
  assert.equal(hit.blocks[0]?.hp, 1);
  assert.equal(hit.blocks[0]?.scored, wordPoints('cat'));
  assert.equal(hit.score, wordPoints('cat'));
  assert.equal(hit.superShuffles, 0);
  assert.equal(hit.shuffles, 0);

  const armed = sendWord({ ...board, bank: ['cat', 'dog'], blocks: [brick(6), { ...brick(6), id: 8, lane: 1, columns: 2 }] }, 'cat', 1);
  assert.equal(armed.blocks.length, 2);
  assert.equal(armed.blocks[0]?.inbound, 3);
  assert.equal(armed.blocks[1]?.inbound, 3);
  assert.equal(armed.blocks[0]?.doomed, false);
  assert.equal(armed.blocks[1]?.doomed, false);

  const seed = 4;
  let mixed: PlaySnapshot = { ...createSnapshot(seed, 8), blocks: [brick(500)] };
  for (const word of [...mixed.bank]) mixed = sendWord(mixed, word, seed);
  const shuffled = useShuffle(mixed, seed);
  let done = shuffled;
  for (const word of [...shuffled.bank]) done = sendWord(done, word, seed);
  assert.equal(done.superShuffles, 1);
  assert.equal(done.letterLength, MIXED_LENGTH);
  const superList = useSuperShuffle(done, seed);
  assert.equal(superList.letterLength, SUPER_LENGTH);
  assert.equal(superList.superShuffles, 1);
  assert.equal(superList.shuffles, done.shuffles);
  assert.ok(superList.bank.length > 0);
  assert.ok(superList.bank.reduce((sum, word) => sum + word.length, 0) <= SHUFFLE_LETTER_BUDGET);
  assert.ok(superList.bank.every((word) => word.length > 5 || rarityMultiplier(word) >= 2));
  const back = leaveShuffle(superList, seed);
  assert.equal(back.letterLength, MIXED_LENGTH);
  assert.ok(back.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
  assert.ok(back.bank.every((word) => !superList.bank.includes(word)));

  const fromShuffle = useSuperShuffle({ ...shuffled, superShuffles: 1 }, seed);
  assert.equal(fromShuffle.letterLength, SUPER_LENGTH);
  assert.equal(fromShuffle.superShuffles, 1);
  assert.equal(useSuperShuffle(fromShuffle, seed), fromShuffle);
  const again = returnToSurge(fromShuffle, seed);
  assert.equal(again.letterLength, SHUFFLE_LENGTH);
  assert.equal(again.superShuffles, 1);
  assert.equal(again.shuffles, fromShuffle.shuffles);
  assert.ok(again.bank.length > 0);
  assert.equal(returnToSurge(again, seed), again);
});

test('leaving a shuffle deals a new 3–5 list and preserves its unused charge', () => {
  const seed = 9;
  let mixed: PlaySnapshot = { ...createSnapshot(seed, 3), blocks: [brick(500)] };
  const first = [...mixed.bank];
  for (const word of first) mixed = sendWord(mixed, word, seed);
  const earned = [...mixed.bank];
  const shuffled = useShuffle(mixed, seed);
  const back = leaveShuffle(shuffled, seed);
  assert.equal(back.shuffles, 1);
  assert.equal(back.letterLength, MIXED_LENGTH);
  assert.equal(back.bank.length, 5);
  assert.ok(back.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
  for (const word of [...first, ...earned, ...shuffled.bank]) {
    assert.equal(back.bank.includes(word), false, word);
  }

  for (let draw = 1; draw <= 30; draw += 1) {
    const bank = pickShuffleBank(DICTIONARY, draw);
    const total = bank.reduce((sum, word) => sum + word.length, 0);
    assert.ok(bank.length > 0 && bank.length <= 5);
    assert.ok(total <= SHUFFLE_LETTER_BUDGET, `${bank.join(' ')} is ${total} letters`);
    assert.ok(bank.every((word) => word.length > 5 || rarityMultiplier(word) >= 2));
    assert.equal(new Set(bank).size, bank.length);
  }
});

test('entering and leaving Surge or Super without a word preserves the charge', () => {
  const seed = 21;
  const mixed: PlaySnapshot = {
    ...createSnapshot(seed, 1),
    blocks: [brick(500)],
    shuffles: 1,
    superShuffles: 1,
  };

  const surge = useShuffle(mixed, seed);
  assert.equal(surge.shuffles, 1);
  assert.equal(sendWord(surge, 'not-a-word', seed), surge);
  const backFromSurge = leaveShuffle(surge, seed);
  assert.equal(backFromSurge.shuffles, 1);

  const superMode = useSuperShuffle(mixed, seed);
  assert.equal(superMode.superShuffles, 1);
  assert.equal(fireWord(superMode, 'not-a-word', seed), superMode);
  const backFromSuper = leaveShuffle(superMode, seed);
  assert.equal(backFromSuper.superShuffles, 1);
});

test('the first valid Surge or Super word spends exactly one charge', () => {
  const seed = 22;
  const mixed: PlaySnapshot = {
    ...createSnapshot(seed, 1),
    blocks: [brick(500)],
    shuffles: 2,
    superShuffles: 2,
  };

  const surge = { ...useShuffle(mixed, seed), bank: ['planet', 'garden'] };
  const firstSurgeWord = sendWord(surge, 'planet', seed);
  assert.equal(firstSurgeWord.shuffles, 1);
  assert.equal(firstSurgeWord.shuffleChargeSpent, true);
  const secondSurgeWord = sendWord(firstSurgeWord, 'garden', seed);
  assert.equal(secondSurgeWord.shuffles, 1);

  const superMode = { ...useSuperShuffle(mixed, seed), bank: ['planet', 'garden'] };
  const firstSuperWord = fireWord(superMode, 'planet', seed);
  assert.equal(firstSuperWord.superShuffles, 1);
  assert.equal(firstSuperWord.superShuffleChargeSpent, true);
  const secondSuperWord = fireWord(firstSuperWord, 'garden', seed);
  assert.equal(secondSuperWord.superShuffles, 1);

  const returnedToSurge = returnToSurge(firstSuperWord, seed);
  assert.equal(returnedToSurge.superShuffleChargeSpent, true);
  const surgeWord = sendWord({ ...returnedToSurge, bank: ['planet'] }, 'planet', seed);
  assert.equal(surgeWord.shuffles, 1);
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
    missed: '',
    aim: 1,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
  assert.equal(submitted.score, 0);
  assert.equal(submitted.blocks.at(-1)?.scored, wordPoints('cat'));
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
    missed: '',
    aim: 1,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
  };

  const matched = typeLetter(snapshot, 'c', 1);
  assert.equal(matched.buffer, 'c');
  assert.equal(matched.keystroke, 'match');

  const missed = typeLetter(matched, 'z', 1);
  assert.equal(missed.buffer, 'c');
  assert.equal(missed.keystroke, 'miss');
  assert.equal(missed.missed, 'z');

  const swapped = typeLetter(missed, 'q', 1);
  assert.equal(swapped.buffer, 'c');
  assert.equal(swapped.missed, 'q');
  assert.equal(typeLetter(swapped, '-', 1), swapped);
  assert.equal(typeLetter(swapped, "'", 1), swapped);

  const continued = typeLetter(swapped, 'o', 1);
  assert.equal(continued.buffer, 'co');
  assert.equal(continued.missed, '');
  assert.equal(continued.keystroke, 'match');

  const rejected = typeLetter(continued, 'z', 1);
  const cleared = backspace(rejected);
  assert.equal(cleared.buffer, 'co');
  assert.equal(cleared.missed, '');
  assert.equal(cleared.keystroke, 'match');

  const edited = backspace(backspace(cleared));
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
  assert.equal(landed.score, 0);
  assert.equal(landed.blocks[0]?.scored, wordPoints('cat'));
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
  };

  const sent = sendWord(snapshot, 'environment', 1);
  assert.equal(sent.score, 0);
  assert.equal(sent.blocks[0]?.hp, 1);
  assert.equal(sent.blocks[0]?.doomed, true);
  assert.equal(sent.blocks[0]?.inbound, 11);
  assert.equal(sent.aim, 1);
  assert.equal(sent.blocks[sent.aim]?.id, 8);

  let current = sent;
  let previousScored = 0;
  for (let count = 0; count < 10; count += 1) {
    current = landLetter(current, 1, 4);
    assert.equal(current.blocks.some((block) => block.id === 4), true);
    assert.equal(current.score, 0);
    const scored = current.blocks.find((block) => block.id === 4)?.scored ?? 0;
    assert.ok(scored > previousScored);
    previousScored = scored;
  }
  assert.ok(previousScored < wordPoints('environment'));
  assert.equal(current.blocks.find((block) => block.id === 4)?.scored, previousScored);
  assert.equal(current.blocks.find((block) => block.id === 4)?.hp, 0);
  assert.equal(current.blocks.find((block) => block.id === 8)?.hp, 8);

  const done = landLetter(current, 1, 4);
  assert.equal(done.blocks.some((block) => block.id === 4), false);
  assert.equal(done.blocks[0]?.id, 8);
  assert.equal(done.score, wordPoints('environment'));
  assert.equal(done.lastShot, 'environment');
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
  assert.equal(sent.shuffles, 1);
  const sealed = { ...sent, shuffles: 1 };
  assert.equal(useShuffle(sealed, 1), sealed);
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
  assert.equal(ready.bonusMax, BONUS_SECONDS);
  assert.equal(readySeconds(900, 300, 3), 5);
  assert.equal(readySeconds(900, 600, 6), 6.25);
  const stretched = tuneBonusDuration({ ...ready, bonus: 4.9, bonusMax: 5 }, 6.25);
  assert.equal(stretched.bonusMax, 6.25);
  assert.ok(Math.abs(stretched.bonus - 6.15) < 0.001);
  assert.equal(ready.bonusHeld, true);
  assert.deepEqual(ready.bank, []);

  const open = releaseBonus(ready);
  const early = approach(open, BONUS_SECONDS - 0.1);
  assert.equal(early.snapshot.status, 'bonus');
  assert.equal(early.snapshot.wave, 1);
  const done = approach(early.snapshot, 0.1);
  assert.equal(done.snapshot.status, 'play');
  assert.equal(done.snapshot.wave, 2);
  assert.equal(done.snapshot.bankHp, 20);
  assert.equal(done.snapshot.bankMaxHp, 20);
  assert.equal(done.snapshot.blocks.length, 1);
  assert.equal(done.snapshot.blocks[0]?.id, 20);
  assert.equal(done.snapshot.blocks[0]?.doomed, false);
  assert.equal(ready.letterLength, 11);
  assert.equal(done.snapshot.shuffles, 1);
  assert.equal(done.snapshot.letterLength, MIXED_LENGTH);
  assert.equal(done.snapshot.bank.length, 5);
  assert.ok(done.snapshot.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
  assert.equal(new Set(done.snapshot.bank.map((word) => word.length)).size, 3);
});

test('every fifth level awards a Super as soon as its last block explodes', () => {
  const destroyLastBlock = (wave: number, superShuffles = 0) => landLetter({
    ...createSnapshot(1, wave),
    blocks: [brick(1)],
    superShuffles,
  }, 1);

  const fourth = destroyLastBlock(4);
  assert.equal(fourth.blocks.length, 0);
  assert.equal(fourth.superShuffles, 0);

  const fifth = destroyLastBlock(5);
  assert.equal(fifth.status, 'play');
  assert.equal(fifth.superShuffles, 1);
  const ready = startReadyRound(fifth);
  assert.equal(ready.status, 'bonus');
  assert.equal(ready.superShuffles, 1);

  const tenth = destroyLastBlock(10, 2);
  assert.equal(tenth.superShuffles, 3);
});

test('the mixed list refills, and a spent longer list returns to it', () => {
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
  for (const length of LETTER_LENGTHS) {
    const size = sizes.get(length) ?? 0;
    assert.equal(bankSize(length), size);
    const bank = pickWordBank(DICTIONARY, 9, size, length);
    assert.equal(bank.length, size);
    assert.ok(bank.every((word) => word.length === length));
  }

  const open: PlaySnapshot = {
    bank: ['cat', 'care'],
    buffer: '',
    blocks: [brick(40)],
    wave: 1,
    score: 0,
    lastShot: '',
    letterLength: MIXED_LENGTH,
    keystroke: 'idle',
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: ['cat', 'care'],
    shuffles: 0,
    superShuffles: 0,
  };
  const refilled = sendWord(sendWord(open, 'cat', 1), 'care', 1);
  assert.equal(refilled.letterLength, MIXED_LENGTH);
  assert.equal(refilled.shuffles, 1);
  assert.equal(refilled.bank.length, 5);
  assert.ok(refilled.bank.every((word) => STARTER_LENGTHS.includes(word.length) && word !== 'cat' && word !== 'care'));
  assert.equal(new Set(refilled.bank.map((word) => word.length)).size, 3);
  const fired = fireWord(fireWord(open, 'cat', 2), 'care', 2);
  assert.equal(fired.letterLength, MIXED_LENGTH);
  assert.equal(fired.shuffles, 1);
  assert.equal(fired.bank.length, 5);
  assert.ok(fired.bank.every((word) => STARTER_LENGTHS.includes(word.length) && word !== 'cat' && word !== 'care'));

  const fours: PlaySnapshot = { ...open, bank: ['care', 'deal'], letterLength: 4, wave: 12, seen: ['care', 'deal'] };
  const used = sendWord(sendWord(fours, 'care', 1), 'deal', 1);
  assert.equal(used.letterLength, MIXED_LENGTH);
  assert.equal(used.shuffles, 0);
  assert.equal(used.bank.length, 5);
  assert.ok(used.bank.every((word) => STARTER_LENGTHS.includes(word.length)));
});

test('the mixed list has enough words to clear a level', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const bank = pickMixedBank(DICTIONARY, seed);
    assert.ok(bank.length <= 5);
    assert.equal(new Set(bank).size, bank.length);
    assert.deepEqual(
      [...new Set(bank.map((word) => word.length))].sort((left, right) => left - right),
      [3, 4, 5]
    );
  }

  for (const wave of [1, 2, 4, 8, 12]) {
    let snapshot = createSnapshot(wave * 3, wave);
    let shots = 0;
    while (snapshot.blocks.length > 0 && shots < 80) {
      const word = snapshot.bank[0];
      assert.ok(word, `wave ${wave} ran out of words`);
      const next = fireWord(snapshot, word, wave);
      assert.notEqual(next, snapshot);
      snapshot = next;
      shots += 1;
    }
    assert.equal(snapshot.blocks.length, 0, `wave ${wave} still has blocks after ${shots} words`);
  }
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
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
  const wordsToClear = (hp: number) => Math.ceil(hp / wordDamage('cat'));
  const first = createSnapshot(3);
  assert.equal(first.bankHp, 10);
  assert.equal(first.bankMaxHp, 10);
  assert.equal(blockCount(1), 1);
  assert.equal(first.blocks.length, 1);
  assert.equal(first.blocks[0]?.hp, 4);
  assert.equal(wordsToClear(4), 2);
  const secondHp = blocksForLevel(2)[0]?.hp ?? 0;
  assert.equal(secondHp, 10);
  assert.equal(wordsToClear(secondHp), 4);
  let previous = 0;
  for (let level = 1; level <= 12; level += 1) {
    const lead = blocksForLevel(level)[0]?.hp ?? 0;
    assert.ok(lead > previous, `level ${level} has ${lead} hp`);
    previous = lead;
  }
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
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: 10,
    bankMaxHp: 10,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: [],
    shuffles: 0,
    superShuffles: 0,
  };

  const selected = aimAtBlock(snapshot, 1);
  assert.equal(selected.aim, 1);
  assert.equal(aimAtBlock(snapshot, -1), snapshot);
  assert.equal(aimAtBlock(snapshot, 2), snapshot);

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
  assert.equal(hit.snapshot.blocks.length, 2);
  assert.equal(hit.snapshot.blocks[0]?.id, 6);
  assert.equal(hit.snapshot.blocks[0]?.hp, 6);
  assert.equal(hit.snapshot.blocks[0]?.progress, 0);
  assert.ok((hit.snapshot.blocks[0]?.forming ?? 0) > 0);
  assert.equal(hit.snapshot.blocks[1]?.hp, 3);
  assert.equal(hit.snapshot.blocks[1]?.progress, 0);
  assert.ok((hit.snapshot.blocks[1]?.forming ?? 0) > 0);
  assert.equal(hit.snapshot.bankHp, 1);
  assert.equal(hit.snapshot.status, 'play');

  const crowd = blocksForLevel(9);
  assert.equal(crowd.length, 4);
  const lead = crowd[0];
  assert.ok(lead);
  const woundedLead = { ...lead, hp: 5, speed: 1, progress: 1, fuse: 0.01 };
  const spilled = approach(
    { ...createSnapshot(1, 9), blocks: [woundedLead, ...crowd.slice(1)], bankHp: 40 },
    1
  );
  assert.equal(spilled.breaches.length, 1);
  assert.equal(spilled.snapshot.bankHp, 35);
  assert.equal(spilled.snapshot.blocks.length, 4);
  const returned = spilled.snapshot.blocks.find((block) => block.id === woundedLead.id);
  assert.equal(returned?.hp, 5);
  assert.equal(returned?.maxHp, lead.maxHp);
  assert.equal(returned?.progress, 0);
  assert.equal(returned?.fuse, 0);
  assert.ok((returned?.forming ?? 0) > 0);
  const neighbor = spilled.snapshot.blocks[1];
  assert.equal(neighbor?.id, crowd[1]?.id);
  assert.ok((neighbor?.progress ?? 0) > (crowd[1]?.progress ?? 0));

  const held = approach(spilled.snapshot, 0.05);
  const waiting = held.snapshot.blocks.find((block) => block.id === woundedLead.id);
  assert.equal(waiting?.hp, 5);
  assert.equal(waiting?.progress, 0);
  assert.ok((waiting?.forming ?? 0) < (returned?.forming ?? 0));
  assert.ok((held.snapshot.blocks[1]?.progress ?? 0) > (neighbor?.progress ?? 0));

  const released = approach(held.snapshot, FORM_SECONDS + FORM_SETTLE_SECONDS);
  const moving = released.snapshot.blocks.find((block) => block.id === woundedLead.id);
  assert.equal(moving?.hp, 5);
  assert.equal(moving?.forming, 0);
  assert.ok((moving?.progress ?? 0) > 0);

  const fresh = createSnapshot(1);
  const leaking = approach(
    {
      ...fresh,
      blocks: [{ ...brick(4), speed: 1, progress: 1, fuse: 0.01 }],
    },
    1
  );
  assert.equal(leaking.breaches.length, 1);
  assert.equal(leaking.snapshot.bankHp, 6);
  assert.equal(leaking.snapshot.status, 'play');

  const wounded = releaseBonus(startReadyRound({ ...fresh, blocks: [], bankHp: 6 }));
  const second = approach(wounded, BONUS_SECONDS).snapshot;
  assert.equal(second.wave, 2);
  assert.equal(second.bankHp, 16);
  assert.equal(second.bankMaxHp, 20);

  const topped = releaseBonus(startReadyRound({ ...createSnapshot(1, 10), blocks: [], bankHp: 64 }));
  const restored = approach(topped, BONUS_SECONDS).snapshot;
  assert.equal(restored.wave, 11);
  assert.equal(restored.bankMaxHp, 100);
  assert.equal(restored.bankHp, 74);
  const nearlyFull = releaseBonus(startReadyRound({ ...createSnapshot(1, 10), blocks: [], bankHp: 95 }));
  assert.equal(approach(nearlyFull, BONUS_SECONDS).snapshot.bankHp, 100);
  const alreadyFull = releaseBonus(startReadyRound({ ...createSnapshot(1, 10), blocks: [] }));
  assert.equal(approach(alreadyFull, BONUS_SECONDS).snapshot.bankHp, 100);

  assert.deepEqual(previewedBankHealth(80, 100, bankHealthForLevel(11), 10), { hp: 90, max: 100 });
  assert.deepEqual(previewedBankHealth(95, 100, 100, 5), { hp: 100, max: 100 });
  assert.deepEqual(previewedBankHealth(40, 50, 60, 10), { hp: 50, max: 60 });

  const capped = createSnapshot(1, 10);
  assert.equal(capped.bankHp, 100);
  assert.equal(createSnapshot(1, 16).bankHp, 100);
  const lethalLead = createSnapshot(1, 17).blocks[0];
  assert.ok(lethalLead);
  assert.equal(lethalLead.hp, 100);
  const endedByOne = approach(
    { ...createSnapshot(1, 17), blocks: [{ ...lethalLead, speed: 1, progress: 1, fuse: 0.01 }] },
    1
  );
  assert.equal(endedByOne.snapshot.bankHp, 0);
  assert.equal(endedByOne.snapshot.status, 'over');

  const armed = approach({ ...snapshot, bankHp: 4 }, 2);
  const ended = approach(armed.snapshot, FUSE_SECONDS);
  assert.equal(ended.snapshot.status, 'over');
  assert.equal(ended.snapshot.bankHp, 0);
  assert.equal(typeLetter(ended.snapshot, 'c', 1), ended.snapshot);
});
