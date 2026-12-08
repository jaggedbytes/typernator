import {
  bankHealthForLevel,
  bankRestoreForClear,
  previewedBankHealth,
  BONUS_SECONDS,
  HIT_HOLD_SECONDS,
  pendingBankDamage,
  type PlaySnapshot,
  type PlayStore,
} from '../../shared/play/session';
import { MIXED_LENGTH, SHUFFLE_LENGTH, SUPER_LENGTH } from '../../shared/words/pick-bank';
import { rarityMultiplier } from '../../shared/words/rarity';
import impactSound from '../assets/impact.wav';
import hardPress from '../assets/keypress-hard.wav';
import softPress from '../assets/keypress-soft.wav';
import missileSound from '../assets/missile.wav';
import rejectSound from '../assets/reject.wav';
import navigateSound from '../assets/navigate.wav';
import superSound from '../assets/super.wav';
import surgeSound from '../assets/surge.wav';
import { aimBlockBottom, blockBottom, clearShotHalts, emitMissileHit } from './aim';
import { playSound, primeSound } from './sound';
import { noteFault } from './faults';
import { noteWordPlayed } from './played';
import { noteWordEntered } from './wpm';
import { hasStarted, isInstructionsVisible } from './start-screen';

export type WordBankController = {
  focusInput: () => void;
  blurInput: () => void;
};

let onBoardExploded: (() => void) | null = null;
let onHealthLoss: ((delta: number) => void) | null = null;
let healthPreview = 0;
let pendingHealthGain = 0;
let knownBankMax: number | null = null;
let knownBankHp: number | null = null;
let knownScore: number | null = null;
let lastShownHp: number | null = null;

/** The winning block has burst. A level-clear shuffle and bank +10 can show now. */
export function noteBoardExploded(): void {
  onBoardExploded?.();
}

function syncHealthPreview(snapshot: PlaySnapshot): void {
  if (knownBankMax === null || knownBankHp === null || knownScore === null) {
    knownBankMax = snapshot.bankMaxHp;
    knownBankHp = snapshot.bankHp;
    knownScore = snapshot.score;
    return;
  }
  if (snapshot.score < knownScore || snapshot.bankMaxHp < knownBankMax) {
    healthPreview = 0;
    pendingHealthGain = 0;
    lastShownHp = null;
    knownBankMax = snapshot.bankMaxHp;
    knownBankHp = snapshot.bankHp;
    knownScore = snapshot.score;
    return;
  }
  const raised = snapshot.bankMaxHp - knownBankMax;
  if (raised > 0) {
    let left = raised;
    const fromPreview = Math.min(left, healthPreview);
    healthPreview -= fromPreview;
    left -= fromPreview;
    pendingHealthGain = Math.max(0, pendingHealthGain - left);
  } else {
    const healed = snapshot.bankHp - knownBankHp;
    if (healed > 0) {
      healthPreview = Math.max(0, healthPreview - healed);
      pendingHealthGain = Math.max(0, pendingHealthGain - healed);
    }
  }
  knownBankMax = snapshot.bankMaxHp;
  knownBankHp = snapshot.bankHp;
  knownScore = snapshot.score;
}

const LIFT_MS = 168;
const OUTLINE_MS = 132;
const SPREAD_MS = 408;
const SPREAD_GAP = 36;
const SPIN_MS = 560;
const CIRCLE_MS = 216;
const CIRCLE_SIZE = 12;
const LAUNCH_MS = 150;
const FLIGHT_MS = 516;
const SLIDE_MS = 300;
const FLY_MS = 420;

primeSound(softPress);
primeSound(hardPress);
primeSound(rejectSound);
primeSound(missileSound);
primeSound(impactSound);
primeSound(navigateSound);
primeSound(surgeSound);
primeSound(superSound);

export function paintBankHealth(root: HTMLElement, snapshot: PlaySnapshot): void {
  const health = root.querySelector('.bank-health');
  const fill = root.querySelector('.bank-health-fill');
  const threat = root.querySelector('.bank-health-threat');
  const value = root.querySelector('.bank-health-value');
  if (
    !(health instanceof HTMLElement) ||
    !(fill instanceof HTMLElement) ||
    !(threat instanceof HTMLElement) ||
    !(value instanceof HTMLElement)
  ) {
    return;
  }
  syncHealthPreview(snapshot);
  const previewed = previewedBankHealth(
    snapshot.bankHp,
    snapshot.bankMaxHp,
    bankHealthForLevel(snapshot.wave + 1),
    healthPreview
  );
  const shownHp = previewed.hp;
  const shownMax = previewed.max;
  const figure = value.querySelector('.bank-health-figure');
  const healthText = `${Math.max(0, shownHp)} / ${Math.max(0, shownMax)}`;
  if (figure instanceof HTMLElement) figure.textContent = healthText;
  else value.textContent = healthText;
  if (lastShownHp !== null && shownHp < lastShownHp) onHealthLoss?.(shownHp - lastShownHp);
  lastShownHp = shownHp;
  if (snapshot.status === 'bonus') {
    const max = snapshot.bonusMax > 0 ? snapshot.bonusMax : BONUS_SECONDS;
    const elapsed = max - snapshot.bonus;
    const ratio = Math.min(1, Math.max(0, elapsed / max));
    if (figure instanceof HTMLElement) figure.style.color = ratio > 0.5 ? '#171a22' : '';
    health.classList.add('is-bonus');
    health.setAttribute('aria-label', 'Next level');
    health.setAttribute('aria-valuemax', String(max));
    health.setAttribute('aria-valuenow', String(Math.max(0, snapshot.bonus)));
    health.style.setProperty('--threat', '0');
    fill.style.width = `${ratio * 100}%`;
    fill.style.background = '#ffffff';
    threat.style.opacity = '0';
    return;
  }
  const max = shownMax === 0 ? 1 : shownMax;
  const pending = pendingBankDamage(snapshot);
  const ratio = Math.max(0, shownHp) / max;
  const loss = Math.min(shownHp, pending) / max;
  const opacity = pending === 0 ? 0 : Math.min(1, pending / max);
  if (figure instanceof HTMLElement) figure.style.color = '';
  health.classList.remove('is-bonus');
  health.setAttribute('aria-label', 'Word bank health');
  health.setAttribute('aria-valuemax', String(shownMax));
  health.setAttribute('aria-valuenow', String(shownHp));
  health.style.setProperty('--threat', opacity.toFixed(3));
  fill.style.width = `${Math.round(ratio * 100)}%`;
  fill.style.background = ratio > 0.5 ? '#1a7f45' : ratio > 0.25 ? '#8a5a00' : '#ff4d4d';
  threat.style.left = `${Math.max(0, ratio - loss) * 100}%`;
  threat.style.width = `${loss * 100}%`;
  threat.style.opacity = opacity.toFixed(3);
}

