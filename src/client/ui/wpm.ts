let words = 0;
let startedAt = 0;
let frozenAt = 0;
let pausedAt = 0;
let pausedMs = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Words entered divided by minutes elapsed, rounded to a whole number. */
export function wordsPerMinute(wordsEntered: number, elapsedMs: number): number {
  if (wordsEntered <= 0 || elapsedMs <= 0) return 0;
  return Math.round((wordsEntered * 60000) / elapsedMs);
}

/** Start a fresh count from this moment. */
export function beginWpm(now = performance.now()): void {
  words = 0;
  startedAt = now;
  frozenAt = 0;
  pausedAt = 0;
  pausedMs = 0;
  emit();
}

/** A bank word was entered. */
export function noteWordEntered(now = performance.now()): void {
  if (startedAt === 0) startedAt = now;
  words += 1;
  emit();
}

/** Hold the rate still, so the game-over screen does not watch it fall. */
export function freezeWpm(now = performance.now()): void {
  if (startedAt === 0 || frozenAt !== 0) return;
  frozenAt = now;
  emit();
}

/** Leave the ready pause out of the minutes. */
export function pauseWpm(now = performance.now()): void {
  if (startedAt === 0 || pausedAt !== 0 || frozenAt !== 0) return;
  pausedAt = now;
  emit();
}

/** Count minutes again once the next level starts. */
export function resumeWpm(now = performance.now()): void {
  if (pausedAt === 0 || frozenAt !== 0) return;
  pausedMs += Math.max(0, now - pausedAt);
  pausedAt = 0;
  emit();
}

function elapsedMs(now: number): number {
  const end = frozenAt || now;
  const openPause = pausedAt === 0 ? 0 : Math.max(0, end - pausedAt);
  return Math.max(0, end - startedAt - pausedMs - openPause);
}

export function currentWpm(now = performance.now()): number {
  if (startedAt === 0) return 0;
  return wordsPerMinute(words, elapsedMs(now));
}

export function subscribeWpm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
