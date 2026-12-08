import type { DailyArchiveEntry, DailyArchivePage } from '../../shared/daily';
import { dateFromUtcDay, daysBetweenUtcDays, utcDay } from '../../shared/daily';
import { rarityMultiplier } from '../../shared/words/rarity';
import { loadDailyArchive } from '../daily-api';
import navigateSound from '../assets/navigate.wav';
import rejectSound from '../assets/reject.wav';
import softPress from '../assets/keypress-soft.wav';
import hardPress from '../assets/keypress-hard.wav';
import { createHeaderIcon } from './header-icon';
import { playSound } from './sound';
import { pauseWpm, resumeWpm } from './wpm';

export function mountArchive(
  root: HTMLElement,
  onPlayDay: (date: string) => void,
  confirmLoad: (onConfirm: () => void) => void = (onConfirm) => onConfirm(),
  onOpen: () => void = () => {},
  getActiveDay: () => string = utcDay,
): void {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'archive-trigger';
  trigger.setAttribute('aria-label', 'Archive');
  trigger.setAttribute('aria-haspopup', 'dialog');
  const triggerLabel = document.createElement('span');
  triggerLabel.className = 'header-trigger-label';
  triggerLabel.textContent = 'Archive';
  trigger.append(triggerLabel, createHeaderIcon('archive'));

  const dialog = document.createElement('div');
  dialog.className = 'archive-dialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'archive-title');

  const panel = document.createElement('div');
  panel.className = 'archive-panel';

  const header = document.createElement('div');
  header.className = 'archive-header';

  const title = document.createElement('h2');
  title.id = 'archive-title';
  const titleLabel = document.createElement('span');
  titleLabel.textContent = 'Archive';
  const titlePrompt = document.createElement('span');
  titlePrompt.className = 'archive-title-prompt';
  titlePrompt.textContent = 'Replay a Day';
  title.append(titleLabel, titlePrompt);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'archive-close';
  close.textContent = 'Close';

  const dateInput = document.createElement('input');
  dateInput.id = 'archive-date';
  dateInput.setAttribute('aria-label', 'Replay a Day');
  dateInput.className = 'archive-date';
  dateInput.type = 'date';
  dateInput.min = utcDay();
  dateInput.max = utcDay();
  dateInput.value = utcDay();
  const dateField = document.createElement('div');
  dateField.className = 'archive-date-field';
  dateField.append(dateInput);

  const status = document.createElement('div');
  status.className = 'archive-status';
  status.setAttribute('role', 'status');
  const statusMessage = document.createElement('span');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'archive-retry';
  retry.textContent = 'Archive jammed. Try again later or press here to retry.';
  retry.hidden = true;
  status.append(statusMessage, retry);
  header.append(title, close, dateField, status);

  const list = document.createElement('div');
  list.className = 'archive-list';

  const pagination = document.createElement('div');
  pagination.className = 'archive-pagination';

  const newer = document.createElement('button');
  newer.type = 'button';
  newer.className = 'archive-page-button';
  newer.textContent = 'Newer';

  const pageLabel = document.createElement('span');
  pageLabel.className = 'archive-page-label';

  const older = document.createElement('button');
  older.type = 'button';
  older.className = 'archive-page-button';
  older.textContent = 'Older';
  pagination.append(newer, pageLabel, older);

  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'archive-play';
  play.textContent = 'Load Selected Day';

  panel.append(header, list, pagination, play);
  dialog.append(panel);
  root.append(trigger, dialog);

  const background = [
    root.querySelector<HTMLElement>('#game-container'),
    root.querySelector<HTMLElement>('#word-bank'),
    root.querySelector<HTMLElement>('.start-screen'),
  ].filter((element): element is HTMLElement => element !== null);

  let entries: DailyArchiveEntry[] = [];
  let selectedDate = utcDay();
  let installDay = utcDay();
  let today = utcDay();
  let page = 0;
  let hasOlder = false;
  let hasNewer = false;
  let totalPages = 1;
  let loading = false;
  let loadFailed = false;
  const mobileArchive = window.matchMedia('(min-width: 320px) and (max-width: 480px)');
  const desktopArchive = window.matchMedia('(min-width: 481px)');
  const pageSize = (): 3 => 3;
  const updatePlayButton = () => {
    const selectedIsValid = selectedDate >= installDay && selectedDate <= today;
    const hasSelectedEntry = entries.some((entry) => entry.date === selectedDate);
    const selectedIsActiveDay = selectedDate === getActiveDay();
    play.disabled = loading || loadFailed || !selectedIsValid || !hasSelectedEntry || selectedIsActiveDay;
  };

  const render = (animateEntries = false) => {
    list.replaceChildren();
    if (loading) {
      for (let index = 0; index < pageSize(); index += 1) {
        list.append(createArchiveLoadingRow());
      }
    } else {
      for (const entry of entries) {
        list.append(createArchiveRow(entry, selectedDate, animateEntries, desktopArchive.matches, () => {
          selectedDate = entry.date;
          dateInput.value = entry.date;
          for (const dayRow of list.querySelectorAll<HTMLDivElement>('.archive-day[data-date]')) {
            const isSelected = dayRow.dataset.date === selectedDate;
            dayRow.classList.toggle('is-selected', isSelected);
            dayRow.querySelector<HTMLButtonElement>('.archive-day-select')?.setAttribute('aria-pressed', String(isSelected));
          }
          updatePlayButton();
        }));
      }
    }

    dateInput.min = installDay;
    dateInput.max = today;
    dateInput.value = selectedDate;
    updatePlayButton();
    newer.disabled = loading || !hasNewer;
    older.disabled = loading || !hasOlder;
    pageLabel.textContent = `${page + 1} of ${totalPages}`;
    status.hidden = false;
    statusMessage.textContent = loadFailed
      ? ''
      : status.dataset.message || `Word lists archived since ${formatDay(installDay)}`;
    retry.hidden = loading || !loadFailed;
  };

  const refresh = async (requestedPage = page) => {
    loading = true;
    loadFailed = false;
    status.dataset.message = '';
    render();
    try {
      const result: DailyArchivePage = await loadDailyArchive(requestedPage, pageSize());
      entries = result.entries;
      installDay = result.installDay;
      today = result.today;
      page = result.page;
      totalPages = result.totalPages;
      hasOlder = result.hasOlder;
      hasNewer = result.hasNewer;
      if (selectedDate < installDay || selectedDate > today) selectedDate = today;
      if (!entries.some((entry) => entry.date === selectedDate)) selectedDate = entries[0]?.date ?? today;
      dateInput.min = installDay;
      dateInput.max = today;
    } catch {
      loadFailed = true;
    } finally {
      loading = false;
      render(true);
    }
  };

  retry.addEventListener('click', () => {
    playSound(softPress);
    close.focus();
    void refresh();
  });

  const positionDialog = () => {
    if (mobileArchive.matches) return;
    const rootBounds = root.getBoundingClientRect();
    const triggerBounds = trigger.getBoundingClientRect();
    const top = triggerBounds.bottom - rootBounds.top + 12;
    const desiredRight = rootBounds.right - triggerBounds.right;
    const maxRight = Math.max(12, rootBounds.width - panel.getBoundingClientRect().width - 12);
    const right = Math.max(12, Math.min(desiredRight, maxRight));
    dialog.style.setProperty('--archive-panel-top', `${top}px`);
    dialog.style.setProperty('--archive-panel-right', `${right}px`);
  };

  const positionMobileFooter = () => {
    if (!mobileArchive.matches) return;
    const target = root.querySelector<HTMLElement>('.word-caret') ?? root.querySelector<HTMLElement>('.word-input');
    if (!target) return;
    const targetBounds = target.getBoundingClientRect();
    const panelBounds = panel.getBoundingClientRect();
    const panelTop = panelBounds.top + panel.clientTop;
    const desiredCenter = targetBounds.top + targetBounds.height / 2 - panelTop;
    const playHeight = play.getBoundingClientRect().height;
    const paginationHeight = pagination.getBoundingClientRect().height;
    const minCenter = paginationHeight + playHeight / 2 + 16;
    const maxCenter = panel.clientHeight - playHeight / 2 - 12;
    const center = Math.max(minCenter, Math.min(desiredCenter, maxCenter));
    play.style.top = `${center}px`;
    pagination.style.top = `${center - playHeight / 2 - paginationHeight - 8}px`;
  };

  const setOpen = (open: boolean) => {
    dialog.hidden = !open;
    for (const element of background) element.inert = open;
    if (open) pauseWpm('archive');
    else resumeWpm('archive');

    if (open) {
      onOpen();
      positionDialog();
      positionMobileFooter();
      void refresh();
      close.focus();
    } else {
      trigger.focus();
    }
  };

  const selectDate = (date: string) => {
    if (date < installDay || date > today) return;
    selectedDate = date;
    const daysAgo = daysBetweenUtcDays(date, today) ?? 0;
    void refresh(Math.floor(daysAgo / pageSize()));
  };

  dateInput.addEventListener('change', () => {
    if (dateInput.value) selectDate(dateInput.value);
  });
  mobileArchive.addEventListener('change', () => {
    if (dialog.hidden) return;
    positionMobileFooter();
    const daysAgo = daysBetweenUtcDays(selectedDate, today) ?? 0;
    void refresh(Math.floor(daysAgo / pageSize()));
  });
  newer.addEventListener('click', () => {
    if (!hasNewer) return;
    playSound(navigateSound);
    void refresh(page - 1);
  });
  older.addEventListener('click', () => {
    if (!hasOlder) return;
    playSound(navigateSound);
    void refresh(page + 1);
  });
  play.addEventListener('click', () => {
    if (play.disabled || selectedDate < installDay || selectedDate > today) return;
    const loadSelectedDay = () => {
      playSound(hardPress);
      setOpen(false);
      onPlayDay(selectedDate);
    };
    confirmLoad(loadSelectedDay);
  });
  trigger.addEventListener('click', () => {
    playSound(navigateSound);
    setOpen(true);
  });
  close.addEventListener('click', () => {
    playSound(rejectSound);
    setOpen(false);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    playSound(rejectSound);
    setOpen(false);
  });
  window.addEventListener('resize', () => {
    if (dialog.hidden) return;
    if (mobileArchive.matches) positionMobileFooter();
    else positionDialog();
  });
  window.addEventListener('keydown', (event) => {
    if (dialog.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      playSound(rejectSound);
      setOpen(false);
    } else if (event.key === 'Tab') {
      const rowButtons = list.querySelectorAll<HTMLButtonElement>(mobileArchive.matches
        ? '.archive-day-select, .archive-day-toggle'
        : '.archive-day-select');
      const focusables = [close, dateInput, ...(retry.hidden ? [] : [retry]), ...rowButtons, newer, older, play];
      const current = focusables.findIndex((element) => element === document.activeElement);
      const next = event.shiftKey
        ? (current <= 0 ? focusables.length - 1 : current - 1)
        : (current < 0 || current === focusables.length - 1 ? 0 : current + 1);
      event.preventDefault();
      event.stopPropagation();
      focusables[next]?.focus();
    } else {
      event.stopPropagation();
    }
  }, true);
  window.addEventListener('daily-archive-changed', () => {
    if (!dialog.hidden) void refresh();
  });

  render();
}

