import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DecrementResponse,
  IncrementResponse,
  InitResponse,
} from '../../shared/api';
import type {
  DailyArchiveEntry,
  DailyArchivePage,
  DailyBestRun,
  DailyLeaderboardEntry,
  DailyLeaderboardRankedEntry,
} from '../../shared/daily';
import { daysBetweenUtcDays, isUtcDay, utcDay } from '../../shared/daily';
import { DICTIONARY } from '../../shared/words/dictionary';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

const dailyAttemptsKey = (userId: string) => `typernator:daily:attempts:${userId}`;
const dailyBestKey = (userId: string) => `typernator:daily:best:${userId}`;
const dailyLeaderboardScoresKey = (date: string) => `typernator:daily:leaderboard:scores:${date}`;
const dailyLeaderboardPlayersKey = (date: string) => `typernator:daily:leaderboard:players:${date}`;
const dailyLeaderboardRecentRunsKey = (date: string) => `typernator:daily:leaderboard:recent-runs:${date}`;
const INSTALLATION_META_KEY = 'typernator:meta';
const INSTALL_DAY_FIELD = 'dailyInstallDay';
const ARCHIVE_PAGE_SIZE = 3;

api.get('/daily/archive', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<ErrorResponse>({ status: 'error', message: 'Sign in to view your archive.' }, 401);

  const requestedPage = Number(c.req.query('page') ?? '0');
  const requestedPageSize = Number(c.req.query('pageSize') ?? ARCHIVE_PAGE_SIZE);
  if (!Number.isInteger(requestedPage) || requestedPage < 0) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid archive page.' }, 400);
  }
  if (requestedPageSize !== ARCHIVE_PAGE_SIZE) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid archive page size.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    const today = utcDay();
    const daysSinceInstall = daysBetweenUtcDays(installDay, today);
    if (daysSinceInstall === undefined) throw new Error('Installation date is invalid.');
    const totalDays = daysSinceInstall + 1;
    const totalPages = Math.ceil(totalDays / requestedPageSize);
    if (requestedPage >= totalPages) {
      return c.json<ErrorResponse>({ status: 'error', message: 'That archive page is outside this installation.' }, 400);
    }

    const todayDate = new Date(`${today}T00:00:00.000Z`);
    const dates = Array.from({ length: requestedPageSize }, (_, index) => {
      const offset = requestedPage * requestedPageSize + index;
      return utcDay(new Date(todayDate.getTime() - offset * 86_400_000));
    }).filter((date) => date >= installDay);

    const entries: DailyArchiveEntry[] = await Promise.all(dates.map(async (date) => {
      const [attemptValue, bestValue] = await Promise.all([
        redis.hGet(dailyAttemptsKey(userId), date),
        redis.hGet(dailyBestKey(userId), date),
      ]);
      return {
        date,
        attempts: Math.max(0, Number.parseInt(attemptValue ?? '0', 10) || 0),
        best: parseBestRun(bestValue),
      };
    }));

    const response: DailyArchivePage = {
      installDay,
      today,
      page: requestedPage,
      totalPages,
      hasOlder: (requestedPage + 1) * requestedPageSize < totalDays,
      hasNewer: requestedPage > 0,
      entries,
    };
    return c.json(response);
  } catch (error) {
    console.error('Daily archive read failed:', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not load your archive.' }, 500);
  }
});

