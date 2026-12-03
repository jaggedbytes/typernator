import type { PlayStore } from '../../shared/play/session';
import { lengthForKey, LETTER_LENGTHS } from '../../shared/words/pick-bank';

export function mountWordBank(root: HTMLElement, store: PlayStore): void {
  root.replaceChildren();

  const status = document.createElement('p');
  status.className = 'word-bank-status';

  const buffer = document.createElement('p');
  buffer.className = 'word-bank-buffer';
  buffer.setAttribute('aria-live', 'polite');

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

  const hint = document.createElement('p');
  hint.className = 'word-bank-hint';
  hint.textContent = '1 is 3 letters, 0 is 12. Left and right step.';

  const list = document.createElement('div');
  list.className = 'word-bank-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Word bank');

  root.append(status, lengthControl, buffer, list, hint);

  const render = () => {
    const snapshot = store.get();
    const target = snapshot.blocks.at(-1);
    status.textContent = target
      ? `Wave ${snapshot.wave} · score ${snapshot.score} · block ${target.hp}`
      : `Wave ${snapshot.wave} · score ${snapshot.score}`;

    const shortest = LETTER_LENGTHS[0] ?? snapshot.letterLength;
    const longest = LETTER_LENGTHS.at(-1) ?? snapshot.letterLength;
    lengthLabel.textContent = `${snapshot.letterLength} letters`;
    shorter.disabled = snapshot.letterLength <= shortest;
    longer.disabled = snapshot.letterLength >= longest;

    buffer.textContent = snapshot.buffer || 'Type a word';
    buffer.classList.toggle('is-empty', snapshot.buffer.length === 0);
    hint.textContent = snapshot.lastShot
      ? `${snapshot.lastShot} hit for ${snapshot.lastShot.length}`
      : '1 is 3 letters, 0 is 12. Left and right step.';

    list.replaceChildren();
    for (const word of snapshot.bank) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'word-chip';
      chip.textContent = word;
      chip.title = `${word.length} letters`;
      const matching = snapshot.buffer.length > 0 && word.startsWith(snapshot.buffer);
      chip.classList.toggle('is-match', matching);
      chip.classList.toggle('is-exact', word === snapshot.buffer);
      chip.addEventListener('click', () => {
        store.fire(word);
      });
      list.append(chip);
    }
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
