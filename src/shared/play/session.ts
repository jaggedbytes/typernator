import { DICTIONARY } from '../words/dictionary';
import {
  MIXED_LENGTH,
  mixSeed,
  pickMixedBank,
  pickShuffleBank,
  randomSeed,
  SHUFFLE_LENGTH,
  SUPER_LENGTH,
} from '../words/pick-bank';
import { wordDamage, wordPoints } from '../words/rarity';

export type Volley = {
  letters: number;
  points: number;
  damage: number;
  word: string;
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
  /** Seconds left before a resurfaced block may fall. It stays at the top and draws as a dot until this reaches zero. */
  forming: number;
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

export type RunStatus = 'play' | 'bonus' | 'over';

export type PlaySnapshot = {
  bank: readonly string[];
  buffer: string;
  blocks: readonly Block[];
  wave: number;
  score: number;
  lastShot: string;
  letterLength: number;
  keystroke: Keystroke;
  /** The one rejected letter shown after the cursor. Empty when the buffer still matches. */
  missed: string;
  aim: number;
  status: RunStatus;
  bankHp: number;
  bankMaxHp: number;
  /** Seconds left before the next level. */
  bonus: number;
  /** Full length of this ready pause. A 3-letter word is 5 seconds. */
  bonusMax: number;
  /** True until the cleared word bank has finished sweeping away. */
  bonusHeld: boolean;
  /** Words already shown in this play. A word is dealt once. */
  seen: readonly string[];
  /** Shuffle lists earned by finishing a 3–5 letter list and not yet used. */
  shuffles: number;
  /** Unused Super shuffles earned from shuffle lists or destroying the last block of every fifth level. */
  superShuffles: number;
  /** Set after the current Surge mode first spends a shuffle charge. */
  shuffleChargeSpent?: boolean;
  /** Set after the current Super mode first spends a Super charge. */
  superShuffleChargeSpent?: boolean;
};

const MAX_BLOCKS = 4;
const BANK_HP_START = 10;
const BANK_HP_MAX = 100;

/** Level 1 has 10. Each level adds 10, and the bank never goes past 100. */
export function bankHealthForLevel(level: number): number {
  return Math.min(BANK_HP_MAX, BANK_HP_START * Math.max(1, level));
}

/** Figures to show for a clear that has not landed yet. A heal at 100 does not raise the maximum. */
export function previewedBankHealth(
  bankHp: number,
  bankMaxHp: number,
  nextMaxHp: number,
  pending: number
): { hp: number; max: number } {
  const gain = Math.max(0, pending);
  const ceiling = Math.max(bankMaxHp, nextMaxHp);
  const max = Math.min(ceiling, bankMaxHp + gain);
  return { hp: Math.min(max, Math.max(0, bankHp + gain)), max };
}

/** Health regained when the round ends. After the bank reaches 100, each clear restores 10. */
export function bankRestoreForClear(snapshot: PlaySnapshot): number {
  const raised = bankHealthForLevel(snapshot.wave + 1) - snapshot.bankMaxHp;
  if (raised > 0) return raised;
  if (snapshot.bankMaxHp < BANK_HP_MAX) return 0;
  return Math.min(BANK_HP_START, Math.max(0, snapshot.bankMaxHp - snapshot.bankHp));
}

/** Keep damage already taken, then raise the bank to this level's health. */
function withLevelBank(snapshot: PlaySnapshot, level: number): Pick<PlaySnapshot, 'bankHp' | 'bankMaxHp'> {
  const bankMaxHp = bankHealthForLevel(level);
  if (snapshot.bankMaxHp >= BANK_HP_MAX) {
    return { bankMaxHp, bankHp: Math.min(bankMaxHp, snapshot.bankHp + bankRestoreForClear(snapshot)) };
  }
  const missing = Math.max(0, snapshot.bankMaxHp - snapshot.bankHp);
  return { bankMaxHp, bankHp: Math.max(0, bankMaxHp - missing) };
}

/** A block that reaches the word bank costs its remaining hp. */
function bankDamage(hp: number | undefined): number {
  return Math.max(0, hp ?? 0);
}

export const FUSE_SECONDS = 2.5;
export const HIT_HOLD_SECONDS = 0.4;
export const BONUS_SECONDS = 5;
/** How long a resurfaced block grows from a dot into a block before it may fall. */
export const FORM_SECONDS = 0.48;
export const FORM_SETTLE_SECONDS = 0.12;
const SHORTEST_WORD = 3;

/** How long the ready pause lasts so every word crosses at a 3-letter word's speed. */
export function readySeconds(screenWidth: number, wordWidth: number, letters: number): number {
  if (screenWidth <= 0 || wordWidth <= 0 || letters < SHORTEST_WORD) return BONUS_SECONDS;
  const shortest = (wordWidth / letters) * SHORTEST_WORD;
  return (BONUS_SECONDS * (screenWidth + wordWidth)) / (screenWidth + shortest);
}

export function tuneBonusDuration(snapshot: PlaySnapshot, seconds: number): PlaySnapshot {
  if (snapshot.status !== 'bonus' || seconds <= 0) return snapshot;
  if (Math.abs(snapshot.bonusMax - seconds) < 0.05) return snapshot;
  const spent = Math.max(0, snapshot.bonusMax - snapshot.bonus);
  return { ...snapshot, bonusMax: seconds, bonus: Math.max(0, seconds - spent) };
}

export type ApproachStep = {
  snapshot: PlaySnapshot;
  breaches: readonly Breach[];
};

export function blockCount(level: number): number {
  return Math.min(MAX_BLOCKS, 1 + Math.floor((Math.max(1, level) - 1) / 2));
}

function leadHp(level: number): number {
  // Two more common 3-letter words per level. Level 1 takes 2, level 2 takes 4.
  return 6 * Math.max(1, level) - 2;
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
      forming: 0,
      inbound: 0,
      volleys: [],
      scored: 0,
      doomed: false,
    });
  }
  return blocks;
}

