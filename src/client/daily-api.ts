import type { DailyArchiveEntry, DailyArchivePage, DailyBestRun } from '../shared/daily';

export type DailyRunSubmission = Pick<DailyBestRun, 'score' | 'durationMs' | 'longestWord'>;

export async function loadDailyArchive(page: number): Promise<DailyArchivePage> {
  const response = await fetch(`/api/daily/archive?page=${page}`);
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload: unknown = await response.json();
  if (!isDailyArchivePage(payload)) throw new Error('The archive response was invalid.');
  return payload;
}

export async function recordDailyAttempt(date: string): Promise<void> {
  await postDaily('/api/daily/attempt', { date });
}

export async function recordDailyCompletion(date: string, run: DailyRunSubmission): Promise<void> {
  await postDaily('/api/daily/complete', { date, ...run });
}

async function postDaily(path: string, body: object): Promise<void> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (typeof payload === 'object' && payload !== null && 'message' in payload && typeof payload.message === 'string') {
      return payload.message;
    }
  } catch {
    return `Request failed (${response.status}).`;
  }
  return `Request failed (${response.status}).`;
}

function isDailyArchivePage(value: unknown): value is DailyArchivePage {
  if (typeof value !== 'object' || value === null) return false;
  if (
    !('installDay' in value) || typeof value.installDay !== 'string' ||
    !('today' in value) || typeof value.today !== 'string' ||
    !('page' in value) || typeof value.page !== 'number' ||
    !('hasOlder' in value) || typeof value.hasOlder !== 'boolean' ||
    !('hasNewer' in value) || typeof value.hasNewer !== 'boolean' ||
    !('entries' in value) || !Array.isArray(value.entries)
  ) return false;
  return value.entries.every(isDailyArchiveEntry);
}

function isDailyArchiveEntry(value: unknown): value is DailyArchiveEntry {
  if (typeof value !== 'object' || value === null) return false;
  if (!('date' in value) || !('attempts' in value) || !('best' in value)) return false;
  if (typeof value.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return false;
  if (typeof value.attempts !== 'number') return false;
  if (value.best === null) return true;
  if (typeof value.best !== 'object' || value.best === null) return false;
  return (
    'score' in value.best && typeof value.best.score === 'number' &&
    'durationMs' in value.best && typeof value.best.durationMs === 'number' &&
    'longestWord' in value.best && typeof value.best.longestWord === 'string' &&
    'completedAt' in value.best && typeof value.best.completedAt === 'number'
  );
}