api.get('/daily/archive/day', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<ErrorResponse>({ status: 'error', message: 'Sign in to view your archive.' }, 401);

  const date = c.req.query('date');
  if (!date || !isUtcDay(date) || date > utcDay()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'A valid past or current UTC date is required.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    if (date < installDay) {
      return c.json<ErrorResponse>({ status: 'error', message: 'This day predates the subreddit installation.' }, 400);
    }
    const [attemptValue, bestValue] = await Promise.all([
      redis.hGet(dailyAttemptsKey(userId), date),
      redis.hGet(dailyBestKey(userId), date),
    ]);
    const entry: DailyArchiveEntry = {
      date,
      attempts: Math.max(0, Number.parseInt(attemptValue ?? '0', 10) || 0),
      best: parseBestRun(bestValue),
    };
    return c.json(entry);
  } catch (error) {
    console.error(`Daily record read failed for ${date}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not load this day’s record.' }, 500);
  }
});

api.get('/daily/leaderboard', async (c) => {
  const date = c.req.query('date');
  if (!date || !isUtcDay(date) || date > utcDay()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'A valid past or current UTC date is required.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    if (date < installDay) {
      return c.json<ErrorResponse>({ status: 'error', message: 'This day predates the subreddit installation.' }, 400);
    }
    const scoresKey = dailyLeaderboardScoresKey(date);
    const playersKey = dailyLeaderboardPlayersKey(date);
    const userId = context.userId;
    const [ranked, totalPlayers, ascendingRank] = await Promise.all([
      redis.zRange(scoresKey, 0, 4, { by: 'rank', reverse: true }),
      userId ? redis.zCard(scoresKey) : Promise.resolve(0),
      userId ? redis.zRank(scoresKey, userId) : Promise.resolve(undefined),
    ]);
    const entries = (await Promise.all(ranked.map(async ({ member }) => {
      const record = parseDailyLeaderboardRecord(await redis.hGet(playersKey, member));
      if (!record) return undefined;
      return {
        username: record.username,
        snoovatarUrl: record.snoovatarUrl,
        score: record.score,
        mvpWord: record.mvpWord,
        attemptNumber: record.attemptNumber ?? null,
        durationMs: record.durationMs,
        wordsEntered: record.wordsEntered ?? null,
        wordsPerMinute: wordsPerMinute(record.wordsEntered, record.durationMs),
      } satisfies DailyLeaderboardEntry;
    }))).filter((entry): entry is DailyLeaderboardEntry => entry !== undefined);

    const currentPlayerRank = ascendingRank === undefined ? undefined : totalPlayers - ascendingRank;
    const [rawCurrentPlayerRecord, rawRecentRun] = userId && currentPlayerRank !== undefined
      ? await Promise.all([
          redis.hGet(playersKey, userId),
          redis.hGet(dailyLeaderboardRecentRunsKey(date), userId),
        ])
      : [undefined, undefined];
    const currentPlayerRecord = parseDailyLeaderboardRecord(rawCurrentPlayerRecord);
    const recentRunRecord = parseDailyLeaderboardRecentRun(rawRecentRun);
    const currentPlayer = currentPlayerRecord && currentPlayerRank !== undefined
      ? {
          username: currentPlayerRecord.username,
          snoovatarUrl: currentPlayerRecord.snoovatarUrl,
          score: currentPlayerRecord.score,
          mvpWord: currentPlayerRecord.mvpWord,
          attemptNumber: currentPlayerRecord.attemptNumber ?? null,
          durationMs: currentPlayerRecord.durationMs,
          wordsEntered: currentPlayerRecord.wordsEntered ?? null,
          wordsPerMinute: wordsPerMinute(currentPlayerRecord.wordsEntered, currentPlayerRecord.durationMs),
          rank: currentPlayerRank,
          additionalRun: recentRunRecord && !recentRunRecord.isBest
            ? {
                score: recentRunRecord.run.score,
                mvpWord: recentRunRecord.run.mvpWord ?? '',
                durationMs: recentRunRecord.run.durationMs,
                attemptNumber: recentRunRecord.run.attemptNumber ?? null,
                wordsEntered: recentRunRecord.run.wordsEntered ?? null,
                wordsPerMinute: wordsPerMinute(recentRunRecord.run.wordsEntered, recentRunRecord.run.durationMs),
              }
            : null,
        } satisfies DailyLeaderboardRankedEntry
      : null;
    return c.json({ date, entries, currentPlayer });
  } catch (error) {
    console.error(`Daily leaderboard read failed for ${date}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not load this leaderboard.' }, 500);
  }
});

