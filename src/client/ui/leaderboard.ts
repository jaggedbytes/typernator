import type {
  DailyLeaderboardEntry,
  DailyLeaderboardRankedEntry,
  DailyLeaderboardRun,
} from '../../shared/daily';
import { dateFromUtcDay } from '../../shared/daily';
import { rarityMultiplier } from '../../shared/words/rarity';
import { loadDailyLeaderboard } from '../daily-api';
import navigateSound from '../assets/navigate.wav';
import rejectSound from '../assets/reject.wav';
import softPress from '../assets/keypress-soft.wav';
import { createHeaderIcon } from './header-icon';
import { playSound } from './sound';
import { pauseWpm, resumeWpm } from './wpm';

export function mountLeaderboard(root: HTMLElement, getActiveDay: () => string): void {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'leaderboard-trigger';
  trigger.setAttribute('aria-label', 'Leaderboard');
  trigger.setAttribute('aria-haspopup', 'dialog');
  const triggerLabel = document.createElement('span');
  triggerLabel.className = 'header-trigger-label';
  triggerLabel.textContent = 'Leaderboard';
  trigger.append(triggerLabel, createHeaderIcon('trophy'));

  const dialog = document.createElement('div');
  dialog.className = 'leaderboard-dialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'leaderboard-title');

  const panel = document.createElement('div');
  panel.className = 'leaderboard-panel';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'leaderboard-close';
  close.textContent = 'Close';

  const title = document.createElement('h2');
  title.id = 'leaderboard-title';

  const titleLabel = document.createElement('span');
  titleLabel.className = 'leaderboard-title-label';
  titleLabel.textContent = 'Leaderboard';

  const titleDate = document.createElement('span');
  titleDate.className = 'leaderboard-title-date';
  title.append(titleLabel, titleDate);

  const status = document.createElement('div');
  status.className = 'leaderboard-status';
  status.setAttribute('role', 'status');
  const statusMessage = document.createElement('span');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'leaderboard-retry';
  retry.textContent = 'Leaderboard jammed. Try again later or press here to retry.';
  retry.hidden = true;
  status.append(statusMessage, retry);

  const list = document.createElement('ol');
  list.className = 'leaderboard-list';

  panel.append(close, title, status, list);
  dialog.append(panel);
  root.append(trigger, dialog);

  const background = [
    root.querySelector<HTMLElement>('#game-container'),
    root.querySelector<HTMLElement>('#word-bank'),
    root.querySelector<HTMLElement>('.start-screen'),
  ].filter((element): element is HTMLElement => element !== null);

  let entries: DailyLeaderboardEntry[] = [];
  let currentPlayer: DailyLeaderboardRankedEntry | null = null;
  let loading = false;
  let loadFailed = false;
  let activeDay = getActiveDay();
  const mobileLeaderboard = window.matchMedia('(min-width: 320px) and (max-width: 480px)');

  const render = () => {
    const rankCount = 3;
    list.classList.toggle('is-loaded', !loading);
    list.replaceChildren();
    if (loading) {
      for (let index = 0; index < rankCount; index += 1) {
        list.append(createLoadingRow(index + 1));
      }
    } else {
      for (let index = 0; index < rankCount; index += 1) {
        const rank = index + 1;
        const isCurrentPlayer = currentPlayer?.rank === rank;
        list.append(createRow(entries[index], rank, isCurrentPlayer));
        const additionalRun = isCurrentPlayer && !mobileLeaderboard.matches ? currentPlayer?.additionalRun : null;
        if (additionalRun && currentPlayer) {
          list.append(createAdditionalRunRow(additionalRun, currentPlayer.username));
        }
      }
      if (mobileLeaderboard.matches && currentPlayer?.additionalRun) {
        list.append(createAdditionalRunRow(currentPlayer.additionalRun, currentPlayer.username));
      } else if (!mobileLeaderboard.matches && currentPlayer && currentPlayer.rank > rankCount) {
        const gap = document.createElement('li');
        gap.className = 'leaderboard-gap';
        gap.textContent = '…';
        gap.setAttribute('aria-label', 'Ranks omitted');
        list.append(gap, createRow(currentPlayer, currentPlayer.rank, true));
        if (currentPlayer.additionalRun) {
          list.append(createAdditionalRunRow(currentPlayer.additionalRun, currentPlayer.username));
        }
      }
    }
    status.hidden = false;
    statusMessage.textContent = loading || loadFailed
      ? ''
      : status.dataset.message ?? (entries.length === 0 ? 'No completed runs for this day yet.' : '');
    retry.hidden = loading || !loadFailed;
  };

  const refresh = async () => {
    loading = true;
    loadFailed = false;
    status.dataset.message = '';
    render();
    try {
      const leaderboard = await loadDailyLeaderboard(activeDay);
      entries = leaderboard.entries;
      currentPlayer = leaderboard.currentPlayer;
    } catch {
      loadFailed = true;
    } finally {
      loading = false;
      render();
    }
  };

  retry.addEventListener('click', () => {
    playSound(softPress);
    close.focus();
    void refresh();
  });

  const positionDialog = () => {
    if (mobileLeaderboard.matches) return;
    const rootBounds = root.getBoundingClientRect();
    const triggerBounds = trigger.getBoundingClientRect();
    const top = triggerBounds.bottom - rootBounds.top + 12;
    const desiredRight = rootBounds.right - triggerBounds.right;
    const maxRight = Math.max(12, rootBounds.width - panel.getBoundingClientRect().width - 12);
    const right = Math.max(12, Math.min(desiredRight, maxRight));
    dialog.style.setProperty('--leaderboard-panel-top', `${top}px`);
    dialog.style.setProperty('--leaderboard-panel-right', `${right}px`);
  };

  const setOpen = (open: boolean) => {
    dialog.hidden = !open;
    for (const element of background) element.inert = open;
    if (open) {
      positionDialog();
      activeDay = getActiveDay();
      titleDate.textContent = formatLeaderboardDate(activeDay);
      pauseWpm('leaderboard');
      void refresh();
      close.focus();
    } else {
      resumeWpm('leaderboard');
      trigger.focus();
    }
  };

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
    if (!dialog.hidden && !mobileLeaderboard.matches) positionDialog();
  });
  mobileLeaderboard.addEventListener('change', () => {
    if (!dialog.hidden) render();
  });
  window.addEventListener('keydown', (event) => {
    if (dialog.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      playSound(rejectSound);
      setOpen(false);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      const focusable = retry.hidden ? [close] : [close, retry];
      const current = focusable.findIndex((button) => button === document.activeElement);
      const next = current < 0
        ? 0
        : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      focusable[next]?.focus();
    } else {
      event.stopPropagation();
    }
  }, true);
  window.addEventListener('daily-leaderboard-changed', () => {
    if (!dialog.hidden) void refresh();
  });
}

