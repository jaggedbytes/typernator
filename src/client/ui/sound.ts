let soundEnabled = true;
const activeSounds = new Set<HTMLAudioElement>();
const soundPools = new Map<string, HTMLAudioElement[]>();
const reportedFailures = new Set<string>();
const MAX_VOICES_PER_SOUND = 4;

function createAudio(source: string): HTMLAudioElement {
  const audio = new Audio(source);
  audio.preload = 'auto';
  const release = () => activeSounds.delete(audio);
  audio.addEventListener('ended', release);
  audio.addEventListener('error', release);
  audio.load();
  return audio;
}

function getSoundPool(source: string): HTMLAudioElement[] {
  let pool = soundPools.get(source);
  if (!pool) {
    pool = [createAudio(source)];
    soundPools.set(source, pool);
  }
  return pool;
}

export function primeSound(source: string): void {
  getSoundPool(source);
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
  const pool = getSoundPool(source);
  let audio = pool.find((player) => player.paused || player.ended);
  if (!audio && pool.length < MAX_VOICES_PER_SOUND) {
    audio = createAudio(source);
    pool.push(audio);
  }
  if (!audio) audio = pool[0];
  if (!audio) return;

  if (!audio.paused) audio.pause();
  if (audio.readyState > 0) audio.currentTime = 0;
  activeSounds.add(audio);
  void audio.play().catch((error: unknown) => {
    activeSounds.delete(audio);
    const name = error instanceof Error ? error.name : '';
    if (!soundEnabled || name === 'AbortError' || reportedFailures.has(source)) return;
    reportedFailures.add(source);
    console.warn('Sound playback failed:', source, error);
  });
}
