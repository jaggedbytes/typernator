import type { PlaySnapshot, PlayStore } from '../../shared/play/session';
import { rarityMultiplier } from '../../shared/words/rarity';
import startSound from '../assets/start.wav';
import { currentFaults, totalScore } from './faults';
import { pinToCursor } from './pin-cursor';
import { highestScoredPlayed, longestPlayed, playedWords, type PlayedWord } from './played';
import { playSound, primeSound } from './sound';
import { currentElapsedMs, currentWpm } from './wpm';

primeSound(startSound);

export function mountGameOver(
  root: HTMLElement,
  store: PlayStore,
  onRestart: () => void,
  onComplete: (snapshot: PlaySnapshot) => void,
  getAttemptNumber: () => number | null
): void {
  const screen = document.createElement('div');
  screen.className = 'game-over';
  screen.hidden = true;

  const content = document.createElement('div');
  content.className = 'game-over-content';

  const title = document.createElement('h1');
  title.textContent = 'Game over';

  const details = document.createElement('div');
  details.className = 'game-over-details';

  const summary = document.createElement('p');
  const highlights = document.createElement('div');
  highlights.className = 'game-over-highlights';

  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'game-over-restart';
  again.textContent = 'Play again';
  again.addEventListener('click', () => {
    playSound(startSound);
    onRestart();
  });
  pinToCursor(again);

  details.append(summary, highlights);
  content.append(title, details, again);
  screen.append(content);
  root.append(screen);

  const positionDetails = () => {
    if (screen.hidden) return;
    const screenBounds = screen.getBoundingClientRect();
    const titleBounds = title.getBoundingClientRect();
    const againBounds = again.getBoundingClientRect();
    const detailsTop = titleBounds.bottom - screenBounds.top + 20;
    const detailsHeight = Math.max(0, againBounds.top - screenBounds.top - detailsTop - 16);
    content.style.setProperty('--game-over-details-top', `${detailsTop}px`);
    content.style.setProperty('--game-over-details-height', `${detailsHeight}px`);
  };

  window.addEventListener('resize', positionDetails);

  let shown = false;
  const render = () => {
    const snapshot = store.get();
    const over = snapshot.status === 'over';
    screen.hidden = !over;
    summary.textContent = `Level ${snapshot.wave}`;
    paintHighlights(highlights, snapshot.score, getAttemptNumber(), currentElapsedMs());
    if (over) {
      positionDetails();
      window.requestAnimationFrame(positionDetails);
    }
    if (over && !shown) {
      onComplete(snapshot);
      again.focus();
    }
    shown = over;
  };

  store.subscribe(render);
  window.addEventListener('daily-attempt-recorded', render);
  render();
}

function paintHighlights(
  highlights: HTMLElement,
  score: number,
  attemptNumber: number | null,
  durationMs: number
): void {
  const words = playedWords();
  const longest = longestPlayed(words);
  const best = highestScoredPlayed(words);
  const wpm = currentWpm();
  const faults = currentFaults();
  const total = totalScore(score, faults);
  const next = [
    longest ? `Longest ${longest.word} ${longest.points}` : '',
    best ? `MVP ${best.word} ${best.points} ${rarityMultiplier(best.word)}` : '',
    `Score ${score} ${faults} ${total}`,
    `Fault ${faults}`,
    `Attempt ${attemptNumber ?? '—'}`,
    `Time Played ${formatDurationMinutes(durationMs)}`,
    `Words Typed ${words.length}`,
    `Words Per Minute (WPM) ${wpm}`,
  ].join('\n');
  if (highlights.dataset.shown === next) return;
  highlights.dataset.shown = next;
  highlights.replaceChildren();
  if (longest) appendWord(highlights, 'Longest', longest, !best);
  if (best) appendWord(highlights, 'MVP', best, true);
  appendScore(highlights, score, faults, total);
  appendValue(highlights, 'Fault', String(faults), true);
  appendValue(highlights, 'Attempt', attemptNumber === null ? '—' : String(attemptNumber));
  appendValue(highlights, 'Time Played', formatDurationMinutes(durationMs));
  appendValue(highlights, 'Words Typed', String(words.length));
  appendValue(highlights, 'Words Per Minute (WPM)', String(wpm));
}

function appendWord(highlights: HTMLElement, label: string, entry: PlayedWord, split: boolean): void {
  const cells = [category(label), wordPill(entry.word), value(String(entry.points))];
  if (split) {
    for (const cell of cells) cell.classList.add('is-split');
  }
  highlights.append(...cells);
}

function appendValue(highlights: HTMLElement, label: string, text: string, fault = false): void {
  const blank = document.createElement('span');
  const name = category(label);
  const figure = value(text);
  if (fault) {
    name.classList.add('is-fault');
    figure.classList.add('is-fault');
  }
  highlights.append(name, figure, blank);
}

/** SCORE - FAULT = TOTAL, green except for the red "- FAULT". */
function appendScore(highlights: HTMLElement, score: number, faults: number, total: number): void {
  const name = category('Score');
  name.classList.add('is-score');
  const figure = value('');
  figure.classList.add('is-score');
  const lost = document.createElement('span');
  lost.className = 'is-fault';
  lost.textContent = `- ${faults}`;
  figure.append(`${score} `, lost, ` = ${total}`);
  const blank = document.createElement('span');
  highlights.append(name, figure, blank);
}

function category(label: string): HTMLElement {
  const name = document.createElement('span');
  name.className = 'game-over-label';
  name.textContent = label;
  return name;
}

function value(text: string): HTMLElement {
  const figure = document.createElement('span');
  figure.className = 'game-over-value';
  figure.textContent = text;
  return figure;
}

function wordPill(word: string): HTMLElement {
  const pill = document.createElement('span');
  pill.className = 'word-chip';
  pill.textContent = word;
  const multiplier = rarityMultiplier(word);
  if (multiplier !== 1) pill.append(rarityMark(multiplier));
  return pill;
}

function formatDurationMinutes(durationMs: number): string {
  return `${Number((durationMs / 60_000).toFixed(1))} mins`;
}

function rarityMark(multiplier: 1.5 | 2 | 3): HTMLElement {
  const mark = document.createElement('span');
  const tier = multiplier === 1.5 ? 'is-uncommon' : multiplier === 2 ? 'is-rare' : 'is-epic';
  mark.className = `rarity-badge ${tier}`;
  mark.textContent = `×${multiplier}`;
  return mark;
}