api.post('/daily/attempt', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<ErrorResponse>({ status: 'error', message: 'Sign in to save your attempts.' }, 401);

  const body = await c.req.json<{ date?: unknown }>().catch(() => null);
  const date = body?.date;
  if (typeof date !== 'string' || !isUtcDay(date) || date > utcDay()) {
    return c.json<ErrorResponse>({ status: 'error', message: 'A valid past or current UTC date is required.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    if (date < installDay) {
      return c.json<ErrorResponse>({ status: 'error', message: 'This day predates the subreddit installation.' }, 400);
    }
    const attempts = await redis.hIncrBy(dailyAttemptsKey(userId), date, 1);
    return c.json({ date, attempts });
  } catch (error) {
    console.error(`Daily attempt save failed for ${date}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not save this attempt.' }, 500);
  }
});

api.post('/daily/complete', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<ErrorResponse>({ status: 'error', message: 'Sign in to save completed runs.' }, 401);

  const body = await c.req.json<{
    date?: unknown;
    score?: unknown;
    durationMs?: unknown;
    longestWord?: unknown;
    mvpWord?: unknown;
    wordsEntered?: unknown;
  }>().catch(() => null);
  const { date, score, durationMs, longestWord, mvpWord, wordsEntered } = body ?? {};
  if (
    typeof date !== 'string' ||
    !isUtcDay(date) ||
    date > utcDay() ||
    typeof score !== 'number' ||
    !Number.isSafeInteger(score) ||
    score < 0 ||
    typeof durationMs !== 'number' ||
    !Number.isFinite(durationMs) ||
    durationMs < 0 ||
    durationMs > 24 * 60 * 60 * 1000 ||
    typeof longestWord !== 'string' ||
    (longestWord !== '' && !DICTIONARY.includes(longestWord)) ||
    (mvpWord !== undefined && (
      typeof mvpWord !== 'string' || (mvpWord !== '' && !DICTIONARY.includes(mvpWord))
    )) ||
    (wordsEntered !== undefined && (
      typeof wordsEntered !== 'number' || !Number.isSafeInteger(wordsEntered) || wordsEntered < 0 || wordsEntered > 1_000_000
    ))
  ) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid completed-run details.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    if (date < installDay) {
      return c.json<ErrorResponse>({ status: 'error', message: 'This day predates the subreddit installation.' }, 400);
    }
    const attemptNumber = Math.max(1, parseAttemptCount(await redis.hGet(dailyAttemptsKey(userId), date)));
    const candidate: DailyBestRun = {
      score,
      durationMs: Math.round(durationMs),
      longestWord,
      mvpWord: typeof mvpWord === 'string' ? mvpWord : '',
      completedAt: Date.now(),
      wordsEntered: typeof wordsEntered === 'number' ? wordsEntered : 0,
      attemptNumber,
    };
    const result = await saveBestRun(userId, date, candidate);
    await Promise.all([
      updateDailyLeaderboard(userId, date, result.best),
      saveDailyLeaderboardRecentRun(userId, date, candidate, result.updated),
    ]);
    return c.json({ date, best: result.best });
  } catch (error) {
    console.error(`Daily result save failed for ${date}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not save this completed run.' }, 500);
  }
});

async function getInstallationDay(): Promise<string> {
  const stored = await redis.hGet(INSTALLATION_META_KEY, INSTALL_DAY_FIELD);
  if (stored && isUtcDay(stored)) return stored;
  const today = utcDay();
  await redis.hSetNX(INSTALLATION_META_KEY, INSTALL_DAY_FIELD, today);
  const initialized = await redis.hGet(INSTALLATION_META_KEY, INSTALL_DAY_FIELD);
  return initialized && isUtcDay(initialized) ? initialized : today;
}

type SaveBestRunResult = { best: DailyBestRun; updated: boolean };

type DailyLeaderboardRecord = {
  username: string;
  snoovatarUrl: string | null;
  score: number;
  durationMs: number;
  mvpWord: string;
  wordsEntered?: number;
  attemptNumber?: number;
};

type DailyLeaderboardRecentRunRecord = {
  run: DailyBestRun;
  isBest: boolean;
};

function parseDailyLeaderboardRecord(raw: string | undefined): DailyLeaderboardRecord | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    if (
      !('username' in value) || typeof value.username !== 'string' ||
      !('snoovatarUrl' in value) || (typeof value.snoovatarUrl !== 'string' && value.snoovatarUrl !== null) ||
      !('score' in value) || typeof value.score !== 'number' ||
      !('durationMs' in value) || typeof value.durationMs !== 'number' ||
      (!('mvpWord' in value) && !('longestWord' in value)) ||
      ('mvpWord' in value && typeof value.mvpWord !== 'string') ||
      ('longestWord' in value && typeof value.longestWord !== 'string') ||
      ('wordsEntered' in value && (typeof value.wordsEntered !== 'number' || !Number.isSafeInteger(value.wordsEntered) || value.wordsEntered < 0)) ||
      ('attemptNumber' in value && (typeof value.attemptNumber !== 'number' || !Number.isSafeInteger(value.attemptNumber) || value.attemptNumber < 1))
    ) return null;
    return {
      username: value.username,
      snoovatarUrl: value.snoovatarUrl,
      score: value.score,
      durationMs: value.durationMs,
      mvpWord: 'mvpWord' in value && typeof value.mvpWord === 'string' ? value.mvpWord : '',
      ...('wordsEntered' in value && typeof value.wordsEntered === 'number' ? { wordsEntered: value.wordsEntered } : {}),
      ...('attemptNumber' in value && typeof value.attemptNumber === 'number' ? { attemptNumber: value.attemptNumber } : {}),
    };
  } catch {
    return null;
  }
}