function formatLeaderboardDate(day: string): string {
  const date = dateFromUtcDay(day);
  if (!date) return day;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function createLoadingRow(rank: number): HTMLLIElement {
  const row = document.createElement('li');
  row.className = 'leaderboard-row is-loading';

  const place = document.createElement('span');
  place.className = 'leaderboard-rank';
  place.textContent = String(rank);

  const avatar = document.createElement('span');
  avatar.className = 'leaderboard-loading-avatar';
  avatar.setAttribute('aria-hidden', 'true');

  const dots = document.createElement('span');
  dots.className = 'leaderboard-loading-dots';
  dots.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < 3; index += 1) {
    const dot = document.createElement('span');
    dot.textContent = '•';
    dots.append(dot);
  }

  row.append(place, avatar, dots);
  return row;
}

function createRow(entry: DailyLeaderboardEntry | undefined, rank: number, isCurrentPlayer = false): HTMLLIElement {
  const row = document.createElement('li');
  row.className = [
    'leaderboard-row',
    entry ? '' : 'is-empty',
    isCurrentPlayer ? 'is-current-player' : '',
  ].filter(Boolean).join(' ');
  if (entry) row.addEventListener('click', () => playSound(softPress), true);

  const place = document.createElement('span');
  place.className = 'leaderboard-rank';
  place.textContent = String(rank);

  const avatar = document.createElement('span');
  avatar.className = 'leaderboard-avatar-fallback';
  avatar.textContent = entry ? entry.username.slice(0, 1).toUpperCase() : '—';

  const avatarWrap = document.createElement('span');
  avatarWrap.className = 'leaderboard-avatar-wrap';
  if (entry?.snoovatarUrl) {
    const image = document.createElement('img');
    image.className = 'leaderboard-avatar';
    image.src = entry.snoovatarUrl;
    image.alt = `${entry.username}'s Snoovatar`;
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      image.hidden = true;
      avatar.hidden = false;
    });
    avatar.hidden = true;
    avatarWrap.append(image, avatar);
  } else {
    avatarWrap.append(avatar);
  }
  row.append(place, avatarWrap);

  const details = document.createElement('div');
  details.className = 'leaderboard-details';

  const username = document.createElement('span');
  username.className = 'leaderboard-username';
  username.textContent = entry ? `u/${entry.username}` : 'Open slot';

  details.append(username);
  if (entry) {
    const scoreLine = createScoreLine(entry.score, entry.mvpWord, entry.durationMs, entry.wordsEntered, entry.wordsPerMinute);
    const mobileMvpLine = createMobileMvpLine(entry.mvpWord, entry.attemptNumber);
    const stats = document.createElement('span');
    stats.className = 'leaderboard-result';
    appendRunDetails(stats, entry.attemptNumber, entry.durationMs, entry.wordsEntered, entry.wordsPerMinute);
    details.append(scoreLine, mobileMvpLine, stats);
    const press = scoreLine.querySelector<HTMLButtonElement>('.leaderboard-press-indicator');
    if (press) row.append(press);
  } else {
    const emptyScore = document.createElement('span');
    emptyScore.className = 'leaderboard-scoreline';
    emptyScore.textContent = 'No score recorded';
    details.append(emptyScore);
  }
  row.append(details);
  if (entry) makeRowInteractive(row);
  return row;
}

