import { readySeconds, type PlaySnapshot } from '../../shared/play/session';

const TEXT_SCALE = 0.92;

let band: HTMLElement | null = null;
let text: HTMLElement | null = null;

export function mountVictoryWord(host: HTMLElement): void {
  band = document.createElement('div');
  band.className = 'victory-word';
  band.hidden = true;
  text = document.createElement('span');
  text.className = 'victory-word-text';
  text.setAttribute('aria-hidden', 'true');
  band.append(text);
  host.append(band);
}

function layoutWord(word: string): { screen: number; wordWidth: number } | null {
  if (!band || !text) return null;
  const hud = document.getElementById('hud');
  band.style.top = `${hud?.offsetHeight ?? 0}px`;
  band.hidden = false;
  if (text.textContent !== word) text.textContent = word;
  const height = band.clientHeight;
  if (height <= 0) return null;
  const app = document.getElementById('app');
  const scale = Number.parseFloat(
    app ? getComputedStyle(app).getPropertyValue('--game-element-scale') : '1'
  ) || 1;
  const mobile = window.matchMedia('(min-width: 320px) and (max-width: 480px)').matches;
  const fontScale = mobile ? 1 : TEXT_SCALE * scale;
  text.style.fontSize = `${height * fontScale}px`;
  return { screen: band.clientWidth, wordWidth: text.offsetWidth };
}

/** Seconds a word needs to cross at the same speed as a 3-letter word. */
export function measureReadySeconds(word: string): number {
  const laid = layoutWord(word);
  if (!laid) return readySeconds(0, 0, word.length);
  return readySeconds(laid.screen, laid.wordWidth, word.length);
}

/** Slide the killing word across the playfield for the whole ready countdown. */
export function paintVictoryWord(snapshot: PlaySnapshot): void {
  if (!band || !text) return;
  const word = snapshot.lastShot;
  const running = snapshot.status === 'bonus' && word.length > 0;
  if (!running) {
    band.hidden = true;
    return;
  }
  const laid = layoutWord(word);
  if (!laid || laid.wordWidth <= 0) return;
  const max = snapshot.bonusMax > 0 ? snapshot.bonusMax : readySeconds(laid.screen, laid.wordWidth, word.length);
  const progress = 1 - Math.min(1, Math.max(0, snapshot.bonus / max));
  const x = laid.screen - progress * (laid.screen + laid.wordWidth);
  text.style.transform = `translate3d(${x}px, 0, 0)`;
}
