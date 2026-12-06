import type { PlaySnapshot } from '../../shared/play/session';
import { GLOSSARY } from '../../shared/words/glossary';

const FADE_MS = 480;

let card: HTMLElement | null = null;
let wordLine: HTMLElement | null = null;
let posLine: HTMLElement | null = null;
let phoneticLine: HTMLElement | null = null;
let definitionLine: HTMLElement | null = null;
let exampleLine: HTMLElement | null = null;
let leaving = false;
let generation = 0;

export function mountGlossary(host: HTMLElement): void {
  card = document.createElement('div');
  card.className = 'glossary';
  card.hidden = true;
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');

  const panel = document.createElement('div');
  panel.className = 'glossary-card';
  wordLine = line('glossary-word', panel);
  posLine = line('glossary-pos', panel);
  phoneticLine = line('glossary-phonetic', panel);
  definitionLine = line('glossary-definition', panel);
  exampleLine = line('glossary-example', panel);
  card.append(panel);
  host.append(card);
}

function line(className: string, parent: HTMLElement): HTMLElement {
  const element = document.createElement('p');
  element.className = className;
  parent.append(element);
  return element;
}

function showLine(element: HTMLElement, text: string): void {
  element.hidden = text.length === 0;
  if (element.textContent !== text) element.textContent = text;
}

function phoneticText(value: string): string {
  if (value.length === 0) return '';
  if (value.startsWith('/') && value.endsWith('/')) return value;
  return `/${value.replaceAll('/', '')}/`;
}

/** Read the bundled gloss. A missing word has no pronunciation, part of speech, definition, or example. */
export function glossFor(
  word: string
): { phonetic: string; pos: string; definition: string; example: string } | null {
  const row = GLOSSARY[word];
  if (!row) return null;
  return { phonetic: row[0], pos: row[1], definition: row[2], example: row[3] };
}

function place(host: HTMLElement): void {
  const hud = document.getElementById('hud');
  host.style.top = `${hud?.offsetHeight ?? 0}px`;
}

function reveal(): void {
  if (!card) return;
  leaving = false;
  generation += 1;
  card.hidden = false;
  card.classList.remove('is-shown');
  void card.offsetWidth;
  card.classList.add('is-shown');
}

function dismiss(): void {
  if (!card || card.hidden || leaving) return;
  leaving = true;
  const token = generation;
  card.classList.remove('is-shown');
  window.setTimeout(() => {
    if (!card || token !== generation) return;
    card.hidden = true;
    leaving = false;
  }, FADE_MS);
}

/** Keep the killing word's gloss over the marquee, then fade it out when the pause ends. */
export function paintGlossary(snapshot: PlaySnapshot): void {
  if (!card || !wordLine || !posLine || !phoneticLine || !definitionLine || !exampleLine) return;
  const word = snapshot.lastShot;
  const running = snapshot.status === 'bonus' && word.length > 0;
  if (!running) {
    dismiss();
    return;
  }
  place(card);
  const gloss = glossFor(word);
  showLine(wordLine, word);
  showLine(posLine, gloss?.pos ?? '');
  showLine(phoneticLine, phoneticText(gloss?.phonetic ?? ''));
  showLine(definitionLine, gloss?.definition ?? '');
  showLine(exampleLine, gloss?.example ?? '');
  if (card.hidden || leaving) reveal();
}