export function createSnapshot(seed: number, wave = 1, score = 0): PlaySnapshot {
  const bank = pickMixedBank(DICTIONARY, mixSeed(seed, MIXED_LENGTH));
  const health = bankHealthForLevel(wave);
  return {
    bank,
    buffer: '',
    blocks: blocksForLevel(wave),
    wave,
    score,
    lastShot: '',
    letterLength: MIXED_LENGTH,
    keystroke: 'idle',
    missed: '',
    aim: 0,
    status: 'play',
    bankHp: health,
    bankMaxHp: health,
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    seen: bank,
    shuffles: 0,
    superShuffles: 0,
    shuffleChargeSpent: false,
    superShuffleChargeSpent: false,
  };
}

function remember(seen: readonly string[], bank: readonly string[]): string[] {
  const known = new Set(seen);
  const next = [...seen];
  for (const word of bank) {
    if (!known.has(word)) next.push(word);
  }
  return next;
}

function freshBank(
  snapshot: PlaySnapshot,
  salt: number,
  length = snapshot.letterLength
): { bank: string[]; seen: string[] } {
  const skip = new Set(snapshot.seen);
  for (const word of snapshot.bank) skip.add(word);
  const bank =
    length === SHUFFLE_LENGTH || length === SUPER_LENGTH
      ? pickShuffleBank(DICTIONARY, salt, skip)
      : pickMixedBank(DICTIONARY, salt, skip);
  return { bank, seen: remember(snapshot.seen, [...snapshot.bank, ...bank]) };
}

function roundWon(snapshot: PlaySnapshot): boolean {
  return snapshot.blocks.every((block) => block.doomed);
}

/** Clearing the level is its own shuffle, separate from finishing a 3–5 list. */
function withLevelShuffle(before: PlaySnapshot, after: PlaySnapshot): PlaySnapshot {
  if (before.status !== 'play' || after.bankHp <= 0 || roundWon(before) || !roundWon(after)) return after;
  return { ...after, shuffles: after.shuffles + 1 };
}

function afterBankUse(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.bank.length > 0) return snapshot;
  const shuffles = snapshot.shuffles + (snapshot.letterLength === MIXED_LENGTH ? 1 : 0);
  const superShuffles = snapshot.superShuffles + (snapshot.letterLength === SHUFFLE_LENGTH ? 1 : 0);
  const earned = { ...snapshot, shuffles, superShuffles };
  const ended = snapshot.status !== 'play' || roundWon(snapshot) || snapshot.blocks.length === 0;
  if (ended) {
    return {
      ...earned,
      letterLength: MIXED_LENGTH,
      shuffleChargeSpent: false,
      superShuffleChargeSpent: false,
    };
  }
  const dealt = freshBank(
    earned,
    mixSeed(seed, snapshot.wave * 1000 + snapshot.score + snapshot.seen.length),
    MIXED_LENGTH
  );
  return {
    ...earned,
    letterLength: MIXED_LENGTH,
    bank: dealt.bank,
    seen: dealt.seen,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    shuffleChargeSpent: false,
    superShuffleChargeSpent: false,
  };
}

