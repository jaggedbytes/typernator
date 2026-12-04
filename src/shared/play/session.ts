import { DICTIONARY } from '../words/dictionary';
import {
  BANK_SIZE,
  LETTER_LENGTHS,
  MIN_WORD_LENGTH,
  mixSeed,
  pickWordBank,
  randomSeed,
} from '../words/pick-bank';
import { wordPoints } from '../words/rarity';

export type Volley = {
  letters: number;
  points: number;
};

export type Block = {
  id: number;
  hp: number;
  maxHp: number;
  speed: number;
  progress: number;
  lane: number;
  columns: number;
  fuse: number;
  hold: number;
  inbound: number;
  volleys: readonly Volley[];
  scored: number;
  doomed: boolean;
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
export const HIT_HOLD_SECONDS = 0.4;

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
  const first = count <= 1 ? 0 : level % count;
  for (let index = 0; index < count; index += 1) {
    const minor = index > 0;
    const maxHp = minor ? Math.max(2, Math.round(lead * 0.45)) : lead;
    const order = (index - first + count) % count;
    blocks.push({
      id: level * 10 + index,
      hp: maxHp,
      maxHp,
      speed,
      progress: -order * 0.14,
      lane: index,
      columns: count,
      fuse: 0,
      hold: 0,
      inbound: 0,
      volleys: [],
      scored: 0,
      doomed: false,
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
  if (livingIndex(snapshot) < 0) return snapshot;
  const cleared: PlaySnapshot = {
    ...snapshot,
    bank: bank.length > 0 ? bank : refillBank(snapshot, seed),
    buffer: '',
    keystroke: 'idle',
  };
  return reserveVolley(cleared, word);
}

function livingIndex(snapshot: PlaySnapshot): number {
  const aimed = snapshot.blocks[snapshot.aim];
  if (aimed && !aimed.doomed) return Math.min(Math.max(0, snapshot.aim), snapshot.blocks.length - 1);
  return snapshot.blocks.findIndex((block) => !block.doomed);
}

function reserveVolley(snapshot: PlaySnapshot, word: string): PlaySnapshot {
  const letters = word.length;
  if (letters <= 0 || snapshot.blocks.length === 0) return snapshot;
  const index = livingIndex(snapshot);
  const target = snapshot.blocks[index];
  if (!target || target.doomed) return snapshot;
  const inbound = target.inbound + letters;
  const doomed = inbound >= target.hp;
  const volleys = [...target.volleys, { letters, points: wordPoints(word) }];
  const blocks = snapshot.blocks.map((block, blockIndex) =>
    blockIndex === index ? { ...block, inbound, volleys, doomed, fuse: doomed ? 0 : block.fuse } : block
  );
  const reserved = { ...snapshot, blocks, aim: index };
  if (!doomed) return reserved;
  return retarget(reserved);
}

function retarget(snapshot: PlaySnapshot): PlaySnapshot {
  const doomedIndex = snapshot.blocks.findIndex((block) => block.doomed);
  let aim = doomedIndex < 0 ? snapshot.aim : doomedIndex;
  for (let step = 0; step < snapshot.blocks.length; step += 1) {
    aim = (aim + 1) % snapshot.blocks.length;
    if (!snapshot.blocks[aim]?.doomed) return { ...snapshot, aim };
  }
  return snapshot;
}

function spendVolley(
  volleys: readonly Volley[],
  hits: number,
  connect: boolean
): { volleys: Volley[]; gained: number } {
  let left = hits;
  let gained = 0;
  const next: Volley[] = [];
  for (const volley of volleys) {
    if (left <= 0) {
      next.push(volley);
      continue;
    }
    const used = Math.min(left, volley.letters);
    left -= used;
    const pay = connect && volley.points > 0;
    if (pay) gained += volley.points;
    const letters = volley.letters - used;
    if (letters > 0) next.push({ letters, points: pay ? 0 : volley.points });
  }
  return { volleys: next, gained };
}

function damageBlock(
  snapshot: PlaySnapshot,
  index: number,
  damage: number,
  lastShot: string,
  seed: number,
  word?: string
): PlaySnapshot {
  if (snapshot.status === 'over' || damage <= 0 || snapshot.blocks.length === 0) return snapshot;
  const target = snapshot.blocks[index];
  if (!target) return snapshot;
  if (target.hp <= 0) return arrive(snapshot, index, lastShot, seed);
  const spent =
    target.volleys.length > 0
      ? spendVolley(target.volleys, damage, true)
      : { volleys: target.volleys, gained: word ? wordPoints(word) : 0 };
  const inbound = Math.max(0, target.inbound - damage);
  const hp = target.hp - damage;
  const score = snapshot.score + spent.gained;
  if (hp > 0 || inbound > 0) {
    const blocks = snapshot.blocks.map((block, blockIndex) =>
      blockIndex === index
        ? {
            ...block,
            hp: Math.max(0, hp),
            inbound,
            volleys: spent.volleys,
            scored: block.scored + spent.gained,
            doomed: block.doomed || hp <= 0,
            hold: HIT_HOLD_SECONDS,
          }
        : block
    );
    return { ...snapshot, blocks, score, lastShot };
  }
  return removeBlock(snapshot, index, score, lastShot, seed);
}

function arrive(snapshot: PlaySnapshot, index: number, lastShot: string, seed: number): PlaySnapshot {
  const target = snapshot.blocks[index];
  if (!target || target.inbound <= 0) return snapshot;
  const inbound = target.inbound - 1;
  const spent = spendVolley(target.volleys, 1, false);
  if (inbound > 0) {
    const blocks = snapshot.blocks.map((block, blockIndex) =>
      blockIndex === index ? { ...block, inbound, volleys: spent.volleys, hold: HIT_HOLD_SECONDS } : block
    );
    return { ...snapshot, blocks, lastShot };
  }
  return removeBlock(snapshot, index, snapshot.score, lastShot, seed);
}

function removeBlock(snapshot: PlaySnapshot, index: number, score: number, lastShot: string, seed: number): PlaySnapshot {
  const aimedId = snapshot.blocks[snapshot.aim]?.id;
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
  const kept = blocks.findIndex((block) => block.id === aimedId && !block.doomed);
  const living = blocks.findIndex((block) => !block.doomed);
  return {
    ...snapshot,
    blocks,
    score,
    lastShot,
    aim: kept >= 0 ? kept : Math.max(0, living),
  };
}

function damageAimed(snapshot: PlaySnapshot, damage: number, lastShot: string, seed: number): PlaySnapshot {
  if (snapshot.blocks.length === 0) return snapshot;
  const index = Math.min(Math.max(0, snapshot.aim), snapshot.blocks.length - 1);
  return damageBlock(snapshot, index, damage, lastShot, seed, lastShot);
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
    if (block.doomed) {
      const held = Math.min(Math.max(0, block.hold), dt);
      const hold = block.hold - held;
      const progress = Math.min(1, block.progress + block.speed * (dt - held));
      blocks.push({ ...block, progress, hold, fuse: 0 });
      continue;
    }
    if (block.fuse > 0) {
      const held = Math.min(Math.max(0, block.hold), dt);
      const hold = block.hold - held;
      const fuse = block.fuse - (dt - held);
      if (fuse <= 0) {
        breaches.push({ id: block.id, lane: block.lane, columns: block.columns });
        continue;
      }
      blocks.push({ ...block, progress: 1, fuse, hold });
      continue;
    }
    const held = Math.min(Math.max(0, block.hold), dt);
    const hold = block.hold - held;
    const progress = block.progress + block.speed * (dt - held);
    if (progress < 1) {
      blocks.push({ ...block, progress, hold });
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

export function cycleAim(snapshot: PlaySnapshot, direction: -1 | 1 = 1): PlaySnapshot {
  if (snapshot.status === 'over' || snapshot.blocks.length < 2) return snapshot;
  let aim = snapshot.aim;
  for (let step = 0; step < snapshot.blocks.length; step += 1) {
    aim = (aim + direction + snapshot.blocks.length) % snapshot.blocks.length;
    if (!snapshot.blocks[aim]?.doomed) return { ...snapshot, aim };
  }
  return snapshot;
}

export function landShot(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  return damageAimed(snapshot, word.length, word, seed);
}

export function landLetter(snapshot: PlaySnapshot, seed: number, blockId?: number): PlaySnapshot {
  const id = blockId ?? snapshot.blocks[snapshot.aim]?.id;
  if (id === undefined) return snapshot;
  const index = snapshot.blocks.findIndex((block) => block.id === id);
  if (index < 0) return snapshot;
  return damageBlock(snapshot, index, 1, snapshot.lastShot, seed);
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
  landLetter: (blockId?: number) => void;
  cycleAim: (direction?: -1 | 1) => void;
  advance: (dt: number) => ApproachStep;
  restart: () => void;
  changeLength: (direction: -1 | 1) => void;
  setLength: (length: number) => void;
};

export function createPlayStore(seed: number, nextSeed: () => number = randomSeed): PlayStore {
  let currentSeed = seed;
  let snapshot = createSnapshot(currentSeed);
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
      publish(typeLetter(snapshot, letter, currentSeed));
    },
    backspace() {
      publish(backspace(snapshot));
    },
    fire(word) {
      publish(fireWord(snapshot, word, currentSeed));
    },
    submit() {
      publish(submitWord(snapshot, currentSeed));
    },
    send(word) {
      publish(sendWord(snapshot, word, currentSeed));
    },
    land(word) {
      publish(landShot(snapshot, word, currentSeed));
    },
    landLetter(blockId) {
      publish(landLetter(snapshot, currentSeed, blockId));
    },
    cycleAim(direction = 1) {
      publish(cycleAim(snapshot, direction));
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
      currentSeed = nextSeed();
      publish(createSnapshot(currentSeed));
    },
    changeLength(direction) {
      publish(changeLetterLength(snapshot, direction, currentSeed));
    },
    setLength(length) {
      publish(setLetterLength(snapshot, length, currentSeed));
    },
  };
}
