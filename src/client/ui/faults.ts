let faults = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Start a fresh count for a new run. */
export function beginFaults(): void {
  faults = 0;
  emit();
}

/** A keystroke was rejected. */
export function noteFault(): void {
  faults += 1;
  emit();
}

/** Each fault takes one point off the score, and the total never goes below zero. */
export function totalScore(score: number, faultCount: number): number {
  return Math.max(0, score - faultCount);
}

export function currentFaults(): number {
  return faults;
}

export function subscribeFaults(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