export function useShuffle(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot)) return snapshot;
  if (snapshot.shuffles <= 0 || snapshot.letterLength !== MIXED_LENGTH) return snapshot;
  const dealt = freshBank(snapshot, mixSeed(seed, snapshot.shuffles + snapshot.seen.length), SHUFFLE_LENGTH);
  return {
    ...snapshot,
    letterLength: SHUFFLE_LENGTH,
    shuffleChargeSpent: false,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    bank: dealt.bank,
    seen: dealt.seen,
  };
}

export function useSuperShuffle(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot)) return snapshot;
  if (snapshot.superShuffles <= 0 || snapshot.letterLength === SUPER_LENGTH) return snapshot;
  const dealt = freshBank(snapshot, mixSeed(seed, snapshot.superShuffles + snapshot.seen.length + 3), SUPER_LENGTH);
  return {
    ...snapshot,
    letterLength: SUPER_LENGTH,
    superShuffleChargeSpent: false,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    bank: dealt.bank,
    seen: dealt.seen,
  };
}

export function returnToSurge(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot) || snapshot.letterLength !== SUPER_LENGTH) return snapshot;
  const dealt = freshBank(snapshot, mixSeed(seed, snapshot.seen.length + snapshot.score + 29), SHUFFLE_LENGTH);
  return {
    ...snapshot,
    letterLength: SHUFFLE_LENGTH,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    bank: dealt.bank,
    seen: dealt.seen,
  };
}

export function leaveShuffle(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  const open = snapshot.letterLength === SHUFFLE_LENGTH || snapshot.letterLength === SUPER_LENGTH;
  if (snapshot.status !== 'play' || roundWon(snapshot) || !open) return snapshot;
  const dealt = freshBank(snapshot, mixSeed(seed, snapshot.seen.length + snapshot.score + 17), MIXED_LENGTH);
  return {
    ...snapshot,
    letterLength: MIXED_LENGTH,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    bank: dealt.bank,
    seen: dealt.seen,
    shuffleChargeSpent: false,
    superShuffleChargeSpent: false,
  };
}

function spendModeCharge(snapshot: PlaySnapshot): PlaySnapshot {
  if (snapshot.letterLength === SHUFFLE_LENGTH && !snapshot.shuffleChargeSpent) {
    return {
      ...snapshot,
      shuffles: Math.max(0, snapshot.shuffles - 1),
      shuffleChargeSpent: true,
    };
  }
  if (snapshot.letterLength === SUPER_LENGTH && !snapshot.superShuffleChargeSpent) {
    return {
      ...snapshot,
      superShuffles: Math.max(0, snapshot.superShuffles - 1),
      superShuffleChargeSpent: true,
    };
  }
  return snapshot;
}

export function fireWord(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot) || !snapshot.bank.includes(word)) return snapshot;
  const charged = spendModeCharge(snapshot);
  const bank = charged.bank.filter((entry) => entry !== word);
  const hit = charged.letterLength === SUPER_LENGTH
    ? damageEveryBlock(charged, word)
    : damageAimed(charged, word.length, word);
  if (hit.status === 'bonus' || hit.wave !== snapshot.wave) return withLevelShuffle(snapshot, { ...hit, bank });
  return withLevelShuffle(snapshot, afterBankUse({ ...hit, bank }, seed));
}

export function typeLetter(snapshot: PlaySnapshot, letter: string, _seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot) || !/^[a-z]$/.test(letter)) return snapshot;
  const buffer = snapshot.buffer + letter;
  const canContinue = snapshot.bank.some((word) => word.startsWith(buffer));
  if (!canContinue) return { ...snapshot, keystroke: 'miss', missed: letter };

  return { ...snapshot, buffer, keystroke: 'match', missed: '' };
}