function parseDailyLeaderboardRecentRun(raw: string | undefined): DailyLeaderboardRecentRunRecord | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null || !('run' in value) || !('isBest' in value)) return null;
    if (typeof value.isBest !== 'boolean') return null;
    const run = parseBestRun(JSON.stringify(value.run));
    return run ? { run, isBest: value.isBest } : null;
  } catch {
    return null;
  }
}

async function saveDailyLeaderboardRecentRun(
  userId: string,
  date: string,
  run: DailyBestRun,
  isBest: boolean,
): Promise<void> {
  const key = dailyLeaderboardRecentRunsKey(date);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transaction = await redis.watch(key);
    const previous = parseDailyLeaderboardRecentRun(await redis.hGet(key, userId));
    if (previous && previous.run.completedAt > run.completedAt) {
      await transaction.unwatch();
      return;
    }
    await transaction.multi();
    await transaction.hSet(key, { [userId]: JSON.stringify({ run, isBest }) });
    const saved = await transaction.exec();
    if (saved !== null) return;
  }
  throw new Error('Concurrent leaderboard run update; retry the request.');
}

async function updateDailyLeaderboard(userId: string, date: string, best: DailyBestRun): Promise<void> {
  const scoresKey = dailyLeaderboardScoresKey(date);
  const playersKey = dailyLeaderboardPlayersKey(date);
  const username = await reddit.getCurrentUsername();
  if (!username) throw new Error('Current Reddit username is unavailable.');
  const snoovatarUrl = (await reddit.getSnoovatarUrl(username)) ?? null;
  const record: DailyLeaderboardRecord = {
    username,
    snoovatarUrl,
    score: best.score,
    durationMs: best.durationMs,
    mvpWord: best.mvpWord ?? '',
    wordsEntered: best.wordsEntered,
    attemptNumber: best.attemptNumber,
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transaction = await redis.watch(scoresKey, playersKey);
    const [storedScore, rawRecord] = await Promise.all([
      redis.zScore(scoresKey, userId),
      redis.hGet(playersKey, userId),
    ]);
    const storedRecord = parseDailyLeaderboardRecord(rawRecord);
    if (
      storedScore !== undefined &&
      (storedScore > best.score ||
        (storedScore === best.score && storedRecord?.durationMs !== undefined && storedRecord.durationMs < best.durationMs))
    ) {
      await transaction.unwatch();
      return;
    }
    if (
      storedScore === best.score &&
      storedRecord?.durationMs === best.durationMs &&
      storedRecord?.mvpWord === (best.mvpWord ?? '')
    ) {
      await transaction.unwatch();
      return;
    }

    await transaction.multi();
    await transaction.hSet(playersKey, { [userId]: JSON.stringify(record) });
    await transaction.zAdd(scoresKey, { member: userId, score: best.score });
    const saved = await transaction.exec();
    if (saved !== null) return;
  }
  throw new Error('Concurrent leaderboard update; retry the request.');
}