function createArchiveLoadingRow(): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'archive-day is-loading';
  row.setAttribute('aria-hidden', 'true');

  const dots = document.createElement('span');
  dots.className = 'archive-loading-dots';
  for (let index = 0; index < 3; index += 1) {
    const dot = document.createElement('span');
    dot.textContent = '•';
    dots.append(dot);
  }
  row.append(dots);
  return row;
}


function formatDay(day: string): string {
  const date = dateFromUtcDay(day);
  if (!date) return day;
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function createArchiveRow(
  entry: DailyArchiveEntry,
  selectedDate: string,
  animate: boolean,
  desktop: boolean,
  onSelect: () => void,
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'archive-day';
  row.addEventListener('click', () => {
    playSound(softPress);
    const siblings = row.parentElement?.querySelectorAll<HTMLDivElement>('.archive-day[data-date]');
    siblings?.forEach((sibling) => {
      if (sibling !== row) sibling.dispatchEvent(new Event('archive-reset-details'));
    });
  }, true);
  row.dataset.date = entry.date;
  row.classList.toggle('is-selected', entry.date === selectedDate);
  if (animate) row.classList.add('is-entering');

  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'archive-day-select';
  select.setAttribute('aria-pressed', String(entry.date === selectedDate));
  select.setAttribute('aria-label', `Select ${formatDay(entry.date)}`);

  const date = document.createElement('span');
  date.className = 'archive-day-date';
  date.textContent = formatDay(entry.date);

  const scoreLine = document.createElement('span');
  scoreLine.className = 'archive-score-line';

  const score = document.createElement('span');
  score.className = 'archive-score-value';
  score.textContent = entry.best ? `Best Score: ${entry.best.score}` : 'No completed run';

  const stats = document.createElement('span');
  stats.className = 'archive-secondary-stats';
  stats.setAttribute('aria-hidden', String(!desktop));
  if (entry.best) {
    const wordsEntered = entry.best.wordsEntered;
    const words = wordsEntered === undefined ? '—' : String(wordsEntered);
    const wpm = wordsEntered === undefined
      ? '—'
      : wordsEntered <= 0 || entry.best.durationMs <= 0
        ? '0'
        : String(Math.round((wordsEntered * 60_000) / entry.best.durationMs));
    const attemptNumber = entry.best.attemptNumber ?? '—';
    const details = `${formatDurationMinutes(entry.best.durationMs)} · ${words} words typed · ${wpm} WPM`;
    stats.textContent = desktop
      ? `${details} · Total Attempts: ${entry.attempts}`
      : `Attempt #${attemptNumber}: ${details} · (Total Attempts: ${entry.attempts})`;
  } else {
    stats.textContent = entry.attempts === 0 ? 'No attempts yet' : `${entry.attempts} attempts · No completed run`;
  }
  const attempt = document.createElement('span');
  attempt.className = 'archive-attempt';
  attempt.setAttribute('aria-hidden', 'true');
  attempt.textContent = 'Stats from Best Attempt';
  scoreLine.append(score);
  if (entry.best) {
    const desktopMvp = document.createElement('span');
    desktopMvp.className = 'archive-desktop-mvp';
    desktopMvp.append(document.createTextNode(' · '));
    appendArchiveMvp(desktopMvp, entry.best.mvpWord || entry.best.longestWord || '');
    desktopMvp.append(document.createTextNode(` (From Attempt #${entry.best.attemptNumber ?? '—'})`));
    scoreLine.append(desktopMvp);
  }
  scoreLine.append(attempt);

  const mvpLine = document.createElement('span');
  mvpLine.className = 'archive-mvp-line';
  const mvp = document.createElement('span');
  mvp.className = 'archive-mvp';
  mvp.setAttribute('aria-hidden', 'false');
  const mvpWord = entry.best?.mvpWord || entry.best?.longestWord || '';
  appendArchiveMvp(mvp, mvpWord);

  mvpLine.append(mvp, stats);
  select.append(date, scoreLine, mvpLine);
  row.append(select);
  row.addEventListener('click', onSelect);

  if (entry.best && !desktop) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'archive-day-toggle';
    toggle.textContent = '>';
    toggle.setAttribute('aria-label', 'Show run details');
    toggle.setAttribute('aria-expanded', 'false');
    row.append(toggle);
    makeArchiveRowInteractive(row, toggle, score, stats, mvp, attempt, onSelect, () => window.matchMedia('(min-width: 481px)').matches);
  }
  return row;
}

