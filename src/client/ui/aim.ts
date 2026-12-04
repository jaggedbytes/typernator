export type Aim = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  gameWidth: number;
  gameHeight: number;
};

export type MissileHit = {
  x: number;
  y: number;
  blockId: number | null;
  dx: number;
  dy: number;
};

type Point = {
  x: number;
  y: number;
};

type TrackedBottom = Point & {
  vy: number;
  cruise: number;
  t: number;
};

type Halt = {
  y: number;
  resumeAt: number;
};

let aim: Aim | null = null;
const bottoms = new Map<number, TrackedBottom>();
const halts = new Map<number, Halt>();
const hitListeners = new Set<(hit: MissileHit) => void>();

export function setActiveBlockAim(next: Aim | null): void {
  aim = next;
}

export function rememberBlockBottom(
  id: number,
  gameX: number,
  gameY: number,
  gameWidth: number,
  gameHeight: number
): void {
  const mapped = toScreen(gameX, gameY, gameWidth, gameHeight);
  if (!mapped) return;
  const previous = bottoms.get(id);
  const now = performance.now();
  let vy = previous?.vy ?? 0;
  let cruise = previous?.cruise ?? 0;
  if (previous && mapped.y < previous.y - 20) halts.delete(id);
  if (previous) {
    const dt = (now - previous.t) / 1000;
    if (dt > 0.001 && dt < 0.25) {
      const sample = (mapped.y - previous.y) / dt;
      vy = sample > 1 ? sample : 0;
      if (sample > 1) cruise = sample;
    }
  }
  bottoms.set(id, { x: mapped.x, y: mapped.y, vy, cruise, t: now });
}

export function blockBottom(id: number, leadSeconds = 0): Point | null {
  const bottom = bottoms.get(id);
  if (!bottom) return null;
  return {
    x: bottom.x,
    y: Math.min(canvasBottom(), bottom.y + bottom.vy * leadSeconds),
  };
}

export function aimBlockBottom(id: number, leadSeconds: number, holdSeconds: number): Point | null {
  const bottom = bottoms.get(id);
  if (!bottom) return null;
  const now = performance.now();
  const arrival = now + leadSeconds * 1000;
  const halt = halts.get(id);
  const resumeAt = arrival + holdSeconds * 1000;
  if (halt && arrival <= halt.resumeAt) {
    halts.set(id, { y: halt.y, resumeAt: Math.max(halt.resumeAt, resumeAt) });
    return { x: bottom.x, y: Math.min(canvasBottom(), halt.y) };
  }
  const resumed = halt && now < halt.resumeAt ? (arrival - halt.resumeAt) / 1000 : 0;
  const fromY = halt && now < halt.resumeAt ? halt.y : bottom.y;
  const speed = halt && now < halt.resumeAt ? bottom.cruise : bottom.vy;
  const landed = Math.min(canvasBottom(), fromY + speed * (halt && now < halt.resumeAt ? resumed : leadSeconds));
  halts.set(id, { y: landed, resumeAt });
  return { x: bottom.x, y: landed };
}

export function clearShotHalts(): void {
  halts.clear();
}

function canvasBottom(): number {
  const canvas = document.querySelector('#game-container canvas');
  return canvas instanceof HTMLCanvasElement ? canvas.getBoundingClientRect().bottom : Number.POSITIVE_INFINITY;
}

export function emitMissileHit(hit: MissileHit): void {
  for (const listener of hitListeners) listener(hit);
}

export function onMissileHit(listener: (hit: MissileHit) => void): () => void {
  hitListeners.add(listener);
  return () => {
    hitListeners.delete(listener);
  };
}

export function activeBlockTarget(): { x: number; y: number; bottom: number; width: number } | null {
  if (!aim) return null;
  const origin = toScreen(aim.cx, aim.cy, aim.gameWidth, aim.gameHeight);
  const foot = toScreen(aim.cx, aim.cy + aim.height / 2, aim.gameWidth, aim.gameHeight);
  if (!origin || !foot) return null;
  const canvas = document.querySelector('#game-container canvas');
  if (!(canvas instanceof HTMLCanvasElement) || aim.gameWidth === 0) return null;
  const bounds = canvas.getBoundingClientRect();
  return {
    x: origin.x,
    y: origin.y,
    bottom: foot.y,
    width: (aim.width / aim.gameWidth) * bounds.width,
  };
}

function toScreen(gameX: number, gameY: number, gameWidth: number, gameHeight: number): Point | null {
  const canvas = document.querySelector('#game-container canvas');
  if (!(canvas instanceof HTMLCanvasElement) || gameWidth === 0 || gameHeight === 0) return null;
  const bounds = canvas.getBoundingClientRect();
  return {
    x: bounds.left + (gameX / gameWidth) * bounds.width,
    y: bounds.top + (gameY / gameHeight) * bounds.height,
  };
}
