import type { PlaySnapshot, PlayStore } from '../../shared/play/session';
import { beginFaults, currentFaults, subscribeFaults } from './faults';
import { beginPlayed } from './played';
import { beginWpm, currentWpm, freezeWpm, pauseWpm, resumeWpm, subscribeWpm } from './wpm';

export function mountHud(root: HTMLElement, store: PlayStore, getAttemptNumber: () => number | null): void {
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
      beginFaults();
    } else if (levelSettled(snapshot)) {
      pauseWpm();
    } else if (snapshot.status === 'play') {
      resumeWpm();
    }
    const compact = window.matchMedia('(min-width: 320px) and (max-width: 600px)').matches;
    const attemptNumber = getAttemptNumber();
    const labels = [
      `${compact ? 'LV' : 'Level'} ${snapshot.wave}`,
      `${compact ? 'AT' : 'Attempt'} #${attemptNumber ?? '…'}`,
      `${compact ? 'SC' : 'Score'} ${snapshot.score}`,
      `Fault ${currentFaults()}`,
      `WPM ${currentWpm()}`,
    ];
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
  window.addEventListener('resize', render);
  subscribeWpm(render);
  subscribeFaults(render);
  window.addEventListener('daily-attempt-recorded', render);
  window.setInterval(render, 1000);
  render();
}

/** The clearing word is in, or the ready pause has started. Both stay off the clock. */
function levelSettled(snapshot: PlaySnapshot): boolean {
  if (snapshot.status === 'bonus') return true;
  return snapshot.status === 'play' && snapshot.bankHp > 0 && snapshot.blocks.every((block) => block.doomed);
}
