import navigateSound from '../assets/navigate.wav';
import startSound from '../assets/start.wav';

import { pinToCursor } from './pin-cursor';

import { playSound, primeSound } from './sound';
import { dateFromUtcDay, utcDay } from '../../shared/daily';


primeSound(startSound);
primeSound(navigateSound);

let started = false;
let instructionsVisible = false;

type Keycap = {
  key: string;
  name: string;
  wide?: boolean;
};

type Piece = string | Keycap;

const key = (label: string, name = label, wide = false): Keycap => ({ key: label, name, wide });

export function hasStarted(): boolean {
  return started;
}

export function isInstructionsVisible(): boolean {
  return instructionsVisible;
}

export type StartScreenController = {
  begin: () => void;
  show: (resume?: boolean, gameOver?: boolean) => void;
  setDate: (day: string) => void;
};

export function mountStartScreen(
  root: HTMLElement,
  onBegin: () => void,
  onResume: () => void,
  onGoBack: () => void
): StartScreenController {
  const screen = document.createElement('div');
  screen.className = 'start-screen';
  instructionsVisible = true;
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-labelledby', 'start-title');

  const dateLabel = document.createElement('div');
  dateLabel.className = 'start-date';

  const replayIcon = document.createElement('span');
  replayIcon.className = 'start-date-replay';
  replayIcon.textContent = '↻';
  replayIcon.setAttribute('aria-hidden', 'true');

  const dateText = document.createElement('span');
  dateLabel.append(replayIcon, dateText);

  const panel = document.createElement('div');
  panel.className = 'start-panel';

  const title = document.createElement('h1');
  title.id = 'start-title';
  title.className = 'start-title';
  title.textContent = 'typernator';

  const tagline = document.createElement('p');
  tagline.className = 'start-tagline';
  tagline.textContent = 'Type words, destroy blocks.';

  const recommendation = document.createElement('p');
  recommendation.className = 'start-recommendation';
  recommendation.textContent = '(keyboard and screen > 480px recommended)';

  const controls = document.createElement('ul');
  controls.className = 'start-controls';
  const SPACE = '\u2001'
  const controlLines: {
    label: string;
    mobileLabel?: string;
    mobileKeys?: string;
    className?: string;
    splitRight?: boolean;
    keys: Piece[];
  }[] = [
    {
      label: 'Submit Word:',
      mobileLabel: 'Submit Words:',
      className: 'is-submit-word-control',
      keys: [
        key('Space', 'Space', true), '/',
        key('Enter')
      ],
    },
    {
      label: 'Switch Modes:',
      mobileLabel: 'Switch Modes:',
      mobileKeys: 'Tap',
      className: 'is-switch-mode-control',
      splitRight: true,
      keys: [
        'Left', SPACE,
        key('<', 'Less than'), '/',
        key(',', 'Comma'),
        SPACE, SPACE,
        'Right', SPACE,
        key('>', 'Greater than'),
        '/',
        key('.', 'Period')
      ],
    },
    {
      label: 'Target Block:',
      mobileLabel: 'Target Block:',
      mobileKeys: 'Tap',
      className: 'is-target-block-control',
      splitRight: true,
      keys: [
        'Left', SPACE,
        key('→', 'Right arrow'), '/',
        key('Tab'),
        SPACE, SPACE,
        'Right', SPACE,
        key('←', 'Left arrow'), '/',
        key('Shift'),
        '+',
        key('Tab'),
      ],
    },
  ];
  for (const line of controlLines) {
    const item = document.createElement('li');
    if (line.className) item.classList.add(line.className);
    const label = document.createElement('span');
    label.className = 'start-label';
    label.textContent = line.label;
    const keys = document.createElement('span');
    keys.className = 'start-keys';
    fillLine(keys, line.keys, line.splitRight);
    item.append(label);
    if (line.mobileLabel) {
      const mobileLabel = document.createElement('span');
      mobileLabel.className = 'start-label-mobile';
      mobileLabel.textContent = line.mobileLabel;
      item.append(mobileLabel);
    }
    if (line.mobileKeys) {
      const mobileKeys = document.createElement('span');
      mobileKeys.className = 'start-keys-mobile';
      mobileKeys.textContent = line.mobileKeys;
      item.append(mobileKeys);
    }
    item.append(keys);
    controls.append(item);
  }

  const tierClass: Record<string, string> = {
    Surge: 'start-surge',
    Super: 'start-super',
  };
  
  const tierPattern = /(Surge|Super)/;
  
  function appendWithTiers(parent: HTMLElement, text: string) {
    for (const part of text.split(tierPattern)) {
      if (!part) continue;
      const cls = tierClass[part];
      if (cls) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = part;
        parent.append(span);
      } else {
        parent.append(part);
      }
    }
  }
  
  const rules = document.createElement('ul');
  rules.className = 'start-rules';
  
  const lines = [
    'Clear the Word Bank list or level to earn a Surge.',
    'Surge: Longer words, harder hits. Clear list, earn a Super.',
    'Super: Surge words that hit every block.',
  ];
  
  for (const line of lines) {
    const item = document.createElement('li');
    appendWithTiers(item, line);
    rules.append(item);
  }

  const goBack = document.createElement('button');
  goBack.type = 'button';
  goBack.className = 'start-go-back';
  goBack.textContent = '↶';
  goBack.title = 'Go Back';
  goBack.setAttribute('aria-label', 'Go back to Game Over');
  goBack.hidden = true;

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'start-game';
  start.textContent = 'Start Game';

  let resumeMode = false;
  let transitioning = false;
  let exitTimer = 0;
  const finishExit = () => {
    if (!transitioning) return;
    transitioning = false;
    if (exitTimer) window.clearTimeout(exitTimer);
    exitTimer = 0;
    screen.hidden = true;
    screen.classList.remove('is-fading-out');
    instructionsVisible = false;
  };

  screen.addEventListener('transitionend', (event) => {
    if (event.target === screen && event.propertyName === 'opacity') finishExit();
  });

  const dismissToGameOver = () => {
    if (screen.hidden || transitioning) return;
    transitioning = true;
    instructionsVisible = false;
    screen.classList.add('is-fading-out');
    window.removeEventListener('keydown', onKey, true);
    playSound(navigateSound);
    onGoBack();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exitTimer = window.setTimeout(finishExit, reducedMotion ? 0 : 300);
  };

  const begin = () => {
    if (screen.hidden || transitioning) return;
    transitioning = true;
    instructionsVisible = false;
    screen.classList.add('is-fading-out');
    window.removeEventListener('keydown', onKey, true);
    playSound(startSound);
    if (resumeMode) onResume();
    else {
      started = true;
      onBegin();
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exitTimer = window.setTimeout(finishExit, reducedMotion ? 0 : 300);
  };

  const onKey = (event: KeyboardEvent) => {
    if (screen.hidden || !(event.target instanceof Node) || !screen.contains(event.target)) return;
    if (event.target instanceof HTMLButtonElement && event.target !== start) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    begin();
  };

  const setDate = (day: string) => {
    const date = dateFromUtcDay(day);
    if (!date) return;
    const formatted = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
    dateText.textContent = formatted;
    replayIcon.hidden = day === utcDay();
    dateLabel.setAttribute('aria-label', `${replayIcon.hidden ? '' : 'Replay '}${formatted}`);
  };

  const show = (resume = false, gameOver = false) => {
    if (exitTimer) window.clearTimeout(exitTimer);
    transitioning = false;
    resumeMode = resume;
    instructionsVisible = true;
    goBack.hidden = !gameOver;
    start.textContent = resume ? 'Resume Game' : 'Start Game';
    start.disabled = false;
    screen.classList.remove('is-fading-out');
    screen.hidden = false;
    screen.classList.add('is-fading-in');
    void screen.offsetWidth;
    window.requestAnimationFrame(() => screen.classList.remove('is-fading-in'));
    window.addEventListener('keydown', onKey, true);
    if (gameOver) goBack.focus();
    else start.focus();
  };

  goBack.addEventListener('click', dismissToGameOver);
  start.addEventListener('click', begin);
  window.addEventListener('keydown', onKey, true);
  pinToCursor(goBack);
  pinToCursor(start);

  setDate(utcDay());
  panel.append(title, tagline, recommendation, controls, rules, goBack, start);
  screen.append(dateLabel, panel);
  root.append(screen);
  start.focus();
  return { begin, show, setDate };
}

function fillLine(item: HTMLElement, pieces: readonly Piece[], splitRight = false): void {
  let rightGroup: HTMLElement | undefined;
  for (const piece of pieces) {
    if (splitRight && piece === 'Right' && !rightGroup) {
      rightGroup = document.createElement('span');
      rightGroup.className = 'start-keys-right';
      item.append(rightGroup);
    }
    const destination = rightGroup ?? item;
    if (typeof piece === 'string') {
      destination.append(piece);
      continue;
    }
    const cap = document.createElement('kbd');
    cap.textContent = piece.key;
    cap.setAttribute('aria-label', piece.name);
    if (piece.wide) cap.classList.add('is-wide');
    destination.append(cap);
  }
}
