import { DICTIONARY } from '../words/dictionary';
import {
  BANK_SIZE,
  LETTER_LENGTHS,
  MIN_WORD_LENGTH,
  mixSeed,
  pickWordBank,
} from '../words/pick-bank';

export type Block = {
  id: number;
  hp: number;
  maxHp: number;
  speed: number;
  progress: number;
  lane: number;
  columns: number;
  fuse: number;
};

export type Breach = {
  id: number;
  lane: number;
  columns: number;
};

export type Keystroke = 'idle' | 'match' | 'miss';

export type RunStatus = 'play' | 'over';

export type PlaySnapshot = {
  bank: readonly string[];
  buffer: string;
  blocks: readonly Block[];
  wave: number;
  score: number;
  lastShot: string;
  letterLength: number;
  keystroke: Keystroke;
  aim: number;
  status: RunStatus;
  bankHp: number;
  bankMaxHp: number;
};

const MAX_BLOCKS = 4;
const BANK_HP = 10;
export const FUSE_SECONDS = 2.5;

export type ApproachStep = {
  snapshot: PlaySnapshot;
  breaches: readonly Breach[];
};

export function blockCount(level: number): number {
  return Math.min(MAX_BLOCKS, 1 + Math.floor((Math.max(1, level) - 1) / 2));
}

function leadHp(level: number): number {
  return 4 + (Math.max(1, level) - 1) * 2;
}

export function blocksForLevel(level: number): Block[] {
  const count = blockCount(level);
  const crossingSeconds = Math.max(16, 28 - (level - 1) * 0.7);
  const speed = 1 / crossingSeconds;
  const lead = leadHp(level);
  const blocks: Block[] = [];
  for (let index = 0; index < count; index += 1) {
    const minor = index > 0;
    const maxHp = minor ? Math.max(2, Math.round(lead * 0.45)) : lead;
    blocks.push({
      id: level * 10 + index,
      hp: maxHp,
      maxHp,
      speed,
      progress: -index * 0.14,
      lane: index,
      columns: count,
      fuse: 0,
    });
  }
  return blocks;
}

