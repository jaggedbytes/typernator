import type { PlayStore } from '../../shared/play/session';

export function mountHud(root: HTMLElement, store: PlayStore): void {
  const render = () => {
    const snapshot = store.get();
    const target = snapshot.blocks[snapshot.aim];
    const labels = [
      `Level ${snapshot.wave}`,
      `Score ${snapshot.score}`,
      snapshot.status === 'over' ? 'Game over' : target ? `Block ${target.hp}` : 'Block clear',
    ];
    root.replaceChildren();
    for (const label of labels) {
      const item = document.createElement('span');
      item.textContent = label;
      root.append(item);
    }
  };

  store.subscribe(render);
  render();
}