function parseAttemptCount(raw: string | undefined): number {
  return Math.max(0, Number.parseInt(raw ?? '0', 10) || 0);
}

function wordsPerMinute(wordsEntered: number | undefined, durationMs: number): number | null {
  if (wordsEntered === undefined) return null;
  if (wordsEntered <= 0 || durationMs <= 0) return 0;
  return Math.round((wordsEntered * 60_000) / durationMs);
}

function parseBestRun(raw: string | undefined): DailyBestRun | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    if (!('score' in value) || !('durationMs' in value) || !('longestWord' in value) || !('completedAt' in value)) return null;
    if (
      typeof value.score !== 'number' ||
      typeof value.durationMs !== 'number' ||
      typeof value.longestWord !== 'string' ||
      ('mvpWord' in value && typeof value.mvpWord !== 'string') ||
      typeof value.completedAt !== 'number' ||
      ('wordsEntered' in value && (typeof value.wordsEntered !== 'number' || !Number.isSafeInteger(value.wordsEntered) || value.wordsEntered < 0)) ||
      ('attemptNumber' in value && (typeof value.attemptNumber !== 'number' || !Number.isSafeInteger(value.attemptNumber) || value.attemptNumber < 1))
    ) return null;
    return {
      score: value.score,
      durationMs: value.durationMs,
      longestWord: value.longestWord,
      ...( 'mvpWord' in value && typeof value.mvpWord === 'string' ? { mvpWord: value.mvpWord } : {}),
      completedAt: value.completedAt,
      ...('wordsEntered' in value && typeof value.wordsEntered === 'number' ? { wordsEntered: value.wordsEntered } : {}),
      ...('attemptNumber' in value && typeof value.attemptNumber === 'number' ? { attemptNumber: value.attemptNumber } : {}),
    };
  } catch {
    return null;
  }
}

async function saveBestRun(userId: string, date: string, candidate: DailyBestRun): Promise<SaveBestRunResult> {
  const key = dailyBestKey(userId);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transaction = await redis.watch(key);
    const previous = parseBestRun(await redis.hGet(key, date));
    if (previous && !isBetterRun(candidate, previous)) {
      await transaction.unwatch();
      return { best: previous, updated: false };
    }
    const bestCandidate = previous && candidate.score === previous.score
      ? { ...candidate, attemptNumber: previous.attemptNumber }
      : candidate;
    await transaction.multi();
    await transaction.hSet(key, { [date]: JSON.stringify(bestCandidate) });
    const saved = await transaction.exec();
    if (saved !== null) return { best: bestCandidate, updated: true };
  }
  throw new Error('Concurrent daily result update; retry the request.');
}

function isBetterRun(candidate: DailyBestRun, previous: DailyBestRun): boolean {
  return candidate.score > previous.score ||
    (candidate.score === previous.score && candidate.durationMs < previous.durationMs);
}
