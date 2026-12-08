let words = 0;
let startedAt = 0;
let frozenAt = 0;
let pausedAt = 0;
let pausedMs = 0;
const listeners = new Set<() => void>();
const pauseReasons = new Set<'level' | 'archive' | 'leaderboard' | 'instructions'>();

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
  pauseReasons.clear();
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
export function pauseWpm(reason: 'level' | 'archive' | 'leaderboard' | 'instructions' = 'level', now = performance.now()): void {
  if (startedAt === 0 || frozenAt !== 0 || pauseReasons.has(reason)) return;
  pauseReasons.add(reason);
  if (pausedAt === 0) pausedAt = now;
  emit();
}

/** Count minutes again once all pause reasons have cleared. */
export function resumeWpm(reason: 'level' | 'archive' | 'leaderboard' | 'instructions' = 'level', now = performance.now()): void {
  if (!pauseReasons.delete(reason) || pausedAt === 0 || frozenAt !== 0 || pauseReasons.size > 0) return;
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

export function currentElapsedMs(now = performance.now()): number {
  if (startedAt === 0) return 0;
  return Math.round(elapsedMs(now));
}

export function subscribeWpm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
