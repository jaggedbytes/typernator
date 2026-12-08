let soundEnabled = true;
const activeSounds = new Set<HTMLAudioElement>();

export function primeSound(source: string): void {
  const audio = new Audio(source);
  audio.preload = 'auto';
  audio.load();
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (enabled) return;
  for (const audio of activeSounds) {
    audio.pause();
    audio.currentTime = 0;
  }
  activeSounds.clear();
}

export function playSound(source: string): void {
  if (!soundEnabled) return;
  const audio = new Audio(source);
  activeSounds.add(audio);
  const release = () => activeSounds.delete(audio);
  audio.addEventListener('ended', release, { once: true });
  audio.addEventListener('error', release, { once: true });
  void audio.play().catch(release);
}
