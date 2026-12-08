import navigateSound from '../assets/navigate.wav';
import rejectSound from '../assets/reject.wav';
import startSound from '../assets/start.wav';

import { pinToCursor } from './pin-cursor';

import { playSound, primeSound } from './sound';
import { dateFromUtcDay, utcDay } from '../../shared/daily';


primeSound(startSound);
primeSound(navigateSound);
primeSound(rejectSound);

let started = false;
let instructionsVisible = false;
let archivePreviewVisible = false;

type Keycap = {
  key: string;
  name: string;
  wide?: boolean;
};

type Piece = string | Keycap;
type InstructionPanelId = 'definition' | 'controls' | 'rules';

const instructionPanelIds: InstructionPanelId[] = ['definition', 'controls', 'rules'];
const instructionPanelTransitionMs = 240;

const key = (label: string, name = label, wide = false): Keycap => ({ key: label, name, wide });

export function hasStarted(): boolean {
  return started;
}

export function isInstructionsVisible(): boolean {
  return instructionsVisible;
}

export function isArchivePreviewVisible(): boolean {
  return archivePreviewVisible;
}

export type StartScreenController = {
  begin: () => void;
  goBack: () => void;
  show: (resume?: boolean, gameOver?: boolean, archivePreview?: boolean, victoryWord?: string) => void;
  setDate: (day: string, replay?: boolean) => void;
  isPaused: () => boolean;
  showConfirmation: (title: string, description: string, onConfirm: () => void) => void;
};

