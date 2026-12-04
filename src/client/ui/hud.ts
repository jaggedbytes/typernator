import type { PlayStore } from '../../shared/play/session';

export function mountHud(root: HTMLElement, store: PlayStore): void {
  const render = () => {
    const snapshot = store.get();
    const aimed = snapshot.blocks[snapshot.aim];
    const living = aimed && !aimed.doomed ? aimed : snapshot.blocks.find((block) => !block.doomed);
    const target = living ?? aimed ?? snapshot.blocks[0];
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