export function createSnapshot(seed: number, wave = 1, score = 0): PlaySnapshot {
  return {
    bank: pickWordBank(DICTIONARY, mixSeed(seed, MIN_WORD_LENGTH), BANK_SIZE, MIN_WORD_LENGTH),
    buffer: '',
    blocks: blocksForLevel(wave),
    wave,
    score,
    lastShot: '',
    letterLength: MIN_WORD_LENGTH,
    keystroke: 'idle',
    aim: 0,
    status: 'play',
    bankHp: BANK_HP,
    bankMaxHp: BANK_HP,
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
  if (snapshot.status === 'over' || !snapshot.bank.includes(word)) return snapshot;
  const bank = snapshot.bank.filter((entry) => entry !== word);
  const hit = damageAimed(snapshot, word.length, word, seed);
  return {
    ...hit,
    bank: hit.wave === snapshot.wave ? (bank.length > 0 ? bank : refillBank({ ...snapshot, score: hit.score }, seed)) : hit.bank,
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

export function typeLetter(snapshot: PlaySnapshot, letter: string, _seed: number): PlaySnapshot {
  if (snapshot.status === 'over' || !/^[a-z]$/.test(letter)) return snapshot;
  const buffer = snapshot.buffer + letter;
  const canContinue = snapshot.bank.some((word) => word.startsWith(buffer));
  if (!canContinue) return { ...snapshot, keystroke: 'miss' };

  return { ...snapshot, buffer, keystroke: 'match' };
}

export function submitWord(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.status === 'over') return snapshot;
  if (!snapshot.bank.includes(snapshot.buffer)) {
    if (!snapshot.buffer) return snapshot;
    return { ...snapshot, keystroke: 'miss' };
  }
  return fireWord(snapshot, snapshot.buffer, seed);
}

export function sendWord(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  if (snapshot.status === 'over' || !snapshot.bank.includes(word)) return snapshot;
  const bank = snapshot.bank.filter((entry) => entry !== word);
  return {
    ...snapshot,
    bank: bank.length > 0 ? bank : refillBank(snapshot, seed),
    buffer: '',
    keystroke: 'idle',
  };
}

function damageAimed(snapshot: PlaySnapshot, damage: number, lastShot: string, seed: number): PlaySnapshot {
  if (snapshot.status === 'over' || damage <= 0 || snapshot.blocks.length === 0) return snapshot;
  const index = Math.min(Math.max(0, snapshot.aim), snapshot.blocks.length - 1);
  const target = snapshot.blocks[index];
  if (!target) return snapshot;
  const score = snapshot.score + damage;
  if (target.hp > damage) {
    const blocks = snapshot.blocks.map((block, blockIndex) =>
      blockIndex === index ? { ...block, hp: block.hp - damage } : block
    );
    return { ...snapshot, blocks, score, lastShot };
  }
  const blocks = snapshot.blocks.filter((_, blockIndex) => blockIndex !== index);
  if (blocks.length === 0) {
    const wave = snapshot.wave + 1;
    return {
      bank: pickWordBank(DICTIONARY, mixSeed(seed, wave), BANK_SIZE, snapshot.letterLength),
      buffer: '',
      blocks: blocksForLevel(wave),
      wave,
      score,
      lastShot,
      letterLength: snapshot.letterLength,
      keystroke: 'idle',
      aim: 0,
      status: 'play',
      bankHp: snapshot.bankHp,
      bankMaxHp: snapshot.bankMaxHp,
    };
  }
  return {
    ...snapshot,
    blocks,
    score,
    lastShot,
    aim: Math.min(index, blocks.length - 1),
  };
}

export function pendingBankDamage(snapshot: PlaySnapshot): number {
  return snapshot.blocks.reduce((total, block) => {
    if (block.fuse <= 0) return total;
    return total + Math.max(1, block.hp);
  }, 0);
}

export function approach(snapshot: PlaySnapshot, dt: number): ApproachStep {
  if (snapshot.status === 'over' || dt <= 0) return { snapshot, breaches: [] };
  const breaches: Breach[] = [];
  const blocks: Block[] = [];
  for (const block of snapshot.blocks) {
    if (block.fuse > 0) {
      const fuse = block.fuse - dt;
      if (fuse <= 0) {
        breaches.push({ id: block.id, lane: block.lane, columns: block.columns });
        continue;
      }
      blocks.push({ ...block, progress: 1, fuse });
      continue;
    }
    const progress = block.progress + block.speed * dt;
    if (progress < 1) {
      blocks.push({ ...block, progress });
      continue;
    }
    const overrun = block.speed > 0 ? (progress - 1) / block.speed : 0;
    const fuse = FUSE_SECONDS - overrun;
    if (fuse <= 0) {
      breaches.push({ id: block.id, lane: block.lane, columns: block.columns });
      continue;
    }
    blocks.push({ ...block, progress: 1, fuse });
  }
  if (breaches.length === 0) return { snapshot: { ...snapshot, blocks }, breaches };
  const damage = breaches.reduce((total, breach) => {
    const block = snapshot.blocks.find((entry) => entry.id === breach.id);
    return total + Math.max(1, block?.hp ?? 1);
  }, 0);
  const bankHp = Math.max(0, snapshot.bankHp - damage);
  const status = bankHp === 0 ? 'over' : snapshot.status;
  const nextBlocks = blocks.length === 0 && status === 'play' ? blocksForLevel(snapshot.wave) : blocks;
  const aimed = snapshot.blocks[snapshot.aim];
  const aim = Math.max(0, nextBlocks.findIndex((block) => block.id === aimed?.id));
  return {
    snapshot: {
      ...snapshot,
      blocks: nextBlocks,
      bankHp,
      aim,
      status,
    },
    breaches,
  };
}

export function cycleAim(snapshot: PlaySnapshot): PlaySnapshot {
  if (snapshot.status === 'over' || snapshot.blocks.length < 2) return snapshot;
  return { ...snapshot, aim: (snapshot.aim + 1) % snapshot.blocks.length };
}

export function landShot(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  return damageAimed(snapshot, word.length, word, seed);
}

export function landLetter(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  return damageAimed(snapshot, 1, snapshot.lastShot, seed);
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
  cycleAim: () => void;
  advance: (dt: number) => ApproachStep;
  restart: () => void;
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
    cycleAim() {
      publish(cycleAim(snapshot));
    },
    advance(dt) {
      const step = approach(snapshot, dt);
      const next = step.snapshot;
      const changed =
        next.status !== snapshot.status ||
        next.bankHp !== snapshot.bankHp ||
        next.blocks.length !== snapshot.blocks.length ||
        next.aim !== snapshot.aim;
      if (changed) publish(next);
      else snapshot = next;
      return step;
    },
    restart() {
      publish(createSnapshot(seed));
    },
    changeLength(direction) {
      publish(changeLetterLength(snapshot, direction, seed));
    },
    setLength(length) {
      publish(setLetterLength(snapshot, length, seed));
    },
  };
}
