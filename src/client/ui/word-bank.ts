import type { PlayStore } from '../../shared/play/session';
import { lengthForKey, LETTER_LENGTHS } from '../../shared/words/pick-bank';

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

    list.replaceChildren();
    for (const word of snapshot.bank) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'word-chip';
      chip.title = `${word.length} letters`;
      const matching = snapshot.buffer.length > 0 && word.startsWith(snapshot.buffer);
      chip.classList.toggle('is-match', matching);
      if (matching) {
        const prefix = document.createElement('span');
        prefix.className = 'typed';
        prefix.textContent = word.slice(0, snapshot.buffer.length);
        chip.append(prefix, document.createTextNode(word.slice(snapshot.buffer.length)));
      } else {
        chip.textContent = word;
      }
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
    if (event.key === ' ') {
      event.preventDefault();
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