export function mountWordBank(root: HTMLElement, store: PlayStore): WordBankController {
  root.replaceChildren();

  const health = document.createElement('div');
  health.className = 'bank-health';
  health.setAttribute('role', 'meter');
  health.setAttribute('aria-label', 'Word bank health');
  health.setAttribute('aria-valuemin', '0');
  const healthFill = document.createElement('span');
  healthFill.className = 'bank-health-fill';
  const healthThreat = document.createElement('span');
  healthThreat.className = 'bank-health-threat';
  const healthValue = document.createElement('span');
  healthValue.className = 'bank-health-value';
  const healthFigure = document.createElement('span');
  healthFigure.className = 'bank-health-figure';
  healthFigure.textContent = `${store.get().bankHp} / ${store.get().bankMaxHp}`;
  healthValue.append(healthFigure);
  health.append(healthFill, healthThreat, healthValue);

  const list = document.createElement('div');
  list.className = 'word-bank-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Word bank');

  const input = document.createElement('p');
  input.className = 'word-input';
  input.setAttribute('aria-live', 'polite');

  const keyboardInput = document.createElement('input');
  keyboardInput.className = 'game-keyboard-input';
  keyboardInput.type = 'text';
  keyboardInput.inputMode = 'text';
  keyboardInput.autocomplete = 'off';
  keyboardInput.autocapitalize = 'off';
  keyboardInput.spellcheck = false;
  keyboardInput.tabIndex = -1;
  keyboardInput.setAttribute('enterkeyhint', 'done');
  keyboardInput.setAttribute('aria-label', 'Type a word');
  list.addEventListener('pointerdown', (event) => {
    if (
      !window.matchMedia('(min-width: 320px) and (max-width: 480px)').matches ||
      !hasStarted() ||
      isInstructionsVisible() ||
      store.get().status === 'over'
    ) {
      return;
    }
    event.preventDefault();
    keyboardInput.focus({ preventScroll: true });
  });
  input.addEventListener('pointerdown', () => {
    if (hasStarted() && !isInstructionsVisible() && store.get().status !== 'over') {
      keyboardInput.focus({ preventScroll: true });
    }
  });

  const lengthControl = document.createElement('div');
  lengthControl.className = 'word-bank-length';

  const onBank = (snapshot: PlaySnapshot) => snapshot.letterLength === MIXED_LENGTH;

  const navigateBack = () => {
    if (store.get().letterLength === SUPER_LENGTH) {
      store.returnToSurge();
      return;
    }
    store.leaveShuffle();
  };

  const navigateNext = () => {
    const snapshot = store.get();
    if (snapshot.letterLength === SUPER_LENGTH) return;
    if (onBank(snapshot) && snapshot.shuffles > 0) {
      store.shuffle();
      return;
    }
    store.superShuffle();
  };

  const playModeSwitch = (before: number) => {
    const after = store.get().letterLength;
    if (after === before) return;
    playSound(navigateSound);
    if (after === SHUFFLE_LENGTH) playSound(surgeSound);
    if (after === SUPER_LENGTH) playSound(superSound);
  };

  const shorter = document.createElement('button');
  shorter.type = 'button';
  shorter.className = 'length-step';
  shorter.textContent = '<';
  shorter.setAttribute('aria-label', 'Previous');
  shorter.addEventListener('click', () => {
    const before = store.get().letterLength;
    navigateBack();
    playModeSwitch(before);
  });

  const wordBank = document.createElement('button');
  wordBank.type = 'button';
  wordBank.className = 'nav-item';
  wordBank.addEventListener('click', () => {
    const before = store.get().letterLength;
    store.leaveShuffle();
    playModeSwitch(before);
  });

  const shuffle = document.createElement('button');
  shuffle.type = 'button';
  shuffle.className = 'nav-item nav-shuffle';
  shuffle.addEventListener('click', () => {
    const before = store.get().letterLength;
    if (before === SUPER_LENGTH) store.returnToSurge();
    else store.shuffle();
    playModeSwitch(before);
  });

  const superShuffle = document.createElement('button');
  superShuffle.type = 'button';
  superShuffle.className = 'nav-item nav-super';
  superShuffle.addEventListener('click', () => {
    const before = store.get().letterLength;
    store.superShuffle();
    playModeSwitch(before);
  });

  const longer = document.createElement('button');
  longer.type = 'button';
  longer.className = 'length-step';
  longer.textContent = '>';
  longer.setAttribute('aria-label', 'Next');
  longer.addEventListener('click', () => {
    const before = store.get().letterLength;
    navigateNext();
    playModeSwitch(before);
  });

  let knownShuffles = store.get().shuffles;
  let knownSupers = store.get().superShuffles;
  let pendingSuperPop = 0;
  let drainTimer = 0;
  let levelWon = store.get().blocks.every((block) => block.doomed);
  let pendingLevelPop = 0;

  const floatCount = (anchor: HTMLElement, delta: number, superCount = false) => {
    const pop = document.createElement('span');
    pop.className = superCount ? 'score-pop is-shuffle is-super' : 'score-pop is-shuffle';
    pop.textContent = delta > 0 ? `+${delta}` : String(delta);
    const bounds = anchor.getBoundingClientRect();
    const host = root.getBoundingClientRect();
    pop.style.left = `${bounds.right - host.left - 14}px`;
    pop.style.top = `${bounds.top - host.top - 6}px`;
    root.append(pop);
    const reduce = !motionOk();
    const lift = reduce ? 0 : 52;
    const animation = pop.animate(
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(-50%, calc(-50% - ${lift}px))`, opacity: 0 },
      ],
      { duration: reduce ? 220 : 760, easing: 'ease-out', fill: 'forwards' }
    );
    void animation.finished.then(
      () => {
        pop.remove();
      },
      () => {
        pop.remove();
      }
    );
  };

  const paintControls = (snapshot: PlaySnapshot, locked: boolean) => {
    const shuffling = snapshot.letterLength === SHUFFLE_LENGTH;
    const supering = snapshot.letterLength === SUPER_LENGTH;
    const wasSuper = root.classList.contains('is-super');
    if (shuffling || supering) {
      window.clearTimeout(drainTimer);
      root.classList.remove('is-draining');
    }
    root.classList.toggle('is-surge', shuffling);
    root.classList.toggle('is-super', supering);
    if (!shuffling && !supering && wasSuper && motionOk()) {
      root.classList.add('is-draining');
      window.clearTimeout(drainTimer);
      drainTimer = window.setTimeout(() => {
        root.classList.remove('is-draining');
      }, 480);
    }
    const banking = onBank(snapshot);
    const won = snapshot.blocks.every((block) => block.doomed);
    const clearedLevel = !levelWon && won && snapshot.status === 'play' && snapshot.bankHp > 0;
    levelWon = won;
    let delta = snapshot.shuffles - knownShuffles;
    knownShuffles = snapshot.shuffles;
    if (clearedLevel && delta > 0) {
      pendingLevelPop += 1;
      delta -= 1;
    }
    if (clearedLevel) {
      const gain = bankRestoreForClear(snapshot);
      if (gain > 0) pendingHealthGain = gain;
    }
    wordBank.textContent = 'Word Bank';
    wordBank.classList.toggle('is-selected', banking);
    wordBank.setAttribute('aria-pressed', String(banking));
    wordBank.disabled = locked;
    const shownShuffles = snapshot.shuffles - pendingLevelPop;
    shuffle.textContent = `Surge: ${shownShuffles}`;
    if (delta !== 0) floatCount(shuffle, delta);
    const superDelta = snapshot.superShuffles - knownSupers;
    knownSupers = snapshot.superShuffles;
    const milestoneSuper = superDelta > 0
      && snapshot.wave % 5 === 0
      && snapshot.status === 'play'
      && snapshot.blocks.length === 0;
    if (milestoneSuper) pendingSuperPop += superDelta;
    else if (superDelta !== 0) floatCount(superShuffle, superDelta, true);
    shuffle.classList.toggle('is-selected', shuffling);
    shuffle.setAttribute('aria-pressed', String(shuffling));
    shuffle.disabled = locked || (!shuffling && !supering && (shownShuffles <= 0 || !banking));
    superShuffle.textContent = `Super: ${snapshot.superShuffles}`;
    superShuffle.classList.toggle('is-selected', supering);
    superShuffle.setAttribute('aria-pressed', String(supering));
    superShuffle.disabled = locked || (!supering && snapshot.superShuffles <= 0);
    shorter.disabled = locked || banking;
    const nextSuper = !supering && snapshot.superShuffles > 0 && (shuffling || shownShuffles <= 0);
    const nextShuffle = banking && shownShuffles > 0;
    longer.disabled = locked || (!nextShuffle && !nextSuper);
  };

  const modeButtons = [shorter, wordBank, shuffle, superShuffle, longer];
  for (const button of modeButtons) {
    button.addEventListener('pointerdown', (event) => event.preventDefault());
  }
  lengthControl.append(...modeButtons);
  const surgeFill = document.createElement('div');
  surgeFill.className = 'bank-surge-fill';
  surgeFill.setAttribute('aria-hidden', 'true');
  root.append(health, surgeFill, list, input, lengthControl, keyboardInput);

  const launch = (chip: HTMLElement, word: string) => {
    if (chip.dataset.sent === 'true' || !store.get().bank.includes(word)) return;
    const current = store.get();
    if (current.status !== 'play') return;
    const aimed = current.blocks[current.aim];
    const focused = aimed && !aimed.doomed ? aimed : current.blocks.find((block) => !block.doomed);
    const targets =
      current.letterLength === SUPER_LENGTH
        ? current.blocks.filter((block) => !block.doomed && block.hp > 0)
        : focused
          ? [focused]
          : [];
    if (targets.length === 0) return;
    noteWordEntered();
    noteWordPlayed(word);
    chip.dataset.sent = 'true';
    playSound(hardPress);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      store.fire(word);
      return;
    }
    const flight = flightToken;
    const shots = targets.map((target) => ({ targetId: target.id, shot: createShot(chip) }));
    const strikeFor = (targetId: number) => (path: ShotPath) => {
      if (flight !== flightToken) return;
      playSound(impactSound);
      const impact = blockBottom(targetId);
      if (impact) emitMissileHit({ ...impact, blockId: targetId, dx: path.dx, dy: path.dy });
      store.landLetter(targetId);
    };
    store.send(word);
    if (shots.length < 2) {
      const only = shots[0];
      if (only) void animateShot(only.shot, only.targetId, strikeFor(only.targetId)).catch(() => undefined);
      return;
    }
    const runs: ShotRun[] = [];
    let finished = 0;
    const finish = () => {
      finished += 1;
      if (finished < shots.length) return;
      if (runs.length > 0) queueTogether(runs);
    };
    for (const { targetId, shot } of shots) {
      void animateShot(shot, targetId, strikeFor(targetId), (letters) => {
        runs.push({ letters, blockId: targetId, strike: strikeFor(targetId) });
      }).then(finish, finish);
    }
  };

  let sweeping = false;
  let awaitingLevel = false;
  let readyLeaving = false;
  let bankGone = false;
  let sweepGeneration = 0;

  const roundSealed = (snapshot: PlaySnapshot) =>
    snapshot.status === 'play' && snapshot.bankHp > 0 && snapshot.blocks.every((block) => block.doomed);

  const floatHealth = (delta: number, side: 'left' | 'right') => {
    const host = document.getElementById('app') ?? root;
    const pop = document.createElement('span');
    pop.className = delta > 0 ? 'score-pop is-total is-gain' : 'score-pop is-total is-loss';
    pop.textContent = delta > 0 ? `+${delta}` : String(delta);
    const figure = health.querySelector('.bank-health-figure');
    const bounds = figure instanceof HTMLElement ? figure.getBoundingClientRect() : health.getBoundingClientRect();
    const parent = host.getBoundingClientRect();
    const gap = 14;
    pop.style.left = `${(side === 'right' ? bounds.right + gap : bounds.left - gap) - parent.left}px`;
    pop.style.top = `${bounds.top - parent.top + bounds.height / 2}px`;
    host.append(pop);
    const reduce = !motionOk();
    const lift = reduce ? 0 : 52;
    const shift = side === 'right' ? '0' : '-100%';
    const animation = pop.animate(
      [
        { transform: `translate(${shift}, -50%)`, opacity: 1 },
        { transform: `translate(${shift}, calc(-50% - ${lift}px))`, opacity: 0 },
      ],
      { duration: reduce ? 220 : 760, easing: 'ease-out', fill: 'forwards' }
    );
    void animation.finished.then(
      () => {
        pop.remove();
      },
      () => {
        pop.remove();
      }
    );
  };

  onBoardExploded = () => {
    const snapshot = store.get();
    if (pendingLevelPop > 0) {
      const bonus = pendingLevelPop;
      pendingLevelPop = 0;
      paintControls(snapshot, snapshot.status !== 'play' || roundSealed(snapshot));
      floatCount(shuffle, bonus);
    }
    if (pendingSuperPop > 0) {
      const bonus = pendingSuperPop;
      pendingSuperPop = 0;
      floatCount(superShuffle, bonus, true);
    }
    if (pendingHealthGain > 0) {
      const bonus = pendingHealthGain;
      pendingHealthGain = 0;
      healthPreview += bonus;
      paintBankHealth(root, snapshot);
      floatHealth(bonus, 'right');
    }
  };

  onHealthLoss = (delta) => {
    floatHealth(delta, 'left');
  };

  const showCaret = () => {
    input.classList.remove('is-match', 'is-miss');
    input.replaceChildren();
    const caret = document.createElement('span');
    caret.className = 'word-caret';
    caret.setAttribute('aria-hidden', 'true');
    input.append(caret);
    input.setAttribute('aria-label', 'Type a word');
  };

  const showReady = () => {
    if (list.querySelector('.ready-line')) return;
    list.dataset.bank = '';
    list.replaceChildren();
    const line = document.createElement('p');
    line.className = 'ready-line';
    line.textContent = 'Get ready for the next level...';
    list.append(line);
    if (motionOk()) flyFromRight(line, list);
  };

  const dismissReady = (): boolean => {
    const line = list.querySelector('.ready-line');
    if (!(line instanceof HTMLElement)) return false;
    if (readyLeaving) return true;
    if (!motionOk()) {
      line.remove();
      return false;
    }
    readyLeaving = true;
    void flyToLeft(line, list).then(() => {
      readyLeaving = false;
      line.remove();
      render();
    });
    return true;
  };

  const fitWordChips = () => {
    const chips = [...list.querySelectorAll<HTMLElement>('.word-chip')];
    const availableWidth = list.clientWidth;
    if (chips.length === 0 || availableWidth <= 0) return;

    list.style.setProperty('--word-chip-fit-scale', '1');
    const chipWidth = chips.reduce((total, chip) => total + chip.getBoundingClientRect().width, 0);
    const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
    const rowWidth = chipWidth + gap * (chips.length - 1);
    const scale = Math.min(1, Math.max(0, availableWidth - 2) / rowWidth);
    list.style.setProperty('--word-chip-fit-scale', scale.toFixed(3));
  };
  window.addEventListener('resize', fitWordChips);

  const render = () => {
    const snapshot = store.get();
    paintBankHealth(root, snapshot);
    paintControls(snapshot, snapshot.status !== 'play' || roundSealed(snapshot));
    if (snapshot.status === 'play' && snapshot.blocks.some((block) => !block.doomed)) {
      if (bankGone) sweepGeneration += 1;
      bankGone = false;
    }
    if (roundSealed(snapshot)) {
      showCaret();
      if (bankGone || sweeping) return;
      bankGone = true;
      awaitingLevel = true;
      for (const node of list.querySelectorAll('.word-chip')) {
        if (node instanceof HTMLElement && node.dataset.sent === 'true') node.style.visibility = 'hidden';
      }
      if (!motionOk() || list.querySelector('.word-chip') === null) {
        list.replaceChildren();
        list.dataset.bank = '';
        return;
      }
      const generation = (sweepGeneration += 1);
      sweeping = true;
      void sweepLeft(list).then(
        () => {
          sweeping = false;
          if (generation !== sweepGeneration) return;
          list.replaceChildren();
          list.dataset.bank = '';
          render();
        },
        () => {
          sweeping = false;
          if (generation !== sweepGeneration) return;
          list.replaceChildren();
          list.dataset.bank = '';
          render();
        }
      );
      return;
    }
    if (snapshot.status === 'bonus' && snapshot.bonusHeld) {
      showCaret();
      if (sweeping) return;
      awaitingLevel = true;
      if (!motionOk()) {
        store.releaseBonus();
        return;
      }
      sweeping = true;
      void sweepLeft(list).then(
        () => {
          sweeping = false;
          store.releaseBonus();
        },
        () => {
          sweeping = false;
          store.releaseBonus();
        }
      );
      return;
    }
    input.classList.toggle('is-match', snapshot.keystroke === 'match');
    input.classList.toggle('is-miss', snapshot.keystroke === 'miss');
    input.replaceChildren();
    if (snapshot.buffer.length > 0) {
      const typed = document.createElement('span');
      typed.className = 'word-input-text';
      typed.textContent = snapshot.buffer;
      input.append(typed);
    }
    const caret = document.createElement('span');
    caret.className = 'word-caret';
    caret.setAttribute('aria-hidden', 'true');
    input.append(caret);
    if (snapshot.missed) {
      const rejected = document.createElement('span');
      rejected.className = 'word-input-miss';
      rejected.textContent = snapshot.missed;
      input.append(rejected);
    }
    input.setAttribute(
      'aria-label',
      snapshot.missed
        ? snapshot.buffer
          ? `Typed ${snapshot.buffer}, rejected ${snapshot.missed}`
          : `Rejected ${snapshot.missed}`
        : snapshot.buffer
          ? `Typed ${snapshot.buffer}`
          : 'Type a word'
    );

    if (snapshot.status !== 'bonus' && dismissReady()) return;
    if (snapshot.status === 'bonus') {
      showReady();
      return;
    }

    const previous = new Map(
      [...list.querySelectorAll<HTMLElement>('.word-chip')].map((node) => [
        node.dataset.word ?? '',
        node.getBoundingClientRect().left,
      ])
    );
    const signature = snapshot.bank.join('\n');
    const rebuilt = list.dataset.bank !== signature;
    if (rebuilt) {
      list.dataset.bank = signature;
      list.replaceChildren();
      for (const word of snapshot.bank) {
        const chip = document.createElement('span');
        chip.className = 'word-chip';
        chip.dataset.word = word;
        list.append(chip);
      }
    }
    for (const node of list.querySelectorAll('.word-chip')) {
      if (!(node instanceof HTMLElement)) continue;
      paintWord(node, node.dataset.word ?? '', snapshot.buffer);
    }
    if (rebuilt) fitWordChips();
    if (!rebuilt || !motionOk()) return;
    const fresh = snapshot.bank.some((word) => !previous.has(word));
    if (previous.size === 0) {
      if (awaitingLevel && fresh) flyIn(list);
      if (snapshot.bank.length > 0) awaitingLevel = false;
      return;
    }
    if (fresh) flyIn(list);
    else slideBank(list, previous);
  };

  const typeLetter = (letter: string) => {
    if (!/^[a-zA-Z]$/.test(letter)) return;
    const snapshot = store.get();
    if (!hasStarted() || isInstructionsVisible() || snapshot.status !== 'play' || roundSealed(snapshot)) return;
    store.typeLetter(letter.toLowerCase());
    if (store.get().keystroke === 'miss') {
      shakeBank(list);
      playSound(rejectSound);
      noteFault();
    }
    if (store.get().keystroke === 'match') playSound(softPress);
  };

  const submitWord = () => {
    const snapshot = store.get();
    if (!hasStarted() || isInstructionsVisible() || snapshot.status !== 'play' || roundSealed(snapshot)) return;
    const word = snapshot.buffer;
    const chip = [...list.querySelectorAll<HTMLElement>('.word-chip')].find((node) => node.dataset.word === word);
    if (chip instanceof HTMLElement && snapshot.bank.includes(word)) {
      launch(chip, word);
      return;
    }
    const bank = snapshot.bank;
    store.submit();
    if (word.length > 0 && bank.includes(word) && !store.get().bank.includes(word)) noteWordPlayed(word);
    if (store.get().keystroke === 'miss') {
      shakeBank(list);
      noteFault();
    }
  };

  keyboardInput.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'deleteContentBackward') {
      event.preventDefault();
      if (hasStarted() && !isInstructionsVisible() && store.get().status === 'play') store.backspace();
      return;
    }
    if (event.inputType === 'insertText' && event.data === ' ') {
      event.preventDefault();
      submitWord();
    }
  });
  keyboardInput.addEventListener('input', () => {
    const typed = keyboardInput.value;
    keyboardInput.value = '';
    for (const character of typed) {
      if (character === ' ') submitWord();
      else typeLetter(character);
    }
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (!hasStarted() || isInstructionsVisible()) return;
    const snapshot = store.get();
    if (snapshot.status === 'over') return;
    if (snapshot.status === 'bonus' || roundSealed(snapshot)) {
      if (
        (snapshot.status === 'bonus' && event.key === 'Tab') ||
        ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement)
      ) return;
      if (
        event.key === ' ' ||
        event.key === 'Enter' ||
        event.key === 'Tab' ||
        event.key === 'Backspace' ||
        event.key.startsWith('Arrow') ||
        event.key === '<' ||
        event.key === '>' ||
        event.key === ',' ||
        event.key === '.' ||
        /^[0-9a-zA-Z]$/.test(event.key)
      ) {
        event.preventDefault();
      }
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      const targetCount = snapshot.blocks.filter((block) => !block.doomed).length;
      if (targetCount < 2) {
        playSound(rejectSound);
      } else {
        store.cycleAim(event.shiftKey ? -1 : 1);
        playSound(navigateSound);
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      store.cycleAim(-1);
      playSound(navigateSound);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      store.cycleAim(1);
      playSound(navigateSound);
      return;
    }
    if (event.key === '>' || event.key === '.') {
      event.preventDefault();
      const before = store.get().letterLength;
      navigateNext();
      playModeSwitch(before);
      return;
    }
    if (event.key === '<' || event.key === ',') {
      event.preventDefault();
      const before = store.get().letterLength;
      navigateBack();
      playModeSwitch(before);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      submitWord();
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      store.backspace();
      return;
    }
    if (/^[a-zA-Z]$/.test(event.key)) {
      event.preventDefault();
      typeLetter(event.key);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  let status = store.get().status;
  store.subscribe(() => {
    const next = store.get().status;
    if (next === 'over' || (status === 'over' && next === 'play')) cancelShots();
    status = next;
    render();
  });
  render();
  return {
    focusInput: () => {
      keyboardInput.value = '';
      keyboardInput.focus({ preventScroll: true });
    },
    blurInput: () => {
      keyboardInput.blur();
      keyboardInput.value = '';
    },
  };
}

function paintWord(chip: HTMLElement, word: string, buffer: string): void {
  const matching = buffer.length > 0 && word.startsWith(buffer);
  const progress = matching ? (buffer.length / word.length) * 100 : 0;
  chip.style.setProperty('--typed', `${progress}%`);
  chip.classList.toggle('is-match', matching);
  const label = matching ? `${buffer}|${word.slice(buffer.length)}` : word;
  if (chip.dataset.label === label) return;
  chip.dataset.label = label;
  chip.replaceChildren();
  const text = document.createElement('span');
  text.className = 'word-text';
  if (!matching) {
    text.textContent = word;
  } else {
    const prefix = document.createElement('span');
    prefix.className = 'typed';
    prefix.textContent = word.slice(0, buffer.length);
    text.append(prefix, document.createTextNode(word.slice(buffer.length)));
  }
  chip.append(text);
  const badge = rarityBadge(word);
  if (badge) chip.append(badge);
}

function rarityBadge(word: string): HTMLElement | null {
  const multiplier = rarityMultiplier(word);
  if (multiplier === 1) return null;
  const badge = document.createElement('span');
  const tier = multiplier === 1.5 ? 'is-uncommon' : multiplier === 2 ? 'is-rare' : 'is-epic';
  badge.className = `rarity-badge ${tier}`;
  badge.textContent = `×${multiplier}`;
  return badge;
}

function createShot(chip: HTMLElement): HTMLElement {
  const rect = chip.getBoundingClientRect();
  const chipStyle = getComputedStyle(chip);
  const glyphFontSize = chipStyle.fontSize;
  const shot = document.createElement('span');
  shot.className = 'word-shot';
  shot.dataset.word = chip.dataset.word ?? '';
  shot.style.left = `${rect.left}px`;
  shot.style.top = `${rect.top}px`;
  shot.style.width = `${rect.width}px`;
  shot.style.height = `${rect.height}px`;
  shot.style.borderWidth = chipStyle.borderTopWidth;
  for (const character of chip.dataset.word ?? '') {
    const glyph = document.createElement('span');
    glyph.className = 'shot-glyph';
    glyph.style.fontSize = glyphFontSize;
    glyph.textContent = character;
    shot.append(glyph);
  }
  document.body.append(shot);
  return shot;
}

function shakeBank(list: HTMLElement): void {
  if (!motionOk()) return;
  list.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 280, easing: 'ease-in-out' }
  );
}

function motionOk(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const SWEEP_MS = 420;

function sweepLeft(list: HTMLElement): Promise<void> {
  const distance = Math.max(list.clientWidth, 280);
  const chips = [...list.querySelectorAll('.word-chip')];
  if (chips.length === 0) return Promise.resolve();
  const animations = chips.map((chip) =>
    chip.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(-${distance}px)`, opacity: 0 },
      ],
      { duration: SWEEP_MS, easing: 'ease-in', fill: 'forwards' }
    )
  );
  return Promise.all(
    animations.map((animation) =>
      animation.finished.then(
        () => undefined,
        () => undefined
      )
    )
  ).then(() => undefined);
}

