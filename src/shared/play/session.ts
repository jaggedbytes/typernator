import { DICTIONARY } from '../words/dictionary';
import {
  BANK_SIZE,
  LETTER_LENGTHS,
  MIN_WORD_LENGTH,
  mixSeed,
  pickWordBank,
} from '../words/pick-bank';

export type Block = {
  hp: number;
  maxHp: number;
};

export type Keystroke = 'idle' | 'match' | 'miss';

export type PlaySnapshot = {
  bank: readonly string[];
  buffer: string;
  blocks: readonly Block[];
  wave: number;
  score: number;
  lastShot: string;
  letterLength: number;
  keystroke: Keystroke;
};

const STACK_SIZE = 6;

function createBlocks(wave: number): Block[] {
  const base = 4 + (wave - 1) * 3;
  const step = 2 + wave;
  const blocks: Block[] = [];
  for (let index = 0; index < STACK_SIZE; index += 1) {
    const fromBottom = STACK_SIZE - 1 - index;
    const maxHp = base + fromBottom * step;
    blocks.push({ hp: maxHp, maxHp });
  }
  return blocks;
}

function applyDamage(blocks: readonly Block[], damage: number): Block[] {
  const next = blocks.map((block) => ({ ...block }));
  let remaining = damage;
  for (let index = next.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const block = next[index];
    if (!block) continue;
    const dealt = Math.min(block.hp, remaining);
    block.hp -= dealt;
    remaining -= dealt;
  }
  return next.filter((block) => block.hp > 0);
}

export function createSnapshot(seed: number, wave = 1, score = 0): PlaySnapshot {
  return {
    bank: pickWordBank(DICTIONARY, mixSeed(seed, MIN_WORD_LENGTH), BANK_SIZE, MIN_WORD_LENGTH),
    buffer: '',
    blocks: createBlocks(wave),
    wave,
    score,
    lastShot: '',
    letterLength: MIN_WORD_LENGTH,
    keystroke: 'idle',
  };
}

function refillBank(snapshot: PlaySnapshot, seed: number): string[] {
  return pickWordBank(
    DICTIONARY,
    mixSeed(seed, snapshot.wave * 1000 + snapshot.score + snapshot.letterLength),
    BANK_SIZE,
    snapshot.letterLength
  );
}

export function fireWord(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  if (!snapshot.bank.includes(word)) return snapshot;

  const bank = snapshot.bank.filter((entry) => entry !== word);
  const blocks = applyDamage(snapshot.blocks, word.length);
  const score = snapshot.score + word.length;
  const cleared = blocks.length === 0;

  if (cleared) {
    const wave = snapshot.wave + 1;
    return {
      bank: pickWordBank(DICTIONARY, mixSeed(seed, wave), BANK_SIZE, snapshot.letterLength),
      buffer: '',
      blocks: createBlocks(wave),
      wave,
      score,
      lastShot: word,
      letterLength: snapshot.letterLength,
      keystroke: 'idle',
    };
  }

  return {
    bank: bank.length > 0 ? bank : refillBank({ ...snapshot, score }, seed),
    buffer: '',
    blocks,
    wave: snapshot.wave,
    score,
    lastShot: word,
    letterLength: snapshot.letterLength,
    keystroke: 'idle',
  };
}

export function setLetterLength(
  snapshot: PlaySnapshot,
  length: number,
  seed: number
): PlaySnapshot {
  if (!LETTER_LENGTHS.includes(length) || length === snapshot.letterLength) return snapshot;

  return {
    ...snapshot,
    letterLength: length,
    buffer: '',
    keystroke: 'idle',
    bank: pickWordBank(DICTIONARY, mixSeed(seed, length), BANK_SIZE, length),
  };
}

export function changeLetterLength(
  snapshot: PlaySnapshot,
  direction: -1 | 1,
  seed: number
): PlaySnapshot {
  const currentIndex = LETTER_LENGTHS.indexOf(snapshot.letterLength);
  const start = currentIndex === -1 ? 0 : currentIndex;
  const nextIndex = Math.min(LETTER_LENGTHS.length - 1, Math.max(0, start + direction));
  const nextLength = LETTER_LENGTHS[nextIndex];
  if (nextLength === undefined) return snapshot;
  return setLetterLength(snapshot, nextLength, seed);
}