export function submitWord(snapshot: PlaySnapshot, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot)) return snapshot;
  if (!snapshot.bank.includes(snapshot.buffer)) {
    if (!snapshot.buffer) return snapshot;
    return { ...snapshot, keystroke: 'miss', missed: '' };
  }
  return fireWord(snapshot, snapshot.buffer, seed);
}

export function sendWord(snapshot: PlaySnapshot, word: string, seed: number): PlaySnapshot {
  if (snapshot.status !== 'play' || roundWon(snapshot) || !snapshot.bank.includes(word)) return snapshot;
  if (livingIndex(snapshot) < 0) return snapshot;
  const charged = spendModeCharge(snapshot);
  const bank = charged.bank.filter((entry) => entry !== word);
  const reserved = reserveVolley({ ...charged, bank, buffer: '', keystroke: 'idle', missed: '' }, word);
  return withLevelShuffle(snapshot, afterBankUse(reserved, seed));
}

export function startReadyRound(snapshot: PlaySnapshot): PlaySnapshot {
  if (snapshot.status !== 'play' || snapshot.blocks.length > 0 || snapshot.bankHp <= 0) return snapshot;
  return beginBonus(snapshot);
}

export function releaseBonus(snapshot: PlaySnapshot): PlaySnapshot {
  if (snapshot.status !== 'bonus' || !snapshot.bonusHeld) return snapshot;
  return { ...snapshot, bonusHeld: false };
}

function beginBonus(snapshot: PlaySnapshot): PlaySnapshot {
  return {
    ...snapshot,
    status: 'bonus',
    bonus: BONUS_SECONDS,
    bonusMax: BONUS_SECONDS,
    bonusHeld: true,
    seen: remember(snapshot.seen, snapshot.bank),
    bank: [],
    buffer: '',
    keystroke: 'idle',
    missed: '',
  };
}

function queuedPoints(queue: readonly Volley[]): number {
  return queue.reduce((sum, volley) => sum + volley.points, 0);
}

function unpaidPoints(blocks: readonly Block[]): number {
  return blocks.reduce((sum, block) => sum + queuedPoints(block.volleys), 0);
}

function startNextLevel(snapshot: PlaySnapshot): PlaySnapshot {
  const wave = snapshot.wave + 1;
  const dealt = freshBank(
    snapshot,
    mixSeed(snapshot.seen.length + snapshot.score + snapshot.wave, MIXED_LENGTH),
    MIXED_LENGTH
  );
  return {
    ...snapshot,
    ...withLevelBank(snapshot, wave),
    status: 'play',
    bonus: 0,
    bonusMax: 0,
    bonusHeld: false,
    letterLength: MIXED_LENGTH,
    bank: dealt.bank,
    seen: dealt.seen,
    buffer: '',
    keystroke: 'idle',
    missed: '',
    shuffleChargeSpent: false,
    superShuffleChargeSpent: false,
    blocks: blocksForLevel(wave),
    wave,
    score: snapshot.score + unpaidPoints(snapshot.blocks),
    aim: 0,
  };
}

function livingIndex(snapshot: PlaySnapshot): number {
  const aimed = snapshot.blocks[snapshot.aim];
  if (aimed && !aimed.doomed) return Math.min(Math.max(0, snapshot.aim), snapshot.blocks.length - 1);
  return snapshot.blocks.findIndex((block) => !block.doomed);
}

function reserveVolley(snapshot: PlaySnapshot, word: string): PlaySnapshot {
  const letters = word.length;
  if (letters <= 0 || snapshot.blocks.length === 0) return snapshot;
  if (snapshot.letterLength === SUPER_LENGTH) return reserveEveryBlock(snapshot, word);
  const index = livingIndex(snapshot);
  const target = snapshot.blocks[index];
  if (!target || target.doomed) return snapshot;
  const damage = wordDamage(word);
  const inbound = target.inbound + letters;
  const queued = target.volleys.reduce((sum, volley) => sum + volley.damage, 0) + damage;
  const doomed = queued >= target.hp;
  const volleys = [...target.volleys, { letters, points: wordPoints(word), damage, word }];
  const blocks = snapshot.blocks.map((block, blockIndex) =>
    blockIndex === index ? { ...block, inbound, volleys, doomed, fuse: doomed ? 0 : block.fuse } : block
  );
  const reserved = { ...snapshot, blocks, aim: index };
  if (!doomed) return reserved;
  return retarget(reserved);
}

