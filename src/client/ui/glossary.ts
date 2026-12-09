import type { PlaySnapshot } from '../../shared/play/session';
import { GLOSSARY } from '../../shared/words/glossary';

const FADE_MS = 480;

let card: HTMLElement | null = null;
let wordLine: HTMLElement | null = null;
let posLine: HTMLElement | null = null;
let phoneticLine: HTMLElement | null = null;
let definitionLine: HTMLElement | null = null;
let exampleLine: HTMLElement | null = null;
let glossaryPanel: HTMLElement | null = null;
let attributionLine: HTMLElement | null = null;
let displayedWord = '';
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
  glossaryPanel = panel;
  wordLine = line('glossary-word', panel);
  phoneticLine = line('glossary-phonetic', panel);
  posLine = line('glossary-pos', panel);
  definitionLine = line('glossary-definition', panel);
  exampleLine = line('glossary-example', panel);
  card.append(panel);
  attributionLine = line('glossary-attribution', card);
  const attributionSource = document.createElement('span');
  attributionSource.className = 'glossary-attribution-source';
  attributionSource.textContent = 'via Kaikki.org, CC BY-SA 3.0.';
  attributionLine.append('Definitions: English Wiktionary', attributionSource);
  host.append(card);
  window.addEventListener('resize', () => {
    if (!card || card.hidden) return;
    place(card);
    positionAttribution();
  });
}

function line(className: string, parent: HTMLElement): HTMLElement {
  const element = document.createElement('p');
  element.className = className;
  parent.append(element);
  return element;
}

function positionAttribution(): void {
  if (!card || !glossaryPanel || !attributionLine || card.hidden) return;
  const hostBounds = card.getBoundingClientRect();
  const panelBounds = glossaryPanel.getBoundingClientRect();
  attributionLine.style.top = `${panelBounds.bottom - hostBounds.top}px`;
  attributionLine.style.left = `${panelBounds.left - hostBounds.left}px`;
  attributionLine.style.width = `${panelBounds.width}px`;
}

function showLine(element: HTMLElement, text: string): void {
  element.hidden = text.length === 0;
  if (element.textContent !== text) element.textContent = text;
}

function showExample(element: HTMLElement, word: string, example: string): void {
  element.hidden = example.length === 0;
  const contentKey = JSON.stringify([word, example]);
  if (element.dataset.contentKey === contentKey) return;
  element.dataset.contentKey = contentKey;
  element.replaceChildren();
  if (!word || !example) {
    element.append(example);
    return;
  }

  const forms = new Set([word]);
  if (/[bcdfghjklmnpqrstvwxyz]y$/i.test(word)) {
    forms.add(`${word.slice(0, -1)}ies`);
    forms.add(`${word.slice(0, -1)}ied`);
    forms.add(`${word.slice(0, -1)}ier`);
    forms.add(`${word.slice(0, -1)}iest`);
    forms.add(`${word}ing`);
  } else {
    const endsInE = /e$/i.test(word);
    forms.add(`${word}s`);
    forms.add(`${word}es`);
    forms.add(`${word}ing`);
    forms.add(endsInE ? `${word}d` : `${word}ed`);
    forms.add(endsInE ? `${word}r` : `${word}er`);
    forms.add(endsInE ? `${word}st` : `${word}est`);
    if (endsInE) forms.add(`${word.slice(0, -1)}ing`);
    if (/[bcdfghjklmnpqrstvwxyz][aeiou][bcdfghjklmnpqrstvwxyz]$/i.test(word)) {
      const final = word.slice(-1);
      forms.add(`${word}${final}ing`);
      forms.add(`${word}${final}ed`);
      forms.add(`${word}${final}er`);
      forms.add(`${word}${final}est`);
    }
  }
  const alternatives = [...forms]
    .sort((left, right) => right.length - left.length)
    .map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const matches = new RegExp(`\\b(?:${alternatives})\\b`, 'gi');
  let cursor = 0;
  for (const match of example.matchAll(matches)) {
    const start = match.index;
    element.append(example.slice(cursor, start));
    const emphasis = document.createElement('em');
    emphasis.textContent = match[0];
    element.append(emphasis);
    cursor = start + match[0].length;
  }
  element.append(example.slice(cursor));
}

function phoneticText(value: string): string {
  if (value.length === 0) return '';
  if (value.startsWith('/') && value.endsWith('/')) return value;
  return `/${value.replaceAll('/', '')}/`;
}

export function createGlossaryCard(word: string): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'glossary-card';
  const wordElement = line('glossary-word', panel);
  const phoneticElement = line('glossary-phonetic', panel);
  const posElement = line('glossary-pos', panel);
  const definitionElement = line('glossary-definition', panel);
  const exampleElement = line('glossary-example', panel);
  const gloss = glossFor(word);
  showLine(wordElement, word);
  showLine(phoneticElement, phoneticText(gloss?.phonetic ?? ''));
  showLine(posElement, gloss?.pos ?? '');
  showLine(definitionElement, gloss?.definition ?? '');
  showExample(exampleElement, word, gloss?.example ?? '');
  return panel;
}

/** Read the bundled gloss: pronunciation, part of speech, definition, and example. */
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

/** Keep the killing word's gloss and its attribution with the victory phase. */
export function paintGlossary(snapshot: PlaySnapshot): void {
  if (!card || !wordLine || !posLine || !phoneticLine || !definitionLine || !exampleLine) return;
  const word = snapshot.lastShot;
  const running = snapshot.status === 'bonus' && word.length > 0;
  if (!running) {
    dismiss();
    return;
  }
  place(card);
  const shouldReposition = word !== displayedWord || card.hidden || leaving;
  const gloss = glossFor(word);
  showLine(wordLine, word);
  showLine(phoneticLine, phoneticText(gloss?.phonetic ?? ''));
  showLine(posLine, gloss?.pos ?? '');
  showLine(definitionLine, gloss?.definition ?? '');
  showExample(exampleLine, word, gloss?.example ?? '');
  if (card.hidden || leaving) reveal();
  if (shouldReposition) positionAttribution();
  displayedWord = word;
}