export function typeLetter(snapshot: PlaySnapshot, letter: string, seed: number): PlaySnapshot {
  if (!/^[a-z]$/.test(letter)) return snapshot;
  const buffer = snapshot.buffer + letter;
  const canContinue = snapshot.bank.some((word) => word.startsWith(buffer));
  if (!canContinue) return { ...snapshot, keystroke: 'miss' };

  return { ...snapshot, buffer, keystroke: 'match' };
}

export function submitWord(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (!snapshot.bank.includes(snapshot.buffer)) {
    if (!snapshot.buffer) return snapshot;
    return { ...snapshot, keystroke: 'miss' };
  }
  return fireWord(snapshot, snapshot.buffer, seed);
}

export function sendWord(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  if (!snapshot.bank.includes(word)) return snapshot;
  const bank = snapshot.bank.filter((entry) => entry !== word);
  return {
    ...snapshot,
    bank: bank.length > 0 ? bank : refillBank(snapshot, seed),
    buffer: '',
    keystroke: 'idle',
  };
}

function settleDamage(
  snapshot: PlaySnapshot,
  damage: number,
  seed: number,
  lastShot: string
): PlaySnapshot {
  if (damage <= 0) return snapshot;
  const blocks = applyDamage(snapshot.blocks, damage);
  const score = snapshot.score + damage;
  if (blocks.length === 0) {
    const wave = snapshot.wave + 1;
    return {
      bank: pickWordBank(DICTIONARY, mixSeed(seed, wave), BANK_SIZE, snapshot.letterLength),
      buffer: '',
      blocks: createBlocks(wave),
      wave,
      score,
      lastShot,
      letterLength: snapshot.letterLength,
      keystroke: 'idle',
    };
  }
  return { ...snapshot, blocks, score, lastShot };
}

export function landShot(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  return settleDamage(snapshot, word.length, seed, word);
}

export function landLetter(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  return settleDamage(snapshot, 1, seed, snapshot.lastShot);
}

export function backspace(snapshot: PlaySnapshot): PlaySnapshot {
  if (!snapshot.buffer) {
    if (snapshot.keystroke === 'idle') return snapshot;
    return { ...snapshot, keystroke: 'idle' };
  }
  const buffer = snapshot.buffer.slice(0, -1);
  return { ...snapshot, buffer, keystroke: buffer.length > 0 ? 'match' : 'idle' };
}

export type PlayStore = {
  get: () => PlaySnapshot;
  subscribe: (listener: () => void) => () => void;
  typeLetter: (letter: string) => void;
  backspace: () => void;
  fire: (word: string) => void;
  submit: () => void;
  send: (word: string) => void;
  land: (word: string) => void;
  landLetter: () => void;
  changeLength: (direction: -1 | 1) => void;
  setLength: (length: number) => void;
};

export function createPlayStore(seed: number): PlayStore {
  let snapshot = createSnapshot(seed);
  const listeners = new Set<() => void>();

  const publish = (next: PlaySnapshot) => {
    if (next === snapshot) return;
    snapshot = next;
    for (const listener of listeners) listener();
  };

  return {
    get: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    typeLetter(letter) {
      publish(typeLetter(snapshot, letter, seed));
    },
    backspace() {
      publish(backspace(snapshot));
    },
    fire(word) {
      publish(fireWord(snapshot, word, seed));
    },
    submit() {
      publish(submitWord(snapshot, seed));
    },
    send(word) {
      publish(sendWord(snapshot, word, seed));
    },
    land(word) {
      publish(landShot(snapshot, word, seed));
    },
    landLetter() {
      publish(landLetter(snapshot, seed));
    },
    changeLength(direction) {
      publish(changeLetterLength(snapshot, direction, seed));
    },
    setLength(length) {
      publish(setLetterLength(snapshot, length, seed));
    },
  };
}
