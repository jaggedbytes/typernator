import type { DailyArchiveEntry, DailyArchivePage } from '../../shared/daily';
import { dateFromUtcDay, daysBetweenUtcDays, utcDay } from '../../shared/daily';
import { loadDailyArchive } from '../daily-api';
import { pauseWpm, resumeWpm } from './wpm';

export function mountArchive(root: HTMLElement, onPlayDay: (date: string) => void): void {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'archive-trigger';
  trigger.textContent = 'Archive';
  trigger.setAttribute('aria-haspopup', 'dialog');

  const dialog = document.createElement('div');
  dialog.className = 'archive-dialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'archive-title');

  const panel = document.createElement('div');
  panel.className = 'archive-panel';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'archive-close';
  close.textContent = 'Close';

  const title = document.createElement('h2');
  title.id = 'archive-title';
  title.textContent = 'Archive';

  const prompt = document.createElement('label');
  prompt.className = 'archive-date-label';
  prompt.textContent = 'Choose a day';

  const dateInput = document.createElement('input');
  dateInput.className = 'archive-date';
  dateInput.type = 'date';
  dateInput.min = utcDay();
  dateInput.max = utcDay();
  dateInput.value = utcDay();
  prompt.append(dateInput);

  const status = document.createElement('p');
  status.className = 'archive-status';
  status.setAttribute('role', 'status');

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
  play.textContent = 'Play selected day';

  panel.append(close, title, prompt, status, list, pagination, play);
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
  let loading = false;

  const render = () => {
    list.replaceChildren();
    for (const entry of entries) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'archive-day';
      row.classList.toggle('is-selected', entry.date === selectedDate);
      row.setAttribute('aria-pressed', String(entry.date === selectedDate));

      const dayLabel = document.createElement('span');
      dayLabel.className = 'archive-day-date';
      dayLabel.textContent = formatDay(entry.date);
      const summary = document.createElement('span');
      summary.className = 'archive-day-summary';
      summary.textContent = summarize(entry);
      row.append(dayLabel, summary);
      row.addEventListener('click', () => {
        selectedDate = entry.date;
        dateInput.value = entry.date;
        render();
      });
      list.append(row);
    }

    dateInput.min = installDay;
    dateInput.max = today;
    dateInput.value = selectedDate;
    const selectedIsValid = selectedDate >= installDay && selectedDate <= today;
    play.disabled = loading || !selectedIsValid;
    newer.disabled = loading || !hasNewer;
    older.disabled = loading || !hasOlder;
    pageLabel.textContent = `Page ${page + 1}`;
    status.textContent = loading ? 'Loading your archive…' : status.dataset.message ?? `Available since ${formatDay(installDay)}`;
  };

  const refresh = async (requestedPage = page) => {
    loading = true;
    status.dataset.message = '';
    render();
    try {
      const result: DailyArchivePage = await loadDailyArchive(requestedPage);
      entries = result.entries;
      installDay = result.installDay;
      today = result.today;
      page = result.page;
      hasOlder = result.hasOlder;
      hasNewer = result.hasNewer;
      if (selectedDate < installDay || selectedDate > today) selectedDate = today;
      if (!entries.some((entry) => entry.date === selectedDate)) selectedDate = entries[0]?.date ?? today;
      dateInput.min = installDay;
      dateInput.max = today;
    } catch (error) {
      status.dataset.message = error instanceof Error ? error.message : 'Could not load your archive.';
    } finally {
      loading = false;
      render();
    }
  };

  const setOpen = (open: boolean) => {
    dialog.hidden = !open;
    for (const element of background) element.inert = open;
    if (open) pauseWpm('archive');
    else resumeWpm('archive');

    if (open) {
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
    void refresh(Math.floor(daysAgo / 7));
  };

  dateInput.addEventListener('change', () => {
    if (dateInput.value) selectDate(dateInput.value);
  });
  newer.addEventListener('click', () => {
    if (!hasNewer) return;
    void refresh(page - 1);
  });
  older.addEventListener('click', () => {
    if (!hasOlder) return;
    void refresh(page + 1);
  });
  play.addEventListener('click', () => {
    if (selectedDate < installDay || selectedDate > today) return;
    setOpen(false);
    onPlayDay(selectedDate);
  });
  trigger.addEventListener('click', () => setOpen(true));
  close.addEventListener('click', () => setOpen(false));
  window.addEventListener('keydown', (event) => {
    if (dialog.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Tab') {
      const focusables = [close, dateInput, ...list.querySelectorAll<HTMLButtonElement>('.archive-day'), newer, older, play];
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

function summarize(entry: DailyArchiveEntry): string {
  if (entry.attempts === 0) return 'No attempts yet';
  if (!entry.best) return `${entry.attempts} ${entry.attempts === 1 ? 'attempt' : 'attempts'} · No completed run`;
  const attempts = `${entry.attempts} ${entry.attempts === 1 ? 'attempt' : 'attempts'}`;
  const longest = entry.best.longestWord ? ` · Longest ${entry.best.longestWord}` : '';
  return `${attempts} · Best score ${entry.best.score} · ${formatDuration(entry.best.durationMs)}${longest}`;
}

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