export function mountStartScreen(
  root: HTMLElement,
  onBegin: () => void,
  onResume: () => void,
  onGoBack: () => void,
  onRestartConfirmed: () => void = () => {}
): StartScreenController {
  const screen = document.createElement('div');
  screen.className = 'start-screen';
  instructionsVisible = true;
  root.classList.add('is-header-pregame');
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-labelledby', 'start-title');

  const dateLabel = document.createElement('div');
  dateLabel.className = 'start-date';

  const replayIcon = document.createElement('span');
  replayIcon.className = 'start-date-replay';
  replayIcon.textContent = '↻';
  replayIcon.setAttribute('aria-hidden', 'true');

  const dateText = document.createElement('span');
  dateLabel.append(replayIcon, dateText);

  const panel = document.createElement('div');
  panel.className = 'start-panel';

  const title = document.createElement('h1');
  title.id = 'start-title';
  title.className = 'start-title';
  const titleWord = document.createElement('span');
  titleWord.className = 'start-title-label';
  titleWord.textContent = 'typernator';
  const pronunciation = document.createElement('span');
  pronunciation.className = 'glossary-phonetic start-title-pronunciation';
  pronunciation.textContent = '/ˈtaɪpərˌneɪtər/';
  const partOfSpeech = document.createElement('span');
  partOfSpeech.className = 'glossary-pos start-title-pos';
  partOfSpeech.textContent = 'NOUN';
  title.append(titleWord, pronunciation, partOfSpeech);
  title.addEventListener('animationend', (event) => {
    if (event.animationName !== 'paused-title-fly-in' || !title.classList.contains('is-paused-title-entering')) return;
    title.classList.remove('is-paused-title-entering');
    title.classList.add('is-paused-title-pulsing');
  });

  const tagline = document.createElement('p');
  tagline.className = 'start-tagline';
  tagline.textContent = 'A typer of words on a diehard mission to destroy every falling block.';

  const recommendation = document.createElement('p');
  recommendation.className = 'start-recommendation';
  recommendation.textContent = '(keyboard and screen > 480px recommended)';

  const introQuote = document.createElement('div');
  introQuote.className = 'glossary-example';
  const quotedWord = document.createElement('em');
  quotedWord.textContent = 'typernator';
  introQuote.append('The blocks kept falling, but the ', quotedWord, ' never stopped typing.');

  const controls = document.createElement('ul');
  controls.className = 'start-controls';
  const SPACE = '\u2001'
  const controlLines: {
    label: string;
    mobileLabel?: string;
    mobileKeys?: string;
    className?: string;
    splitRight?: boolean;
    keys: Piece[];
  }[] = [
    {
      label: 'Submit Word:',
      mobileLabel: 'Submit Words:',
      className: 'is-submit-word-control',
      keys: [
        key('Space', 'Space', true), '/',
        key('Enter')
      ],
    },
    {
      label: 'Switch Modes:',
      mobileLabel: 'Switch Modes:',
      mobileKeys: 'Tap',
      className: 'is-switch-mode-control',
      splitRight: true,
      keys: [
        'Left', SPACE,
        key('<', 'Less than'), '/',
        key(',', 'Comma'),
        SPACE, SPACE,
        'Right', SPACE,
        key('>', 'Greater than'),
        '/',
        key('.', 'Period')
      ],
    },
    {
      label: 'Target Block:',
      mobileLabel: 'Target Block:',
      mobileKeys: 'Tap',
      className: 'is-target-block-control',
      splitRight: true,
      keys: [
        'Left', SPACE,
        key('→', 'Right arrow'), '/',
        key('Tab'),
        SPACE, SPACE,
        'Right', SPACE,
        key('←', 'Left arrow'), '/',
        key('Shift'),
        '+',
        key('Tab'),
      ],
    },
  ];
  for (const line of controlLines) {
    const item = document.createElement('li');
    if (line.className) item.classList.add(line.className);
    const label = document.createElement('span');
    label.className = 'start-label';
    label.textContent = line.label;
    const keys = document.createElement('span');
    keys.className = 'start-keys';
    fillLine(keys, line.keys, line.splitRight);
    item.append(label);
    if (line.mobileLabel) {
      const mobileLabel = document.createElement('span');
      mobileLabel.className = 'start-label-mobile';
      mobileLabel.textContent = line.mobileLabel;
      item.append(mobileLabel);
    }
    if (line.mobileKeys) {
      const mobileKeys = document.createElement('span');
      mobileKeys.className = 'start-keys-mobile';
      mobileKeys.textContent = line.mobileKeys;
      item.append(mobileKeys);
    }
    item.append(keys);
    controls.append(item);
  }

  const tierClass: Record<string, string> = {
    Surge: 'start-surge',
    Super: 'start-super',
  };

  const tierPattern = /(Surge|Super)/;

  function appendWithTiers(parent: HTMLElement, text: string) {
    for (const part of text.split(tierPattern)) {
      if (!part) continue;
      const cls = tierClass[part];
      if (cls) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = part;
        parent.append(span);
      } else {
        parent.append(part);
      }
    }
  }

  const rules = document.createElement('ul');
  rules.className = 'start-rules';

  const lines: { text: string; continuation?: string }[] = [
    { text: 'Clear the Word Bank list or level to earn a Surge.' },
    { text: 'Surge: Longer words, harder hits. Clear the Surge list, ', continuation: 'earn a Super.' },
    { text: 'Super: Surge words that hit every block. Earn one every ', continuation: '5 levels.' },
  ];

  for (const line of lines) {
    const item = document.createElement('li');
    appendWithTiers(item, line.text);
    if (line.continuation) {
      const continuation = document.createElement('span');
      continuation.className = 'start-rule-continuation';
      appendWithTiers(continuation, line.continuation);
      item.append(continuation);
    }
    rules.append(item);
  }

  const startInstructions = document.createElement('div');
  startInstructions.className = 'start-instructions';

  const instructionTabs = document.createElement('div');
  instructionTabs.className = 'start-instruction-tabs';
  instructionTabs.setAttribute('role', 'tablist');
  instructionTabs.setAttribute('aria-label', 'Start screen sections');

  const instructionPanels = document.createElement('div');
  instructionPanels.className = 'start-instruction-panels';

  const tabButtons = new Map<InstructionPanelId, HTMLButtonElement>();
  const instructionPanelElements = new Map<InstructionPanelId, HTMLDivElement>();
  const tabLabels: Record<InstructionPanelId, string> = {
    definition: 'Definition',
    controls: 'Controls',
    rules: 'Rules',
  };
  let activeInstructionPanel: InstructionPanelId = 'definition';
  let instructionAnimationTimer = 0;

  for (const id of instructionPanelIds) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'start-instruction-tab';
    tab.id = `start-instruction-tab-${id}`;
    tab.textContent = tabLabels[id];
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `start-instruction-panel-${id}`);
    tab.setAttribute('aria-selected', String(id === activeInstructionPanel));
    tab.tabIndex = id === activeInstructionPanel ? 0 : -1;
    tab.classList.toggle('is-active', id === activeInstructionPanel);
    instructionTabs.append(tab);
    tabButtons.set(id, tab);

    const content = document.createElement('div');
    content.className = `start-instruction-panel start-instruction-panel-${id}`;
    content.id = `start-instruction-panel-${id}`;
    content.setAttribute('role', 'tabpanel');
    content.setAttribute('aria-labelledby', tab.id);
    content.setAttribute('aria-hidden', String(id !== activeInstructionPanel));
    content.classList.toggle('is-active', id === activeInstructionPanel);
    instructionPanels.append(content);
    instructionPanelElements.set(id, content);
  }

  instructionPanelElements.get('definition')?.append(tagline, recommendation, introQuote);
  instructionPanelElements.get('controls')?.append(controls);
  instructionPanelElements.get('rules')?.append(rules);
  startInstructions.append(instructionTabs, instructionPanels);

  const syncInstructionTabs = () => {
    const tabsEnabled = !panel.classList.contains('is-showing-glossary');
    const hideDefinition = panel.classList.contains('is-paused') && tabsEnabled;
    instructionTabs.hidden = !tabsEnabled;
    for (const id of instructionPanelIds) {
      const tab = tabButtons.get(id);
      const content = instructionPanelElements.get(id);
      if (!tab || !content) continue;
      const hidden = !tabsEnabled || (hideDefinition && id === 'definition');
      const active = id === activeInstructionPanel;
      tab.hidden = hidden;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = hidden ? -1 : 0;
      content.hidden = hidden;
      content.setAttribute('aria-hidden', String(hidden || !active));
    }
  };

  const resetInstructionTabs = () => {
    if (instructionAnimationTimer) window.clearTimeout(instructionAnimationTimer);
    instructionAnimationTimer = 0;
    activeInstructionPanel = 'definition';
    for (const id of instructionPanelIds) {
      const tab = tabButtons.get(id);
      const content = instructionPanelElements.get(id);
      const active = id === activeInstructionPanel;
      tab?.classList.toggle('is-active', active);
      tab?.setAttribute('aria-selected', String(active));
      if (tab) tab.tabIndex = 0;
      content?.classList.remove('is-entering', 'is-exiting');
      content?.classList.toggle('is-active', active);
    }
    syncInstructionTabs();
  };

  const activateInstructionTab = (id: InstructionPanelId, focusTab = false) => {
    playSound(navigateSound);
    if (id === activeInstructionPanel) {
      if (focusTab) tabButtons.get(id)?.focus();
      return;
    }
    if (instructionAnimationTimer) window.clearTimeout(instructionAnimationTimer);
    instructionAnimationTimer = 0;
    for (const panelId of instructionPanelIds) {
      instructionPanelElements.get(panelId)?.classList.remove('is-entering', 'is-exiting');
    }
    const outgoing = instructionPanelElements.get(activeInstructionPanel);
    const incoming = instructionPanelElements.get(id);
    if (!outgoing || !incoming) return;
    outgoing.classList.remove('is-active');
    outgoing.classList.add('is-exiting');
    incoming.classList.add('is-active', 'is-entering');
    activeInstructionPanel = id;
    syncInstructionTabs();
    if (focusTab) tabButtons.get(id)?.focus();

    const finishTransition = () => {
      outgoing.classList.remove('is-exiting');
      incoming.classList.remove('is-entering');
      instructionAnimationTimer = 0;
    };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    instructionAnimationTimer = window.setTimeout(finishTransition, reducedMotion ? 0 : instructionPanelTransitionMs);
  };

  for (const id of instructionPanelIds) {
    tabButtons.get(id)?.addEventListener('click', () => activateInstructionTab(id));
  }
  instructionTabs.addEventListener('keydown', (event) => {
    const availableIds = instructionPanelIds.filter((id) => !tabButtons.get(id)?.hidden);
    const currentIndex = availableIds.indexOf(activeInstructionPanel);
    if (currentIndex < 0) return;
    const nextIndex = event.key === 'ArrowRight'
      ? (currentIndex + 1) % availableIds.length
      : event.key === 'ArrowLeft'
        ? (currentIndex + availableIds.length - 1) % availableIds.length
        : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextId = availableIds[nextIndex];
    if (nextId) activateInstructionTab(nextId, true);
  });
  syncInstructionTabs();

  const goBack = document.createElement('button');
  goBack.type = 'button';
  goBack.className = 'start-go-back';
  goBack.textContent = '↶';
  goBack.title = 'Go Back';
  goBack.setAttribute('aria-label', 'Go back to Game Over');
  goBack.hidden = true;

  const restart = document.createElement('button');
  restart.type = 'button';
  restart.className = 'start-restart';
  restart.textContent = '↻';
  restart.title = 'Restart Game';
  restart.setAttribute('aria-label', 'Restart game');
  restart.hidden = true;

  const restartDialog = document.createElement('div');
  restartDialog.className = 'restart-dialog';
  restartDialog.hidden = true;
  restartDialog.setAttribute('role', 'alertdialog');
  restartDialog.setAttribute('aria-modal', 'true');
  restartDialog.setAttribute('aria-labelledby', 'restart-title');
  restartDialog.setAttribute('aria-describedby', 'restart-description');

  const restartPanel = document.createElement('div');
  restartPanel.className = 'restart-panel';
  const restartTitle = document.createElement('h2');
  restartTitle.id = 'restart-title';
  restartTitle.textContent = 'Restart level?';
  const restartDescription = document.createElement('p');
  restartDescription.id = 'restart-description';
  restartDescription.textContent = 'It will count as a new attempt.';
  const restartActions = document.createElement('div');
  restartActions.className = 'restart-actions';
  const noRestart = document.createElement('button');
  noRestart.type = 'button';
  noRestart.className = 'restart-confirm-no';
  noRestart.textContent = 'NO';
  const yesRestart = document.createElement('button');
  yesRestart.type = 'button';
  yesRestart.className = 'restart-confirm-yes';
  yesRestart.textContent = 'YES';
  restartActions.append(noRestart, yesRestart);
  restartPanel.append(restartTitle, restartDescription, restartActions);
  restartDialog.append(restartPanel);

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'start-game';
  start.textContent = 'Start Game';

  let resumeMode = false;
  let transitioning = false;
  let exitTimer = 0;
  let pendingConfirmation: (() => void) | undefined;
  let confirmationReturnFocus: HTMLElement | null = null;
  let inertBeforeConfirmation = new Map<HTMLElement, boolean>();
  const finishExit = () => {
    if (!transitioning) return;
    transitioning = false;
    if (exitTimer) window.clearTimeout(exitTimer);
    exitTimer = 0;
    screen.hidden = true;
    screen.classList.remove('is-fading-out');
    title.classList.remove('is-flying-out', 'is-paused-title-entering', 'is-paused-title-pulsing', 'is-compact-paused-title');
    root.classList.remove('is-paused-glossary-on-top', 'is-header-pregame');
    instructionsVisible = false;
    archivePreviewVisible = false;
  };

  screen.addEventListener('transitionend', (event) => {
    if (event.target === screen && event.propertyName === 'opacity') finishExit();
  });

  const dismissToGameOver = () => {
    if (screen.hidden || transitioning) return;
    transitioning = true;
    instructionsVisible = false;
    screen.classList.add('is-fading-out');
    window.removeEventListener('keydown', onKey, true);
    playSound(navigateSound);
    onGoBack();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exitTimer = window.setTimeout(finishExit, reducedMotion ? 0 : 300);
  };

  const setRestartDialogOpen = (open: boolean) => {
    restartDialog.hidden = !open;
    if (open) {
      inertBeforeConfirmation = new Map();
      for (const child of root.children) {
        if (!(child instanceof HTMLElement) || child === restartDialog) continue;
        inertBeforeConfirmation.set(child, child.inert);
        child.inert = true;
      }
      return;
    }
    for (const [child, wasInert] of inertBeforeConfirmation) child.inert = wasInert;
    inertBeforeConfirmation.clear();
  };

  const clearConfirmationFocus = () => {
    noRestart.classList.remove('is-keyboard-focused');
    yesRestart.classList.remove('is-keyboard-focused');
  };

  const focusConfirmationButton = (button: HTMLButtonElement) => {
    clearConfirmationFocus();
    button.classList.add('is-keyboard-focused');
    button.focus();
  };

  const closeRestartDialog = () => {
    pendingConfirmation = undefined;
    setRestartDialogOpen(false);
    clearConfirmationFocus();
    if (confirmationReturnFocus?.isConnected) confirmationReturnFocus.focus();
    confirmationReturnFocus = null;
  };

  const showConfirmation = (confirmationTitle: string, description: string, onConfirm: () => void) => {
    pendingConfirmation = onConfirm;
    confirmationReturnFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    restartTitle.textContent = confirmationTitle;
    restartDescription.textContent = description;
    setRestartDialogOpen(true);
    focusConfirmationButton(noRestart);
  };

  const begin = (forceNewRun = false) => {
    if (screen.hidden || transitioning) return;
    setRestartDialogOpen(false);
    transitioning = true;
    if (resumeMode && title.classList.contains('is-compact-paused-title')) {
      title.classList.remove('is-paused-title-entering', 'is-paused-title-pulsing', 'is-compact-paused-title');
      title.classList.add('is-flying-out');
    } else {
      title.classList.remove('is-paused-title-pulsing');
    }
    instructionsVisible = false;
    archivePreviewVisible = false;
    screen.classList.add('is-fading-out');
    window.removeEventListener('keydown', onKey, true);
    playSound(startSound);
    if (resumeMode && !forceNewRun) onResume();
    else {
      started = true;
      onBegin();
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exitTimer = window.setTimeout(finishExit, reducedMotion ? 0 : 300);
  };

  const onKey = (event: KeyboardEvent) => {
    if (
      (screen.hidden && restartDialog.hidden) ||
      !(event.target instanceof Node) ||
      (!screen.contains(event.target) && !restartDialog.contains(event.target))
    ) return;
    if (!restartDialog.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        playSound(rejectSound);
        closeRestartDialog();
      } else if (event.key === 'Tab') {
        const focusables = [noRestart, yesRestart];
        const current = focusables.findIndex((button) => button === document.activeElement);
        const next = event.shiftKey
          ? (current <= 0 ? focusables.length - 1 : current - 1)
          : (current < 0 || current === focusables.length - 1 ? 0 : current + 1);
        event.preventDefault();
        event.stopImmediatePropagation();
        const nextButton = focusables[next];
        if (nextButton) focusConfirmationButton(nextButton);
      } else {
        event.stopImmediatePropagation();
      }
      return;
    }
    if (event.target instanceof HTMLButtonElement && event.target !== start) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    begin();
  };

  const setDate = (day: string, replay = false) => {
    const date = dateFromUtcDay(day);
    if (!date) return;
    const formatted = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
    dateText.textContent = formatted;
    replayIcon.hidden = !replay && day === utcDay();
    dateLabel.setAttribute('aria-label', `${replayIcon.hidden ? '' : 'Replay '}${formatted}`);
  };

  const positionStartContent = () => {
    panel.classList.remove('is-start-layout');
    panel.style.removeProperty('--start-title-top');
    panel.style.removeProperty('--start-title-left');
    panel.style.removeProperty('--start-title-width');
    panel.style.removeProperty('--start-content-left');
    panel.style.removeProperty('--start-content-width');
    panel.style.removeProperty('--start-instructions-top');
    panel.style.removeProperty('--start-instructions-height');
    const screenBounds = screen.getBoundingClientRect();
    const panelBounds = panel.getBoundingClientRect();
    const titleBounds = title.getBoundingClientRect();
    const startBounds = start.getBoundingClientRect();
    const titleTop = Math.max(0, titleBounds.top - screenBounds.top);
    const titleLeft = Math.max(0, titleBounds.left - screenBounds.left);
    const contentLeft = Math.max(0, panelBounds.left - screenBounds.left);
    const instructionsTop = titleBounds.bottom - screenBounds.top + 20;
    const startTop = startBounds.top - screenBounds.top;
    const instructionsHeight = Math.max(0, startTop - instructionsTop - 40);
    panel.style.setProperty('--start-title-top', `${titleTop}px`);
    panel.style.setProperty('--start-title-left', `${titleLeft}px`);
    panel.style.setProperty('--start-title-width', `${titleBounds.width}px`);
    panel.style.setProperty('--start-content-left', `${contentLeft}px`);
    panel.style.setProperty('--start-content-width', `${panelBounds.width}px`);
    panel.style.setProperty('--start-instructions-top', `${instructionsTop}px`);
    panel.style.setProperty('--start-instructions-height', `${instructionsHeight}px`);
    panel.classList.add('is-start-layout');
  };

  const positionPausedContent = () => {
    panel.classList.remove('is-paused-layout');
    panel.style.removeProperty('--paused-title-top');
    panel.style.removeProperty('--paused-instructions-top');
    panel.style.removeProperty('--paused-instructions-height');
    const screenBounds = screen.getBoundingClientRect();
    const titleBounds = title.getBoundingClientRect();
    const startBounds = start.getBoundingClientRect();
    const titleOffset = screenBounds.height * 0.08;
    const isCompactPausedLayout = window.matchMedia('(max-height: 899px)').matches;
    const titleTop = Math.max(0, titleBounds.top - screenBounds.top + titleOffset - 12);
    const instructionsTop = isCompactPausedLayout
      ? screenBounds.height / 2
      : titleBounds.bottom - screenBounds.top + titleOffset + 28;
    const startTop = startBounds.top - screenBounds.top;
    const instructionsHeight = Math.max(0, startTop - instructionsTop - 16);
    panel.style.setProperty('--paused-title-top', `${titleTop}px`);
    panel.style.setProperty('--paused-instructions-top', `${instructionsTop}px`);
    panel.style.setProperty('--paused-instructions-height', `${instructionsHeight}px`);
    panel.classList.add('is-paused-layout');
  };

  const show = (resume = false, gameOver = false, archivePreview = false, victoryWord = '') => {
    if (exitTimer) window.clearTimeout(exitTimer);
    transitioning = false;
    resumeMode = resume;
    instructionsVisible = true;
    archivePreviewVisible = archivePreview;
    root.classList.toggle('is-header-pregame', !resume && !gameOver);
    if (!resume && !gameOver) window.dispatchEvent(new Event('typernator:show-start-navigation'));
    panel.classList.remove('is-paused-layout', 'is-start-layout');
    panel.style.removeProperty('--paused-title-top');
    panel.style.removeProperty('--paused-instructions-top');
    panel.style.removeProperty('--paused-instructions-height');
    const isPaused = resume && !gameOver;
    const showVictoryGlossary = isPaused && victoryWord.length > 0;
    const compactPausedTitle = window.matchMedia('(max-height: 899px)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    title.classList.remove('is-flying-out', 'is-paused-title-entering', 'is-paused-title-pulsing', 'is-compact-paused-title');
    if (isPaused && !reducedMotion) {
      title.classList.add(compactPausedTitle ? 'is-paused-title-entering' : 'is-paused-title-pulsing');
      title.classList.toggle('is-compact-paused-title', compactPausedTitle);
    }
    titleWord.textContent = isPaused ? 'GAME PAUSED' : 'typernator';
    pronunciation.hidden = isPaused;
    partOfSpeech.hidden = isPaused;
    panel.classList.toggle('is-paused', isPaused);
    panel.classList.toggle('is-showing-glossary', showVictoryGlossary);
    if (isPaused && !showVictoryGlossary) {
      if (instructionAnimationTimer) window.clearTimeout(instructionAnimationTimer);
      instructionAnimationTimer = 0;
      activeInstructionPanel = 'controls';
      for (const id of instructionPanelIds) {
        const content = instructionPanelElements.get(id);
        const active = id === activeInstructionPanel;
        tabButtons.get(id)?.classList.toggle('is-active', active);
        content?.classList.remove('is-entering', 'is-exiting');
        content?.classList.toggle('is-active', active);
      }
    }
    if (isPaused) syncInstructionTabs();
    else resetInstructionTabs();
    root.classList.toggle('is-paused-glossary-on-top', showVictoryGlossary);
    goBack.hidden = !gameOver;
    restart.hidden = !resume || gameOver;
    setRestartDialogOpen(false);
    start.textContent = resume ? 'Resume Game' : 'Start Game';
    start.disabled = false;
    screen.classList.remove('is-fading-out');
    screen.hidden = false;
    screen.classList.add('is-fading-in');
    void screen.offsetWidth;
    if (isPaused) positionPausedContent();
    else positionStartContent();
    window.requestAnimationFrame(() => screen.classList.remove('is-fading-in'));
    if (archivePreview) window.dispatchEvent(new Event('typernator:show-archive-preview'));
    window.addEventListener('keydown', onKey, true);
    if (gameOver) goBack.focus();
    else if (isPaused) start.focus();
    else tabButtons.get('definition')?.focus();
  };

  goBack.addEventListener('click', dismissToGameOver);
  restart.addEventListener('click', () => {
    if (restart.hidden || screen.hidden || transitioning) return;
    playSound(navigateSound);
    showConfirmation('Restart level?', 'It will count as a new attempt.', () => {
      onRestartConfirmed();
      show(false, false, true);
    });
  });
  restartActions.addEventListener('pointerdown', clearConfirmationFocus);
  noRestart.addEventListener('click', () => {
    playSound(rejectSound);
    closeRestartDialog();
  });
  restartDialog.addEventListener('click', (event) => {
    if (event.target !== restartDialog) return;
    playSound(rejectSound);
    closeRestartDialog();
  });
  yesRestart.addEventListener('click', () => {
    const onConfirm = pendingConfirmation;
    pendingConfirmation = undefined;
    confirmationReturnFocus = null;
    clearConfirmationFocus();
    setRestartDialogOpen(false);
    onConfirm?.();
  });
  start.addEventListener('click', () => begin());
  window.addEventListener('keydown', onKey, true);
  pinToCursor(goBack);
  pinToCursor(restart);
  pinToCursor(start);

  window.addEventListener('resize', () => {
    syncInstructionTabs();
    if (screen.hidden) return;
    if (panel.classList.contains('is-paused-layout')) {
      window.requestAnimationFrame(positionPausedContent);
    } else if (panel.classList.contains('is-start-layout')) {
      window.requestAnimationFrame(positionStartContent);
    }
  });

  setDate(utcDay());
  panel.append(title, startInstructions, goBack, restart, start);
  screen.append(dateLabel, panel);
  root.append(screen, restartDialog);
  positionStartContent();
  tabButtons.get('definition')?.focus();
  return {
    begin,
    goBack: dismissToGameOver,
    show,
    setDate,
    isPaused: () => resumeMode && instructionsVisible,
    showConfirmation,
  };
}

function fillLine(item: HTMLElement, pieces: readonly Piece[], splitRight = false): void {
  let rightGroup: HTMLElement | undefined;
  for (const piece of pieces) {
    if (splitRight && piece === 'Right' && !rightGroup) {
      rightGroup = document.createElement('span');
      rightGroup.className = 'start-keys-right';
      item.append(rightGroup);
    }
    const destination = rightGroup ?? item;
    if (typeof piece === 'string') {
      destination.append(piece);
      continue;
    }
    const cap = document.createElement('kbd');
    cap.textContent = piece.key;
    cap.setAttribute('aria-label', piece.name);
    if (piece.wide) cap.classList.add('is-wide');
    destination.append(cap);
  }
}
