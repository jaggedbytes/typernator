import type { DailyArchiveEntry } from '../../shared/daily';
import { dateFromUtcDay, utcDay } from '../../shared/daily';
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
  isDayRecordAvailable: () => boolean,
  isUpcomingAttemptReserved: () => boolean = () => false,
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
    const attemptLabel = compact ? 'AT' : 'Attempt';
    const scoreLabel = compact ? 'SC' : 'Score';
    const nextAttempt = isDayRecordAvailable() ? (dayRecord?.attempts ?? 0) + 1 : null;
    const attemptNumber = preGame
      ? isUpcomingAttemptReserved() ? getAttemptNumber() ?? nextAttempt : nextAttempt
      : getAttemptNumber() ?? nextAttempt;
    const labels = preGame
      ? [`${attemptLabel} #${attemptNumber ?? '..'}`]
      : [
          `${attemptLabel} #${attemptNumber ?? '..'}`,
          `${compact ? 'LV' : 'Level'} ${snapshot.wave}`,
          `${scoreLabel} ${snapshot.score}`,
          `${compact ? 'F' : 'Fault'} ${currentFaults()}`,
          `WPM ${currentWpm()}`,
        ];
    const best = preGame ? dayRecord?.best : null;
    const bestAttempt = best
      ? `Best ${compact ? 'AT' : 'Attempt'}: #${best.attemptNumber ?? '—'} · ${scoreLabel} ${best.score}`
      : '';
    if (bestAttempt) labels.push(bestAttempt);
    const activeDay = getActiveDay();
    const dateLabel = formatHudDate(activeDay, compactDate);
    const showReplayIcon = activeDay !== utcDay() || isArchivePreviewVisible();
    const next = `${showReplayIcon}\n${dateLabel}\n${labels.join('\n')}`;
    if (next === shown) return;
    shown = next;
    const date = document.createElement('span');
    date.className = 'hud-date';
    if (showReplayIcon) {
      const replayIcon = document.createElement('span');
      replayIcon.className = 'hud-date-replay';
      replayIcon.textContent = '↻';
      replayIcon.setAttribute('aria-hidden', 'true');
      date.append(replayIcon);
    }
    const dateText = document.createElement('span');
    dateText.textContent = dateLabel;
    date.append(dateText);
    const stats = document.createElement('span');
    stats.className = preGame ? 'hud-stats is-pregame' : 'hud-stats';
    for (const label of labels) {
      const item = document.createElement('span');
      item.className = label === bestAttempt ? 'hud-stat is-best-attempt' : 'hud-stat';
      item.textContent = label;
      stats.append(item);
    }
    root.replaceChildren(date, stats);
  };

  store.subscribe(render);
  window.addEventListener('resize', render);
  subscribeWpm(render);
  subscribeFaults(render);
  window.addEventListener('daily-attempt-recorded', render);
  window.addEventListener('typernator:active-day-changed', render);
  window.addEventListener('typernator:show-archive-preview', render);
  window.addEventListener('typernator:daily-record-changed', render);
  window.setInterval(render, 1000);
  render();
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
