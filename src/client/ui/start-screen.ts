import startSound from '../assets/start.wav';

import { pinToCursor } from './pin-cursor';

import { playSound, primeSound } from './sound';


primeSound(startSound);

let started = false;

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

export function mountStartScreen(root: HTMLElement, onBegin: () => void): () => void {
  const screen = document.createElement('div');
  screen.className = 'start-screen';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-labelledby', 'start-title');

  const panel = document.createElement('div');
  panel.className = 'start-panel';

  const title = document.createElement('h1');
  title.id = 'start-title';
  title.textContent = 'Typernator';

  const tagline = document.createElement('p');
  tagline.className = 'start-tagline';
  tagline.textContent = 'Type words, destroy blocks.';

  const controls = document.createElement('ul');
  controls.className = 'start-controls';
  const SPACE = '\u2001'
  const controlLines: { label: string; keys: Piece[] }[] = [
    {
      label: 'Target Block:',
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
    {
      label: 'Submit Word:',
      keys: [
        key('Space', 'Space', true), '/',
        key('Enter')
      ],
    },
    {
      label: 'Switch Modes:',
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
  ];
  for (const line of controlLines) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'start-label';
    label.textContent = line.label;
    const keys = document.createElement('span');
    keys.className = 'start-keys';
    fillLine(keys, line.keys);
    item.append(label, keys);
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

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'start-game';
  start.textContent = 'Start game';

  const begin = () => {
    if (!started) {
      started = true;
      screen.hidden = true;
      window.removeEventListener('keydown', onKey, true);
    }
    playSound(startSound);
    onBegin();
  };

  const onKey = (event: KeyboardEvent) => {
    if (!(event.target instanceof Node) || !screen.contains(event.target)) return;
    if (event.target instanceof HTMLButtonElement && event.target !== start) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    begin();
  };

  start.addEventListener('click', begin);
  window.addEventListener('keydown', onKey, true);
  pinToCursor(start);

  panel.append(title, tagline, controls, rules, start);
  screen.append(panel);
  root.append(screen);
  start.focus();
  return begin;
}

function fillLine(item: HTMLElement, pieces: readonly Piece[]): void {
  for (const piece of pieces) {
    if (typeof piece === 'string') {
      item.append(piece);
      continue;
    }
    const cap = document.createElement('kbd');
    cap.textContent = piece.key;
    cap.setAttribute('aria-label', piece.name);
    if (piece.wide) cap.classList.add('is-wide');
    item.append(cap);
  }
}
