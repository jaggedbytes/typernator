type Aim = {
  cx: number;
  cy: number;
  gameWidth: number;
  gameHeight: number;
};

let aim: Aim | null = null;

export function setActiveBlockAim(next: Aim | null): void {
  aim = next;
}

export function activeBlockCenter(): { x: number; y: number } | null {
  const canvas = document.querySelector('#game-container canvas');
  if (!aim || !(canvas instanceof HTMLCanvasElement)) return null;
  if (aim.gameWidth === 0 || aim.gameHeight === 0) return null;
  const bounds = canvas.getBoundingClientRect();
  return {
    x: bounds.left + (aim.cx / aim.gameWidth) * bounds.width,
    y: bounds.top + (aim.cy / aim.gameHeight) * bounds.height,
  };
}
