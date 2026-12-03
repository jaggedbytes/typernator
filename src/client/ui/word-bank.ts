import type { PlayStore } from '../../shared/play/session';
import { lengthForKey, LETTER_LENGTHS } from '../../shared/words/pick-bank';
import { activeBlockCenter } from './aim';

const MORPH_MS = 260;
const FLIGHT_MS = 460;
const SLIDE_MS = 300;
const FLY_MS = 420;

export function mountWordBank(root: HTMLElement, store: PlayStore): void {
  root.replaceChildren();

  const list = document.createElement('div');
  list.className = 'word-bank-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Word bank');

  const input = document.createElement('p');
  input.className = 'word-input';
  input.setAttribute('aria-live', 'polite');

  const lengthControl = document.createElement('div');
  lengthControl.className = 'word-bank-length';

  const shorter = document.createElement('button');
  shorter.type = 'button';
  shorter.className = 'length-step';
  shorter.textContent = '←';
  shorter.setAttribute('aria-label', 'Shorter words');
  shorter.addEventListener('click', () => {
    store.changeLength(-1);
  });

  const lengthLabel = document.createElement('span');
  lengthLabel.className = 'length-label';

  const longer = document.createElement('button');
  longer.type = 'button';
  longer.className = 'length-step';
  longer.textContent = '→';
  longer.setAttribute('aria-label', 'Longer words');
  longer.addEventListener('click', () => {
    store.changeLength(1);
  });

  lengthControl.append(shorter, lengthLabel, longer);
  root.append(list, input, lengthControl);

  const launch = (chip: HTMLElement, word: string) => {
    if (chip.dataset.sent === 'true' || !store.get().bank.includes(word)) return;
    chip.dataset.sent = 'true';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      store.fire(word);
      return;
    }
    const shot = createShot(chip);
    store.send(word);
    void animateShot(shot)
      .catch(() => undefined)
      .then(() => {
        store.land(word);
      });
  };

  const render = () => {
    const snapshot = store.get();
    const shortest = LETTER_LENGTHS[0] ?? snapshot.letterLength;
    const longest = LETTER_LENGTHS.at(-1) ?? snapshot.letterLength;
    lengthLabel.textContent = `${snapshot.letterLength} letters`;
    shorter.disabled = snapshot.letterLength <= shortest;
    longer.disabled = snapshot.letterLength >= longest;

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
    input.setAttribute('aria-label', snapshot.buffer ? `Typed ${snapshot.buffer}` : 'Type a word');

    const previous = new Map(
      [...list.querySelectorAll('.word-chip')].map((node) => [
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
    if (!rebuilt || previous.size === 0 || !motionOk()) return;
    const fresh = snapshot.bank.some((word) => !previous.has(word));
    if (fresh) flyIn(list);
    else slideBank(list, previous);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      store.changeLength(-1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      store.changeLength(1);
      return;
    }
    const keyedLength = lengthForKey(event.key);
    if (keyedLength !== undefined) {
      event.preventDefault();
      store.setLength(keyedLength);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      const word = store.get().buffer;
      const chip = [...list.querySelectorAll('.word-chip')].find((node) => node.dataset.word === word);
      if (chip instanceof HTMLElement && store.get().bank.includes(word)) {
        launch(chip, word);
        return;
      }
      store.submit();
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      store.backspace();
      return;
    }
    if (/^[a-zA-Z]$/.test(event.key)) {
      event.preventDefault();
      store.typeLetter(event.key.toLowerCase());
    }
  };

  window.addEventListener('keydown', onKeyDown);
  store.subscribe(render);
  render();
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
  if (!matching) {
    chip.textContent = word;
    return;
  }
  const prefix = document.createElement('span');
  prefix.className = 'typed';
  prefix.textContent = word.slice(0, buffer.length);
  chip.append(prefix, document.createTextNode(word.slice(buffer.length)));
}

function createShot(chip: HTMLElement): HTMLElement {
  const rect = chip.getBoundingClientRect();
  const shot = chip.cloneNode(true);
  if (!(shot instanceof HTMLElement)) return chip;
  shot.classList.add('word-shot');
  shot.style.backgroundImage = 'none';
  shot.style.backgroundColor = 'transparent';
  shot.style.border = '1px solid #3ddc84';
  shot.style.left = `${rect.left}px`;
  shot.style.top = `${rect.top}px`;
  shot.style.width = `${rect.width}px`;
  shot.style.height = `${rect.height}px`;
  document.body.append(shot);
  return shot;
}

function motionOk(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

async function animateShot(shot: HTMLElement): Promise<void> {
  const rect = shot.getBoundingClientRect();
  for (const child of shot.querySelectorAll('.typed')) {
    if (!(child instanceof HTMLElement)) continue;
    void child.animate([{ color: getComputedStyle(child).color }, { color: 'transparent' }], {
      duration: MORPH_MS,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
  }

  const diameter = rect.height;
  const left = rect.left + (rect.width - diameter) / 2;
  try {
    await shot.animate(
      [
        {
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          borderRadius: '999px',
          backgroundColor: 'transparent',
          borderColor: '#3ddc84',
          color: '#ffffff',
        },
        {
          left: `${left}px`,
          top: `${rect.top}px`,
          width: `${diameter}px`,
          height: `${diameter}px`,
          borderRadius: '50%',
          backgroundColor: '#3ddc84',
          borderColor: '#3ddc84',
          color: 'transparent',
        },
      ],
      { duration: MORPH_MS, easing: 'ease-in-out', fill: 'forwards' }
    ).finished;
    await flyToBlock(shot);
  } finally {
    shot.remove();
  }
}

function flyToBlock(shot: HTMLElement): Promise<void> {
  const start = shot.getBoundingClientRect();
  const target = activeBlockCenter() ?? centerOf(document.getElementById('game-container'));
  const dx = target.x - (start.left + start.width / 2);
  const dy = target.y - (start.top + start.height / 2);
  return shot
    .animate(
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(0.72)` },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(0.4, 0, 0.9, 0.45)', fill: 'forwards' }
    )
    .finished.then(() => undefined);
}

function centerOf(node: HTMLElement | null): { x: number; y: number } {
  if (!node) return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  const bounds = node.getBoundingClientRect();
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
}