function createAdditionalRunRow(run: DailyLeaderboardRun, username: string): HTMLLIElement {
  const row = document.createElement('li');
  row.className = 'leaderboard-row is-current-run';
  row.addEventListener('click', () => playSound(softPress), true);

  const marker = document.createElement('span');
  marker.className = 'leaderboard-rank';
  marker.textContent = '↳';

  const spacer = document.createElement('span');
  spacer.className = 'leaderboard-avatar-wrap';
  spacer.setAttribute('aria-hidden', 'true');

  const details = document.createElement('div');
  details.className = 'leaderboard-details';

  const label = document.createElement('span');
  label.className = 'leaderboard-username';
  label.textContent = `u/${username}`;

  const scoreLine = createScoreLine(run.score, run.mvpWord, run.durationMs, run.wordsEntered, run.wordsPerMinute);
  const mobileMvpLine = createMobileMvpLine(run.mvpWord, run.attemptNumber);
  const result = document.createElement('span');
  result.className = 'leaderboard-result';
  appendRunDetails(result, run.attemptNumber, run.durationMs, run.wordsEntered, run.wordsPerMinute);

  details.append(label, scoreLine, mobileMvpLine, result);
  row.append(marker, spacer, details);
  const press = scoreLine.querySelector<HTMLButtonElement>('.leaderboard-press-indicator');
  if (press) row.append(press);
  makeRowInteractive(row);
  return row;
}

function createScoreLine(
  score: number,
  mvpWord: string,
  durationMs: number,
  wordsEntered: number | null,
  wordsPerMinute: number | null,
): HTMLSpanElement {
  const line = document.createElement('span');
  line.className = 'leaderboard-scoreline';

  const scoreValue = document.createElement('span');
  scoreValue.className = 'leaderboard-score-value';
  scoreValue.setAttribute('aria-hidden', 'false');
  scoreValue.textContent = `Score: ${score}`;

  const desktopMvp = document.createElement('span');
  desktopMvp.className = 'leaderboard-mvp-inline';
  desktopMvp.append(document.createTextNode('· '));
  appendMvpWord(desktopMvp, mvpWord);

  const press = document.createElement('button');
  press.type = 'button';
  press.className = 'leaderboard-press-indicator';
  press.textContent = '>';
  press.setAttribute('aria-label', 'Show run details');
  press.setAttribute('aria-expanded', 'false');

  const mobileDetails = document.createElement('span');
  mobileDetails.className = 'leaderboard-mobile-metrics';
  mobileDetails.setAttribute('aria-hidden', 'true');
  appendMobileRunDetails(mobileDetails, durationMs, wordsEntered, wordsPerMinute);

  line.append(scoreValue, desktopMvp, press, mobileDetails);
  return line;
}

