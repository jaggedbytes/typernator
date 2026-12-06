import type { PlayStore } from '../../shared/play/session';
import { beginPlayed } from './played';
import { beginWpm, currentWpm, freezeWpm, pauseWpm, resumeWpm, subscribeWpm } from './wpm';

export function mountHud(root: HTMLElement, store: PlayStore): void {
  let shown = '';
  let sawOver = false;

  const render = () => {
    const snapshot = store.get();
    if (snapshot.status === 'over') {
      freezeWpm();
      sawOver = true;
    } else if (sawOver && snapshot.status === 'play') {
      sawOver = false;
      beginWpm();
      beginPlayed();
    } else if (snapshot.status === 'bonus') {
      pauseWpm();
    } else if (snapshot.status === 'play') {
      resumeWpm();
    }
    const labels = [`Level ${snapshot.wave}`, `Score ${snapshot.score}`, `WPM ${currentWpm()}`];
    const next = labels.join('\n');
    if (next === shown) return;
    shown = next;
    root.replaceChildren();
    for (const label of labels) {
      const item = document.createElement('span');
      item.textContent = label;
      root.append(item);
    }
  };

  store.subscribe(render);
  subscribeWpm(render);
  window.setInterval(render, 1000);
  render();
}