function appendArchiveMvp(container: HTMLElement, wordText: string): void {
  container.append(document.createTextNode('MVP: '));
  const word = document.createElement('code');
  word.className = 'leaderboard-mvp-word';
  word.textContent = wordText || '—';
  if (wordText) {
    const rarity = rarityMultiplier(wordText);
    const rarityClass = rarity === 1.5 ? 'is-uncommon' : rarity === 2 ? 'is-rare' : rarity === 3 ? 'is-epic' : 'is-common';
    word.classList.add(rarityClass);
  }
  container.append(word);
}

function makeArchiveRowInteractive(
  row: HTMLDivElement,
  toggle: HTMLButtonElement,
  score: HTMLElement,
  stats: HTMLElement,
  mvp: HTMLElement,
  attempt: HTMLElement,
  onSelect: () => void,
  isDesktop: () => boolean,
): void {
  let transitionTimer = 0;
  let transitionToken = 0;
  const resetDetails = () => {
    transitionToken += 1;
    if (transitionTimer) window.clearTimeout(transitionTimer);
    transitionTimer = 0;
    row.classList.remove('is-details-shown', 'is-transitioning', 'is-primary-exiting', 'is-secondary-exiting', 'is-primary-preparing');
    score.setAttribute('aria-hidden', 'false');
    stats.setAttribute('aria-hidden', 'true');
    mvp.setAttribute('aria-hidden', 'false');
    attempt.setAttribute('aria-hidden', 'true');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Show run details');
  };
  row.addEventListener('archive-reset-details', resetDetails);

  const toggleDetails = () => {
    if (isDesktop() || row.classList.contains('is-transitioning')) return;
    const transition = ++transitionToken;
    const showingDetails = !row.classList.contains('is-details-shown');
    row.classList.add('is-transitioning');
    toggle.setAttribute('aria-expanded', String(showingDetails));
    toggle.setAttribute('aria-label', showingDetails ? 'Show score and MVP' : 'Show run details');
    score.setAttribute('aria-hidden', String(showingDetails));
    stats.setAttribute('aria-hidden', String(!showingDetails));
    mvp.setAttribute('aria-hidden', String(showingDetails));
    attempt.setAttribute('aria-hidden', String(!showingDetails));

    if (showingDetails) {
      row.classList.add('is-primary-exiting');
      transitionTimer = window.setTimeout(() => {
        if (transition !== transitionToken) return;
        transitionTimer = 0;
        row.classList.remove('is-primary-exiting');
        row.classList.add('is-details-shown');
        row.classList.remove('is-transitioning');
      }, 220);
    } else {
      row.classList.add('is-secondary-exiting');
      transitionTimer = window.setTimeout(() => {
        if (transition !== transitionToken) return;
        transitionTimer = 0;
        row.classList.remove('is-details-shown', 'is-secondary-exiting');
        row.classList.add('is-primary-preparing');
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (transition !== transitionToken) return;
            row.classList.remove('is-primary-preparing', 'is-transitioning');
          });
        });
      }, 220);
    }
  };
  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    onSelect();
    toggleDetails();
  });
  row.addEventListener('click', toggleDetails);
}

function formatDurationMinutes(durationMs: number): string {
  const minutes = Number((durationMs / 60_000).toFixed(1));
  return `${minutes} mins`;
}
