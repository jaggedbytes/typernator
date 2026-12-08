import type {
  DailyArchiveEntry,
  DailyArchivePage,
  DailyBestRun,
  DailyLeaderboardEntry,
  DailyLeaderboardRankedEntry,
  DailyLeaderboardResponse,
  DailyLeaderboardRun,
} from '../shared/daily';

export type DailyRunSubmission = Pick<DailyBestRun, 'score' | 'durationMs' | 'longestWord' | 'mvpWord' | 'wordsEntered'>;

export async function loadDailyArchive(page: number, pageSize: 3): Promise<DailyArchivePage> {
  const response = await fetch(`/api/daily/archive?page=${page}&pageSize=${pageSize}`);
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload: unknown = await response.json();
  if (!isDailyArchivePage(payload)) throw new Error('The archive response was invalid.');
  return payload;
}

export async function loadDailyDay(date: string): Promise<DailyArchiveEntry> {
  const response = await fetch(`/api/daily/archive/day?date=${encodeURIComponent(date)}`);
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload: unknown = await response.json();
  if (!isDailyArchiveEntry(payload)) throw new Error('The daily record response was invalid.');
  return payload;
}

export async function loadDailyLeaderboard(date: string): Promise<DailyLeaderboardResponse> {
  const response = await fetch(`/api/daily/leaderboard?date=${encodeURIComponent(date)}`);
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload: unknown = await response.json();
  if (!isDailyLeaderboardResponse(payload)) throw new Error('The leaderboard response was invalid.');
  return payload;
}

export async function recordDailyAttempt(date: string): Promise<number> {
  const response = await fetch('/api/daily/attempt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date }),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload: unknown = await response.json();
  if (
    typeof payload !== 'object' || payload === null || !('attempts' in payload) ||
    typeof payload.attempts !== 'number' || !Number.isSafeInteger(payload.attempts) || payload.attempts < 1
  ) {
    throw new Error('The daily attempt response was invalid.');
  }
  return payload.attempts;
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
    !('totalPages' in value) || typeof value.totalPages !== 'number' ||
    !('hasOlder' in value) || typeof value.hasOlder !== 'boolean' ||
    !('hasNewer' in value) || typeof value.hasNewer !== 'boolean' ||
    !('entries' in value) || !Array.isArray(value.entries)
  ) return false;
  return value.entries.every(isDailyArchiveEntry);
}

function isDailyLeaderboardResponse(value: unknown): value is DailyLeaderboardResponse {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'entries' in value && Array.isArray(value.entries) && value.entries.every(isDailyLeaderboardEntry) &&
    'currentPlayer' in value && (value.currentPlayer === null || isDailyLeaderboardRankedEntry(value.currentPlayer))
  );
}

function isDailyLeaderboardRankedEntry(value: unknown): value is DailyLeaderboardRankedEntry {
  return (
    isDailyLeaderboardEntry(value) && 'rank' in value &&
    typeof value.rank === 'number' && Number.isSafeInteger(value.rank) && value.rank > 0 &&
    'additionalRun' in value && (value.additionalRun === null || isDailyLeaderboardRun(value.additionalRun))
  );
}

function isDailyLeaderboardRun(value: unknown): value is DailyLeaderboardRun {
  if (typeof value !== 'object' || value === null) return false;
  return 'score' in value && typeof value.score === 'number' &&
    'mvpWord' in value && typeof value.mvpWord === 'string' &&
    'durationMs' in value && typeof value.durationMs === 'number' &&
    'wordsEntered' in value && (typeof value.wordsEntered === 'number' || value.wordsEntered === null) &&
    'attemptNumber' in value && (value.attemptNumber === null || (typeof value.attemptNumber === 'number' && Number.isSafeInteger(value.attemptNumber) && value.attemptNumber >= 1)) &&
    'wordsPerMinute' in value && (typeof value.wordsPerMinute === 'number' || value.wordsPerMinute === null);
}

function isDailyLeaderboardEntry(value: unknown): value is DailyLeaderboardEntry {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'username' in value && typeof value.username === 'string' &&
    'snoovatarUrl' in value && (typeof value.snoovatarUrl === 'string' || value.snoovatarUrl === null) &&
    'score' in value && typeof value.score === 'number' &&
    'mvpWord' in value && typeof value.mvpWord === 'string' &&
    'attemptNumber' in value && (value.attemptNumber === null || (typeof value.attemptNumber === 'number' && Number.isSafeInteger(value.attemptNumber) && value.attemptNumber >= 1)) &&
    'durationMs' in value && typeof value.durationMs === 'number' &&
    'wordsEntered' in value && (typeof value.wordsEntered === 'number' || value.wordsEntered === null) &&
    'wordsPerMinute' in value && (typeof value.wordsPerMinute === 'number' || value.wordsPerMinute === null)
  );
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
    'completedAt' in value.best && typeof value.best.completedAt === 'number' &&
    (!('mvpWord' in value.best) || typeof value.best.mvpWord === 'string') &&
    (!('wordsEntered' in value.best) || (typeof value.best.wordsEntered === 'number' && Number.isSafeInteger(value.best.wordsEntered) && value.best.wordsEntered >= 0)) &&
    (!('attemptNumber' in value.best) || (typeof value.best.attemptNumber === 'number' && Number.isSafeInteger(value.best.attemptNumber) && value.best.attemptNumber >= 1))
  );
}
