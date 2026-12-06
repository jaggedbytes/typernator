import startSound from '../assets/start.wav';
import { beginFaults } from './faults';
import { pinToCursor } from './pin-cursor';
import { beginPlayed } from './played';
import { playSound, primeSound } from './sound';
import { beginWpm } from './wpm';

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

export function mountStartScreen(root: HTMLElement): void {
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
  tagline.textContent = 'Submit words, destroy blocks.';

  const controls = document.createElement('ul');
  controls.className = 'start-controls';
  const controlLines: { label: string; keys: Piece[] }[] = [
    {
      label: 'Target Block:',
      keys: [
        key('←', 'Left arrow'),
        ' / ',
        key('Tab'),
        ', ',
        key('→', 'Right arrow'),
        ' / ',
        key('Shift'),
        '+',
        key('Tab'),
      ],
    },
    {
      label: 'Submit Word:',
      keys: [key('Space', 'Space', true), ' / ', key('Enter')],
    },
    {
      label: 'Switch Modes:',
      keys: [key('<', 'Less than'), ' / ', key(',', 'Comma'), ', ', key('>', 'Greater than'), ' / ', key('.', 'Period')],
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

  const rules = document.createElement('ul');
  rules.className = 'start-rules';
  const lines: { lead: string; rest: string }[] = [
    { lead: '', rest: 'Clear the Word Bank list or level to earn a Surge.' },
    { lead: 'Surge', rest: 'Longer words, harder hits. Clear list, earn a Super.' },
    { lead: 'Super', rest: 'Surge words that hit every block.' },
  ];
  for (const line of lines) {
    const item = document.createElement('li');
    if (line.lead) {
      const name = document.createElement('span');
      name.className = line.lead === 'Super' ? 'start-super' : 'start-surge';
      name.textContent = `${line.lead}: `;
      item.append(name);
    }
    item.append(line.rest);
    rules.append(item);
  }

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'start-game';
  start.textContent = 'Start game';

  const begin = () => {
    if (started) return;
    started = true;
    playSound(startSound);
    beginWpm();
    beginPlayed();
    beginFaults();
    screen.hidden = true;
    window.removeEventListener('keydown', onKey, true);
  };

  const onKey = (event: KeyboardEvent) => {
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
