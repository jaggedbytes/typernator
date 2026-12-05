import { DICTIONARY } from './dictionary';
import { rarityMultiplier } from './rarity';

export const BANK_SIZE = 5;
export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 12;

const BANK_SIZE_BY_LENGTH: ReadonlyMap<number, number> = new Map([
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

/** How many words a letter length shows at once. */
export function bankSize(length: number): number {
  return BANK_SIZE_BY_LENGTH.get(length) ?? BANK_SIZE;
}

type RandomSource = () => number;

export function seedFromDay(date: Date): number {
  const day = date.toISOString().slice(0, 10);
  let hash = 2166136261;
  for (let index = 0; index < day.length; index += 1) {
    hash = Math.imul(hash ^ day.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

/** A new number for each play. Zero is avoided so a fresh run never looks unseeded. */
export function randomSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const seed = values[0];
  return seed === undefined || seed === 0 ? 1 : seed;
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

type RarityTier = ReturnType<typeof rarityMultiplier>;

const TIER_ORDER: readonly RarityTier[] = [1, 1.5, 2, 3];

type TierQuota = { tier: RarityTier; count: number };

/**
 * A five-word bank. Many lists are entirely common.
 * A rare word replaces an uncommon one less often, and an epic word is the least likely seat.
 */
const FIVE_WORD_PATTERNS: readonly { weight: number; seats: readonly RarityTier[] }[] = [
  { weight: 10, seats: [1, 1, 1, 1, 1] },
  { weight: 10, seats: [1, 1, 1, 1.5, 1.5] },
  { weight: 5, seats: [1, 1, 1, 1.5, 2] },
  { weight: 3, seats: [1, 1, 1, 1, 1.5] },
  { weight: 2, seats: [1, 1, 1.5, 2, 3] },
];

function chooseSeats(random: RandomSource): readonly RarityTier[] {
  let total = 0;
  for (const pattern of FIVE_WORD_PATTERNS) total += pattern.weight;
  let roll = random() * total;
  for (const pattern of FIVE_WORD_PATTERNS) {
    roll -= pattern.weight;
    if (roll < 0) return pattern.seats;
  }
  return FIVE_WORD_PATTERNS[0]?.seats ?? [];
}

function tierWeight(tier: RarityTier): number {
  if (tier === 1) return 12;
  if (tier === 1.5) return 8;
  if (tier === 2) return 2;
  return 1;
}

function nearestPresent(tier: RarityTier, present: readonly RarityTier[]): RarityTier {
  if (present.includes(tier)) return tier;
  const start = TIER_ORDER.indexOf(tier);
  for (let index = start - 1; index >= 0; index -= 1) {
    const above = TIER_ORDER[index];
    if (above !== undefined && present.includes(above)) return above;
  }
  return present[0] ?? tier;
}

/** A lower tier cannot outnumber the tier above it, and common stays ahead of uncommon. */
function balance(planned: TierQuota[]): RarityTier[] {
  for (let index = planned.length - 1; index > 0; index -= 1) {
    const lower = planned[index];
    const upper = planned[index - 1];
    if (!lower || !upper || lower.count <= upper.count) continue;
    const excess = lower.count - upper.count;
    lower.count -= excess;
    upper.count += excess;
  }
  const common = planned.find((entry) => entry.tier === 1);
  const uncommon = planned.find((entry) => entry.tier === 1.5);
  const rare = planned.find((entry) => entry.tier === 2);
  if (common && uncommon && uncommon.count >= common.count && uncommon.count - 1 >= (rare?.count ?? 0)) {
    uncommon.count -= 1;
    common.count += 1;
  }
  const tiers: RarityTier[] = [];
  for (const entry of planned) {
    for (let seat = 0; seat < entry.count; seat += 1) tiers.push(entry.tier);
  }
  return tiers;
}

/** Seats follow common, uncommon, rare, epic. */
function planTiers(size: number, random: RandomSource, present: readonly RarityTier[]): RarityTier[] {
  if (present.length === 0) return [];
  const planned = new Map<RarityTier, number>(present.map((tier) => [tier, 0]));
  if (size === BANK_SIZE) {
    for (const seat of chooseSeats(random)) {
      const tier = nearestPresent(seat, present);
      planned.set(tier, (planned.get(tier) ?? 0) + 1);
    }
  } else {
    const total = present.reduce((sum, tier) => sum + tierWeight(tier), 0);
    const fractions: { tier: RarityTier; fraction: number }[] = [];
    let leftover = size;
    for (const tier of present) {
      const exact = (size * tierWeight(tier)) / total;
      const count = Math.floor(exact);
      planned.set(tier, count);
      leftover -= count;
      fractions.push({ tier, fraction: exact - count });
    }
    while (leftover > 0) {
      const open = fractions.filter((entry) => entry.fraction > 0);
      const first = present[0];
      if (open.length === 0 || first === undefined) {
        if (first !== undefined) planned.set(first, (planned.get(first) ?? 0) + leftover);
        break;
      }
      let weight = 0;
      for (const entry of open) weight += entry.fraction;
      let roll = random() * weight;
      let chosen = open[open.length - 1];
      for (const entry of open) {
        roll -= entry.fraction;
        if (roll < 0) {
          chosen = entry;
          break;
        }
      }
      if (!chosen) break;
      planned.set(chosen.tier, (planned.get(chosen.tier) ?? 0) + 1);
      chosen.fraction = 0;
      leftover -= 1;
    }
  }
  return balance(present.map((tier) => ({ tier, count: planned.get(tier) ?? 0 })));
}

function takeWord(group: string[], random: RandomSource): string | undefined {
  if (group.length === 0) return undefined;
  const index = Math.floor(random() * group.length);
  return group.splice(index, 1)[0];
}

export function pickWordBank(
  dictionary: readonly string[] = DICTIONARY,
  seed = 1,
  size = BANK_SIZE,
  length = MIN_WORD_LENGTH,
  exclude?: ReadonlySet<string>
): string[] {
  const bank = drawBank(dictionary, seed, size, length, exclude);
  if (!exclude || exclude.size === 0 || bank.length >= size) return bank;
  const picked = new Set(bank);
  const more = drawBank(dictionary, mixSeed(seed, size + 1), size - bank.length, length, picked);
  return [...bank, ...more].sort((left, right) => left.localeCompare(right));
}

function drawBank(
  dictionary: readonly string[],
  seed: number,
  size: number,
  length: number,
  exclude?: ReadonlySet<string>
): string[] {
  const groups = new Map<RarityTier, string[]>();
  for (const word of dictionary) {
    if (word.length !== length || exclude?.has(word)) continue;
    const tier = rarityMultiplier(word);
    const group = groups.get(tier);
    if (group) group.push(word);
    else groups.set(tier, [word]);
  }
  if (groups.size === 0 || size <= 0) return [];

  const present = TIER_ORDER.filter((tier) => (groups.get(tier)?.length ?? 0) > 0);
  const random = mulberry32(seed);
  const wanted = planTiers(size, random, present);
  const bank: string[] = [];
  for (const tier of wanted) {
    const preferred = groups.get(tier);
    const word = (preferred && takeWord(preferred, random)) || takeFromAbove(groups, tier, random);
    if (word) bank.push(word);
  }

  return bank.sort((left, right) => left.localeCompare(right));
}

function takeFromAbove(
  groups: ReadonlyMap<RarityTier, string[]>,
  tier: RarityTier,
  random: RandomSource
): string | undefined {
  const start = TIER_ORDER.indexOf(tier);
  for (let index = start - 1; index >= 0; index -= 1) {
    const above = TIER_ORDER[index];
    const group = above === undefined ? undefined : groups.get(above);
    const word = group ? takeWord(group, random) : undefined;
    if (word) return word;
  }
  for (const fallback of TIER_ORDER) {
    const group = groups.get(fallback);
    const word = group ? takeWord(group, random) : undefined;
    if (word) return word;
  }
  return undefined;
}