function reserveEveryBlock(snapshot: PlaySnapshot, word: string): PlaySnapshot {
  const letters = word.length;
  const damage = wordDamage(word);
  const points = wordPoints(word);
  let armed = false;
  const blocks = snapshot.blocks.map((block) => {
    if (block.doomed || block.hp <= 0) return block;
    armed = true;
    const queued = block.volleys.reduce((sum, volley) => sum + volley.damage, 0) + damage;
    const doomed = queued >= block.hp;
    return {
      ...block,
      inbound: block.inbound + letters,
      volleys: [...block.volleys, { letters, points, damage, word }],
      doomed,
      fuse: doomed ? 0 : block.fuse,
    };
  });
  if (!armed) return snapshot;
  return retarget({ ...snapshot, blocks });
}

function damageEveryBlock(snapshot: PlaySnapshot, word: string): PlaySnapshot {
  const ids = snapshot.blocks.filter((block) => !block.doomed && block.hp > 0).map((block) => block.id);
  let next = snapshot;
  for (const id of ids) {
    const index = next.blocks.findIndex((block) => block.id === id);
    if (index < 0) continue;
    next = damageBlock(next, index, word.length, word, word);
  }
  return next;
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
): { volleys: Volley[]; gained: number; hurt: number; word: string } {
  let left = hits;
  let gained = 0;
  let hurt = 0;
  let word = '';
  const next: Volley[] = [];
  for (const volley of volleys) {
    if (left <= 0) {
      next.push(volley);
      continue;
    }
    const used = Math.min(left, volley.letters);
    left -= used;
    let points = volley.points;
    let letters = volley.letters;
    let damage = volley.damage;
    for (let hit = 0; hit < used; hit += 1) {
      const share = letters <= 1 ? points : Math.round(points / letters);
      const blow = letters <= 1 ? damage : Math.round(damage / letters);
      if (connect) gained += share;
      hurt += blow;
      points -= share;
      damage -= blow;
      letters -= 1;
      word = volley.word;
    }
    if (letters > 0) next.push({ letters, points, damage, word: volley.word });
  }
  return { volleys: next, gained, hurt, word };
}

function damageBlock(
  snapshot: PlaySnapshot,
  index: number,
  damage: number,
  lastShot: string,
  word?: string
): PlaySnapshot {
  if (snapshot.status === 'over' || damage <= 0 || snapshot.blocks.length === 0) return snapshot;
  const target = snapshot.blocks[index];
  if (!target) return snapshot;
  if (target.hp <= 0) return arrive(snapshot, index, lastShot);
  const spent =
    target.volleys.length > 0
      ? spendVolley(target.volleys, damage, true)
      : {
          volleys: target.volleys,
          gained: word ? wordPoints(word) : 0,
          hurt: word ? wordDamage(word) : damage,
          word: word ?? '',
        };
  const inbound = Math.max(0, target.inbound - damage);
  const hp = target.hp - spent.hurt;
  const scored = target.scored + spent.gained;
  const shot = spent.word || lastShot;
  if (hp > 0 || inbound > 0) {
    const blocks = snapshot.blocks.map((block, blockIndex) =>
      blockIndex === index
        ? {
            ...block,
            hp: Math.max(0, hp),
            inbound,
            volleys: spent.volleys,
            scored,
            doomed: block.doomed || hp <= 0,
            hold: HIT_HOLD_SECONDS,
          }
        : block
    );
    return { ...snapshot, blocks, lastShot: shot };
  }
  return removeBlock(snapshot, index, snapshot.score + scored, shot);
}

function arrive(snapshot: PlaySnapshot, index: number, lastShot: string): PlaySnapshot {
  const target = snapshot.blocks[index];
  if (!target || target.inbound <= 0) return snapshot;
  const inbound = target.inbound - 1;
  const spent = spendVolley(target.volleys, 1, true);
  const scored = target.scored + spent.gained;
  const shot = spent.word || lastShot;
  if (inbound > 0) {
    const blocks = snapshot.blocks.map((block, blockIndex) =>
      blockIndex === index
        ? { ...block, inbound, volleys: spent.volleys, scored, hold: HIT_HOLD_SECONDS }
        : block
    );
    return { ...snapshot, blocks, lastShot: shot };
  }
  return removeBlock(snapshot, index, snapshot.score + scored, shot);
}