function createMobileMvpLine(mvpWord: string, attemptNumber: number | null): HTMLSpanElement {
  const line = document.createElement('span');
  line.className = 'leaderboard-mobile-mvp-line';

  const mvp = document.createElement('span');
  mvp.className = 'leaderboard-mobile-mvp';
  mvp.setAttribute('aria-hidden', 'false');
  appendMvpWord(mvp, mvpWord);

  const attempt = document.createElement('span');
  attempt.className = 'leaderboard-mobile-attempt';
  attempt.setAttribute('aria-hidden', 'true');
  attempt.textContent = formatAttempt(attemptNumber);

  line.append(mvp, attempt);
  return line;
}

function appendMvpWord(container: HTMLElement, mvpWord: string): void {
  container.append(document.createTextNode('MVP: '));
  const word = document.createElement('code');
  word.className = 'leaderboard-mvp-word';
  word.textContent = mvpWord || '—';

  if (mvpWord) {
    const rarity = rarityMultiplier(mvpWord);
    const rarityClass = rarity === 1.5 ? 'is-uncommon' : rarity === 2 ? 'is-rare' : rarity === 3 ? 'is-epic' : 'is-common';
    word.classList.add(rarityClass);
  }
  container.append(word);
}

function appendMobileRunDetails(
  container: HTMLElement,
  durationMs: number,
  wordsEntered: number | null,
  wordsPerMinute: number | null,
): void {
  const words = wordsEntered === null ? '—' : String(wordsEntered);
  const wpm = wordsPerMinute === null ? '—' : `${wordsPerMinute} WPM`;
  container.textContent = `${formatDurationMinutes(durationMs)} · ${words} words typed · ${wpm}`;
}

function makeRowInteractive(row: HTMLLIElement): void {
  const press = row.querySelector<HTMLButtonElement>('.leaderboard-press-indicator');
  if (!press) return;

  const scoreValue = row.querySelector<HTMLElement>('.leaderboard-score-value');
  const mobileDetails = row.querySelector<HTMLElement>('.leaderboard-mobile-metrics');
  const mobileMvp = row.querySelector<HTMLElement>('.leaderboard-mobile-mvp');
  const mobileAttempt = row.querySelector<HTMLElement>('.leaderboard-mobile-attempt');
  const isMobile = () => window.matchMedia('(min-width: 320px) and (max-width: 480px)').matches;
  const toggle = () => {
    if (row.classList.contains('is-transitioning')) return;
    if (!isMobile()) return;
    const showingDetails = !row.classList.contains('is-details-shown');
    row.classList.add('is-transitioning');
    press.setAttribute('aria-expanded', String(showingDetails));
    press.setAttribute('aria-label', showingDetails ? 'Show score and MVP' : 'Show run details');
    scoreValue?.setAttribute('aria-hidden', String(showingDetails));
    mobileDetails?.setAttribute('aria-hidden', String(!showingDetails));
    mobileMvp?.setAttribute('aria-hidden', String(showingDetails));
    mobileAttempt?.setAttribute('aria-hidden', String(!showingDetails));

    if (showingDetails) {
      row.classList.add('is-primary-exiting');
      window.setTimeout(() => {
        row.classList.remove('is-primary-exiting');
        row.classList.add('is-details-shown');
        row.classList.remove('is-transitioning');
      }, 220);
    } else {
      row.classList.add('is-secondary-exiting');
      window.setTimeout(() => {
        row.classList.remove('is-details-shown', 'is-secondary-exiting');
        row.classList.add('is-primary-preparing');
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            row.classList.remove('is-primary-preparing', 'is-transitioning');
          });
        });
      }, 220);
    }
  };

  press.addEventListener('click', (event) => {
    event.stopPropagation();
    toggle();
  });
  row.addEventListener('click', toggle);
}

function formatAttempt(attemptNumber: number | null): string {
  return `Attempt #${attemptNumber ?? '—'}`;
}

function appendRunDetails(
  container: HTMLElement,
  attemptNumber: number | null,
  durationMs: number,
  wordsEntered: number | null,
  wordsPerMinute: number | null,
): void {
  const words = wordsEntered === null ? '—' : String(wordsEntered);
  const wpm = wordsPerMinute === null ? '—' : `${wordsPerMinute} WPM`;
  container.textContent = `${formatDurationMinutes(durationMs)} · ${words} words typed · ${wpm} · ${formatAttempt(attemptNumber)}`;
}

function formatDurationMinutes(durationMs: number): string {
  const minutes = Number((durationMs / 60_000).toFixed(1));
  return `${minutes} mins`;
}
