import type { PlayStore } from '../../shared/play/session';

export function mountWordBank(root: HTMLElement, store: PlayStore): void {
  root.replaceChildren();

  const status = document.createElement('p');
  status.className = 'word-bank-status';

  const buffer = document.createElement('p');
  buffer.className = 'word-bank-buffer';
  buffer.setAttribute('aria-live', 'polite');

  const hint = document.createElement('p');
  hint.className = 'word-bank-hint';
  hint.textContent = 'Longer words hit harder.';

  const list = document.createElement('div');
  list.className = 'word-bank-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Word bank');

  root.append(status, buffer, list, hint);

  const render = () => {
    const snapshot = store.get();
    const target = snapshot.blocks.at(-1);
    status.textContent = target
      ? `Wave ${snapshot.wave} · score ${snapshot.score} · block ${target.hp}`
      : `Wave ${snapshot.wave} · score ${snapshot.score}`;

    buffer.textContent = snapshot.buffer || 'Type a word';
    buffer.classList.toggle('is-empty', snapshot.buffer.length === 0);
    hint.textContent = snapshot.lastShot
      ? `${snapshot.lastShot} hit for ${snapshot.lastShot.length}`
      : 'Longer words hit harder.';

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
