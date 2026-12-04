export function primeSound(source: string): void {
  const audio = new Audio(source);
  audio.preload = 'auto';
  audio.load();
}

export function playSound(source: string): void {
  const audio = new Audio(source);
  void audio.play().catch(() => undefined);
}
