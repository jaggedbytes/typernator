import type { DailyArchiveEntry } from '../../shared/daily';
import { dateFromUtcDay } from '../../shared/daily';
import type { PlaySnapshot, PlayStore } from '../../shared/play/session';
import { hasStarted, isArchivePreviewVisible } from './start-screen';
import { beginFaults, currentFaults, subscribeFaults } from './faults';
import { beginPlayed } from './played';
import { beginWpm, currentWpm, freezeWpm, pauseWpm, resumeWpm, subscribeWpm } from './wpm';

export function mountHud(
  root: HTMLElement,
  store: PlayStore,
  getAttemptNumber: () => number | null,
  getActiveDay: () => string,
  getDayRecord: () => DailyArchiveEntry | null,
): void {
  let shown = '';
  let sawOver = false;

  const render = () => {
    const snapshot = store.get();
    if (snapshot.status === 'over') {
      freezeWpm();
      sawOver = true;
    } else if (sawOver && snapshot.status === 'play') {
      sawOver = false;
      beginWpm();
      beginPlayed();
      beginFaults();
    } else if (levelSettled(snapshot)) {
      pauseWpm();
    } else if (snapshot.status === 'play') {
      resumeWpm();
    }
    const compact = window.matchMedia('(min-width: 320px) and (max-width: 600px)').matches;
    const compactDate = window.matchMedia('(min-width: 320px) and (max-width: 480px)').matches;
    const preGame = !hasStarted() || isArchivePreviewVisible();
    const dayRecord = getDayRecord();
    const nextAttempt = (dayRecord?.attempts ?? 0) + 1;
    const attemptNumber = preGame ? nextAttempt : getAttemptNumber() ?? nextAttempt;
    const labels = preGame
      ? [`${compact ? 'AT' : 'Attempt'} #${attemptNumber}`]
      : [
          `${compact ? 'AT' : 'Attempt'} #${attemptNumber}`,
          `${compact ? 'LV' : 'Level'} ${snapshot.wave}`,
          `${compact ? 'SC' : 'Score'} ${snapshot.score}`,
          `${compact ? 'F' : 'Fault'} ${currentFaults()}`,
          `WPM ${currentWpm()}`,
        ];
    const best = preGame ? dayRecord?.best : null;
    const bestAttempt = best
      ? `Best Attempt: Attempt #${best.attemptNumber ?? '—'} · Score ${best.score} · ${formatDurationMinutes(best.durationMs)} · ${best.wordsEntered ?? 0} words typed · MVP: ${best.mvpWord || '—'}`
      : '';
    const dateLabel = formatHudDate(getActiveDay(), compactDate);
    const next = `${dateLabel}\n${labels.join('\n')}\n${bestAttempt}`;
    if (next === shown) return;
    shown = next;
    const date = document.createElement('span');
    date.className = 'hud-date';
    date.textContent = dateLabel;
    const stats = document.createElement('span');
    stats.className = preGame ? 'hud-stats is-pregame' : 'hud-stats';
    for (const label of labels) {
      const item = document.createElement('span');
      item.className = 'hud-stat';
      item.textContent = label;
      stats.append(item);
    }
    root.replaceChildren(date, stats);
    if (bestAttempt) {
      const bestLine = document.createElement('span');
      bestLine.className = 'hud-best-attempt';
      bestLine.textContent = bestAttempt;
      root.append(bestLine);
    }
  };

  store.subscribe(render);
  window.addEventListener('resize', render);
  subscribeWpm(render);
  subscribeFaults(render);
  window.addEventListener('daily-attempt-recorded', render);
  window.addEventListener('typernator:active-day-changed', render);
  window.addEventListener('typernator:daily-record-changed', render);
  window.setInterval(render, 1000);
  render();
}

function formatDurationMinutes(durationMs: number): string {
  return `${Number((durationMs / 60_000).toFixed(1))} mins`;
}

function formatHudDate(day: string, compact: boolean): string {
  const date = dateFromUtcDay(day);
  if (!date) return day;
  return new Intl.DateTimeFormat(undefined, compact
    ? { month: '2-digit', day: '2-digit', year: '2-digit', timeZone: 'UTC' }
    : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }
  ).format(date);
}

/** The clearing word is in, or the ready pause has started. Both stay off the clock. */
function levelSettled(snapshot: PlaySnapshot): boolean {
  if (snapshot.status === 'bonus') return true;
  return snapshot.status === 'play' && snapshot.bankHp > 0 && snapshot.blocks.every((block) => block.doomed);
}
