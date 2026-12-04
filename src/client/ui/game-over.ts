import type { PlayStore } from '../../shared/play/session';

export function mountGameOver(root: HTMLElement, store: PlayStore): void {
  const screen = document.createElement('div');
  screen.className = 'game-over';
  screen.hidden = true;

  const title = document.createElement('h1');
  title.textContent = 'Game over';

  const summary = document.createElement('p');

  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'game-over-restart';
  again.textContent = 'Play again';
  again.addEventListener('click', () => {
    store.restart();
  });

  screen.append(title, summary, again);
  root.append(screen);

  let shown = false;
  const render = () => {
    const snapshot = store.get();
    const over = snapshot.status === 'over';
    screen.hidden = !over;
    summary.textContent = `Level ${snapshot.wave} · Score ${snapshot.score}`;
    if (over && !shown) again.focus();
    shown = over;
  };

  store.subscribe(render);
  render();
}