function removeBlock(snapshot: PlaySnapshot, index: number, score: number, lastShot: string): PlaySnapshot {
  const aimedId = snapshot.blocks[snapshot.aim]?.id;
  const blocks = snapshot.blocks.filter((_, blockIndex) => blockIndex !== index);
  if (blocks.length === 0) {
    const superShuffles = snapshot.wave % 5 === 0 && snapshot.bankHp > 0
      ? snapshot.superShuffles + 1
      : snapshot.superShuffles;
    return { ...snapshot, blocks, score, lastShot, aim: 0, superShuffles };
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

function damageAimed(snapshot: PlaySnapshot, damage: number, lastShot: string): PlaySnapshot {
  if (snapshot.blocks.length === 0) return snapshot;
  const index = Math.min(Math.max(0, snapshot.aim), snapshot.blocks.length - 1);
  return damageBlock(snapshot, index, damage, lastShot, lastShot);
}

/** A block that bursts on the bank comes back from the top as a dot, keeping the health it had left. */
function resurface(block: Block): Block {
  return { ...block, progress: 0, fuse: 0, hold: 0, forming: FORM_SECONDS + FORM_SETTLE_SECONDS };
}

function spendForming(block: Block, dt: number): { block: Block; dt: number } {
  if (block.forming <= 0 || dt <= 0) return { block, dt };
  const spent = Math.min(block.forming, dt);
  return { block: { ...block, forming: block.forming - spent }, dt: dt - spent };
}

export function pendingBankDamage(snapshot: PlaySnapshot): number {
  return snapshot.blocks.reduce((total, block) => {
    if (block.fuse <= 0) return total;
    return total + bankDamage(block.hp);
  }, 0);
}

function approachBonus(snapshot: PlaySnapshot, dt: number): ApproachStep {
  const blocks: Block[] = [];
  for (const block of snapshot.blocks) {
    const held = Math.min(Math.max(0, block.hold), dt);
    const hold = block.hold - held;
    const progress = Math.min(1, block.progress + block.speed * (dt - held));
    blocks.push({ ...block, progress, hold, fuse: 0, doomed: true });
  }
  const moved = { ...snapshot, blocks };
  const bonus = snapshot.bonus - dt;
  if (bonus > 0) return { snapshot: { ...moved, bonus }, breaches: [] };
  return { snapshot: startNextLevel(moved), breaches: [] };
}

export function approach(snapshot: PlaySnapshot, dt: number): ApproachStep {
  if (snapshot.status === 'over' || dt <= 0) return { snapshot, breaches: [] };
  if (snapshot.status === 'bonus') return approachBonus(snapshot, dt);
  const breaches: Breach[] = [];
  const blocks: Block[] = [];
  for (const original of snapshot.blocks) {
    const shaped = spendForming(original, dt);
    const block = shaped.block;
    const step = shaped.dt;
    if (step <= 0) {
      blocks.push(block);
      continue;
    }
    if (block.doomed) {
      const held = Math.min(Math.max(0, block.hold), step);
      const hold = block.hold - held;
      const progress = Math.min(1, block.progress + block.speed * (step - held));
      blocks.push({ ...block, progress, hold, fuse: 0 });
      continue;
    }
    if (block.fuse > 0) {
      const held = Math.min(Math.max(0, block.hold), step);
      const hold = block.hold - held;
      const fuse = block.fuse - (step - held);
      if (fuse <= 0) {
        breaches.push({ id: block.id, lane: block.lane, columns: block.columns });
        blocks.push(resurface(block));
        continue;
      }
      blocks.push({ ...block, progress: 1, fuse, hold });
      continue;
    }
    const held = Math.min(Math.max(0, block.hold), step);
    const hold = block.hold - held;
    const progress = block.progress + block.speed * (step - held);
    if (progress < 1) {
      blocks.push({ ...block, progress, hold });
      continue;
    }
    const overrun = block.speed > 0 ? (progress - 1) / block.speed : 0;
    const fuse = FUSE_SECONDS - overrun;
    if (fuse <= 0) {
      breaches.push({ id: block.id, lane: block.lane, columns: block.columns });
      blocks.push(resurface(block));
      continue;
    }
    blocks.push({ ...block, progress: 1, fuse });
  }
  if (breaches.length === 0) return { snapshot: { ...snapshot, blocks }, breaches };
  const damage = breaches.reduce((total, breach) => {
    const block = snapshot.blocks.find((entry) => entry.id === breach.id);
    return total + bankDamage(block?.hp);
  }, 0);
  const bankHp = Math.max(0, snapshot.bankHp - damage);
  const status = bankHp === 0 ? 'over' : snapshot.status;
  const leaked = new Set(breaches.map((breach) => breach.id));
  const nextBlocks = status === 'play' ? blocks : blocks.filter((block) => !leaked.has(block.id));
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
  if (snapshot.status !== 'play' || snapshot.blocks.length < 2) return snapshot;
  let aim = snapshot.aim;
  for (let step = 0; step < snapshot.blocks.length; step += 1) {
    aim = (aim + direction + snapshot.blocks.length) % snapshot.blocks.length;
    if (!snapshot.blocks[aim]?.doomed) return { ...snapshot, aim };
  }
  return snapshot;
}

export function aimAtBlock(snapshot: PlaySnapshot, index: number): PlaySnapshot {
  if (snapshot.status !== 'play' || index < 0 || index >= snapshot.blocks.length) return snapshot;
  if (snapshot.blocks[index]?.doomed || snapshot.aim === index) return snapshot;
  return { ...snapshot, aim: index };
}

export function landShot(snapshot: PlaySnapshot, word: string, _seed: number): PlaySnapshot {
  return withLevelShuffle(snapshot, damageAimed(snapshot, word.length, word));
}

export function landLetter(snapshot: PlaySnapshot, _seed: number, blockId?: number): PlaySnapshot {
  const id = blockId ?? snapshot.blocks[snapshot.aim]?.id;
  if (id === undefined) return snapshot;
  const index = snapshot.blocks.findIndex((block) => block.id === id);
  if (index < 0) return snapshot;
  return withLevelShuffle(snapshot, damageBlock(snapshot, index, 1, snapshot.lastShot));
}

export function backspace(snapshot: PlaySnapshot): PlaySnapshot {
  if (snapshot.status === 'bonus') return snapshot;
  if (snapshot.missed) {
    return { ...snapshot, missed: '', keystroke: snapshot.buffer ? 'match' : 'idle' };
  }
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
  startReady: () => void;
  releaseBonus: () => void;
  tuneBonus: (seconds: number) => void;
  cycleAim: (direction?: -1 | 1) => void;
  aimAt: (index: number) => void;
  advance: (dt: number) => ApproachStep;
  restart: (seed?: number) => void;
  shuffle: () => void;
  superShuffle: () => void;
  returnToSurge: () => void;
  leaveShuffle: () => void;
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
    startReady() {
      publish(startReadyRound(snapshot));
    },
    releaseBonus() {
      publish(releaseBonus(snapshot));
    },
    tuneBonus(seconds) {
      publish(tuneBonusDuration(snapshot, seconds));
    },
    cycleAim(direction = 1) {
      publish(cycleAim(snapshot, direction));
    },
    aimAt(index) {
      publish(aimAtBlock(snapshot, index));
    },
    advance(dt) {
      const step = approach(snapshot, dt);
      const next = step.snapshot;
      const changed =
        next.status !== snapshot.status ||
        next.bankHp !== snapshot.bankHp ||
        next.blocks.length !== snapshot.blocks.length ||
        next.aim !== snapshot.aim ||
        next.bonusHeld !== snapshot.bonusHeld ||
        (snapshot.status === 'bonus' && next.status !== 'bonus');
      if (changed) publish(next);
      else snapshot = next;
      return step;
    },
    restart(seed) {
      currentSeed = seed ?? nextSeed();
      publish(createSnapshot(currentSeed));
    },
    shuffle() {
      publish(useShuffle(snapshot, currentSeed));
    },
    superShuffle() {
      publish(useSuperShuffle(snapshot, currentSeed));
    },
    returnToSurge() {
      publish(returnToSurge(snapshot, currentSeed));
    },
    leaveShuffle() {
      publish(leaveShuffle(snapshot, currentSeed));
    },
  };
}