function flyFromRight(node: HTMLElement, list: HTMLElement): void {
  const distance = Math.max(list.clientWidth, 240);
  node.animate(
    [{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0px)' }],
    { duration: FLY_MS, easing: 'cubic-bezier(0.16, 0.84, 0.32, 1)', fill: 'backwards' }
  );
}

function flyToLeft(node: HTMLElement, list: HTMLElement): Promise<void> {
  const distance = Math.max(list.clientWidth, 280);
  const animation = node.animate(
    [
      { transform: 'translateX(0)', opacity: 1 },
      { transform: `translateX(-${distance}px)`, opacity: 0 },
    ],
    { duration: SWEEP_MS, easing: 'ease-in', fill: 'forwards' }
  );
  return animation.finished.then(
    () => undefined,
    () => undefined
  );
}

function flyIn(list: HTMLElement): void {
  const distance = Math.max(list.clientWidth, 240);
  for (const node of list.querySelectorAll('.word-chip')) {
    node.animate(
      [{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0px)' }],
      { duration: FLY_MS, easing: 'cubic-bezier(0.16, 0.84, 0.32, 1)' }
    );
  }
}

function slideBank(list: HTMLElement, previous: ReadonlyMap<string, number>): void {
  for (const node of list.querySelectorAll('.word-chip')) {
    if (!(node instanceof HTMLElement)) continue;
    const from = previous.get(node.dataset.word ?? '');
    if (from === undefined) continue;
    const dx = from - node.getBoundingClientRect().left;
    if (Math.abs(dx) < 0.5) continue;
    node.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0px)' }],
      { duration: SLIDE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    );
  }
}

async function animateShot(
  shot: HTMLElement,
  blockId: number | null,
  strike: (path: ShotPath) => void,
  keep?: (letters: HTMLElement[]) => void
): Promise<void> {
  const released: HTMLElement[] = [];
  let queued = false;
  try {
    await liftOutOfBank(shot);
    await shot.animate([{ borderColor: '#3ddc84' }, { borderColor: 'transparent' }], {
      duration: OUTLINE_MS,
      easing: 'ease-out',
      fill: 'forwards',
    }).finished;
    const letters = releaseLetters(shot);
    released.push(...letters);
    shot.remove();
    if (letters.length === 0) return;
    await spreadAndSpin(letters);
    if (keep) keep(letters);
    else queueLetters(letters, blockId, strike);
    queued = true;
  } finally {
    shot.remove();
    if (!queued) {
      for (const letter of released) letter.remove();
    }
  }
}

function releaseLetters(shot: HTMLElement): HTMLElement[] {
  const placed: { glyph: HTMLElement; left: number; top: number }[] = [];
  for (const glyph of shot.querySelectorAll('.shot-glyph')) {
    if (!(glyph instanceof HTMLElement)) continue;
    const bounds = glyph.getBoundingClientRect();
    placed.push({ glyph, left: bounds.left, top: bounds.top });
  }
  const letters: HTMLElement[] = [];
  for (const { glyph, left, top } of placed) {
    glyph.classList.remove('shot-glyph');
    glyph.classList.add('word-letter');
    glyph.style.left = `${left}px`;
    glyph.style.top = `${top}px`;
    document.body.append(glyph);
    letters.push(glyph);
  }
  return letters;
}

function spreadAndSpin(letters: readonly HTMLElement[]): Promise<void> {
  const centers = letters.map((letter) => {
    const bounds = letter.getBoundingClientRect();
    return bounds.left + bounds.width / 2;
  });
  const origin = ((centers[0] ?? 0) + (centers.at(-1) ?? 0)) / 2;
  return Promise.all(
    letters.map((letter, index) => {
      const bounds = letter.getBoundingClientRect();
      const dx = origin + (index - (letters.length - 1) / 2) * SPREAD_GAP - (bounds.left + bounds.width / 2);
      letter.animate([{ rotate: '0deg' }, { rotate: '360deg' }], {
        duration: SPIN_MS,
        iterations: Infinity,
        easing: 'linear',
      });
      const spread = letter.animate([{ translate: '0px 0px' }, { translate: `${dx}px 0px` }], {
        duration: SPREAD_MS,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'forwards',
      });
      return spread.finished.then(() => {
        spread.cancel();
        letter.style.left = `${bounds.left + dx}px`;
        letter.style.top = `${bounds.top}px`;
      });
    })
  ).then(() => undefined);
}

function fillCircle(letter: HTMLElement): Promise<void> {
  const left = Number.parseFloat(letter.style.left);
  const top = Number.parseFloat(letter.style.top);
  const width = letter.offsetWidth;
  const height = letter.offsetHeight;
  const nextLeft = left + width / 2 - CIRCLE_SIZE / 2;
  const nextTop = top + height / 2 - CIRCLE_SIZE / 2;
  const morph = letter.animate(
    [
      {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: '0px',
        backgroundColor: 'transparent',
        color: '#3ddc84',
      },
      {
        left: `${nextLeft}px`,
        top: `${nextTop}px`,
        width: `${CIRCLE_SIZE}px`,
        height: `${CIRCLE_SIZE}px`,
        borderRadius: '50%',
        backgroundColor: '#ffffff',
        color: 'transparent',
      },
    ],
    { duration: CIRCLE_MS, easing: 'ease-in-out', fill: 'forwards' }
  );
  return morph.finished.then(() => {
    morph.cancel();
    letter.style.left = `${nextLeft}px`;
    letter.style.top = `${nextTop}px`;
    letter.style.width = `${CIRCLE_SIZE}px`;
    letter.style.height = `${CIRCLE_SIZE}px`;
    letter.style.borderRadius = '50%';
    letter.style.backgroundColor = '#ffffff';
    letter.style.color = 'transparent';
    letter.textContent = '';
  });
}

type ShotPath = {
  dx: number;
  dy: number;
};

type PendingLetter = {
  letter: HTMLElement;
  blockId: number | null;
  strike: (path: ShotPath) => void;
};

type ShotRun = {
  letters: readonly HTMLElement[];
  blockId: number | null;
  strike: (path: ShotPath) => void;
};

const pending: PendingLetter[][] = [];
let draining = false;
let flightToken = 0;

function cancelShots(): void {
  flightToken += 1;
  pending.length = 0;
  clearShotHalts();
  for (const node of document.querySelectorAll('.word-letter, .word-shot')) node.remove();
}

function queueLetters(letters: readonly HTMLElement[], blockId: number | null, strike: (path: ShotPath) => void): void {
  for (const letter of letters) pending.push([{ letter, blockId, strike }]);
  void drain();
}

/** The nth letter of every block launches together, then the next letter follows. */
function queueTogether(runs: readonly ShotRun[]): void {
  const count = runs.reduce((max, run) => Math.max(max, run.letters.length), 0);
  for (let index = 0; index < count; index += 1) {
    const wave: PendingLetter[] = [];
    for (const run of runs) {
      const letter = run.letters[index];
      if (!letter) continue;
      wave.push({ letter, blockId: run.blockId, strike: run.strike });
    }
    if (wave.length > 0) pending.push(wave);
  }
  void drain();
}

function releaseLetter(next: PendingLetter): void {
  void fillCircle(next.letter)
    .then(() => flyLetter(next.letter, next.blockId))
    .then(
      (path) => {
        next.strike(path);
        next.letter.remove();
      },
      () => {
        next.letter.remove();
      }
    );
}

async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (pending.length > 0) {
      const wave = pending.shift();
      if (!wave) break;
      for (const next of wave) releaseLetter(next);
      if (pending.length > 0) await wait(LAUNCH_MS);
    }
  } finally {
    draining = false;
    if (pending.length > 0) void drain();
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function liftOutOfBank(shot: HTMLElement): Promise<void> {
  const start = shot.getBoundingClientRect();
  const bankTop = document.getElementById('word-bank')?.getBoundingClientRect().top ?? start.top;
  const dy = Math.min(-36, bankTop - 12 - start.bottom);
  return shot
    .animate([{ transform: 'translateY(0px)' }, { transform: `translateY(${dy}px)` }], {
      duration: LIFT_MS,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      fill: 'forwards',
    })
    .finished.then(() => undefined);
}

function flyLetter(letter: HTMLElement, blockId: number | null): Promise<ShotPath> {
  playSound(missileSound);
  const start = letter.getBoundingClientRect();
  const fromX = start.left + start.width / 2;
  const fromY = start.top + start.height / 2;
  const elapsed = currentSpin(letter);
  const fallback = centerOf(document.getElementById('game-container'));
  const aimed = blockId === null ? null : aimBlockBottom(blockId, FLIGHT_MS / 1000, HIT_HOLD_SECONDS);
  const target = aimed ?? { x: fallback.x, y: fallback.y };
  const landX = target.x - fromX;
  const landY = target.y - fromY;
  const frames = 24;
  return letter
    .animate(
      Array.from({ length: frames }, (_, index) => {
        const t = index / (frames - 1);
        const surge = (Math.exp(3.4 * t) - 1) / (Math.exp(3.4) - 1);
        const angle = ((elapsed + t * FLIGHT_MS) / SPIN_MS) * 360;
        return {
          transform: `translate(${landX * surge}px, ${landY * surge}px) rotate(${angle}deg)`,
          offset: t,
        };
      }),
      { duration: FLIGHT_MS, easing: 'linear', fill: 'forwards' }
    )
    .finished.then(() => ({ dx: landX, dy: landY }));
}

function currentSpin(letter: HTMLElement): number {
  const spin = letter.getAnimations().find((animation) => animation.effect?.getTiming().duration === SPIN_MS);
  const elapsed = Number(spin?.currentTime ?? 0);
  spin?.cancel();
  return elapsed;
}

function centerOf(node: HTMLElement | null): { x: number; y: number } {
  if (!node) return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  const bounds = node.getBoundingClientRect();
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
}
