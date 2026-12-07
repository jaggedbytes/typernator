import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DecrementResponse,
  IncrementResponse,
  InitResponse,
} from '../../shared/api';
import type { DailyArchiveEntry, DailyArchivePage, DailyBestRun } from '../../shared/daily';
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
const INSTALLATION_META_KEY = 'typernator:meta';
const INSTALL_DAY_FIELD = 'dailyInstallDay';
const ARCHIVE_PAGE_SIZE = 7;

api.get('/daily/archive', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json<ErrorResponse>({ status: 'error', message: 'Sign in to view your archive.' }, 401);

  const requestedPage = Number(c.req.query('page') ?? '0');
  if (!Number.isInteger(requestedPage) || requestedPage < 0) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid archive page.' }, 400);
  }

  try {
    const installDay = await getInstallationDay();
    const today = utcDay();
    const daysSinceInstall = daysBetweenUtcDays(installDay, today);
    if (daysSinceInstall === undefined) throw new Error('Installation date is invalid.');
    const totalDays = daysSinceInstall + 1;
    const totalPages = Math.ceil(totalDays / ARCHIVE_PAGE_SIZE);
    if (requestedPage >= totalPages) {
      return c.json<ErrorResponse>({ status: 'error', message: 'That archive page is outside this installation.' }, 400);
    }

    const todayDate = new Date(`${today}T00:00:00.000Z`);
    const dates = Array.from({ length: ARCHIVE_PAGE_SIZE }, (_, index) => {
      const offset = requestedPage * ARCHIVE_PAGE_SIZE + index;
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
      hasOlder: (requestedPage + 1) * ARCHIVE_PAGE_SIZE < totalDays,
      hasNewer: requestedPage > 0,
      entries,
    };
    return c.json(response);
  } catch (error) {
    console.error('Daily archive read failed:', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not load your archive.' }, 500);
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
  }>().catch(() => null);
  const { date, score, durationMs, longestWord } = body ?? {};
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
    (longestWord !== '' && !DICTIONARY.includes(longestWord))
  ) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid completed-run details.' }, 400);
  }

  const candidate: DailyBestRun = {
    score,
    durationMs: Math.round(durationMs),
    longestWord,
    completedAt: Date.now(),
  };
  try {
    const installDay = await getInstallationDay();
    if (date < installDay) {
      return c.json<ErrorResponse>({ status: 'error', message: 'This day predates the subreddit installation.' }, 400);
    }
    const best = await saveBestRun(userId, date, candidate);
    return c.json({ date, best });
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
      typeof value.completedAt !== 'number'
    ) return null;
    return {
      score: value.score,
      durationMs: value.durationMs,
      longestWord: value.longestWord,
      completedAt: value.completedAt,
    };
  } catch {
    return null;
  }
}

async function saveBestRun(userId: string, date: string, candidate: DailyBestRun): Promise<DailyBestRun> {
  const key = dailyBestKey(userId);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transaction = await redis.watch(key);
    const previous = parseBestRun(await redis.hGet(key, date));
    if (previous && !isBetterRun(candidate, previous)) {
      await transaction.unwatch();
      return previous;
    }
    await transaction.multi();
    await transaction.hSet(key, { [date]: JSON.stringify(candidate) });
    const saved = await transaction.exec();
    if (saved !== null) return candidate;
  }
  throw new Error('Concurrent daily result update; retry the request.');
}

function isBetterRun(candidate: DailyBestRun, previous: DailyBestRun): boolean {
  return candidate.score > previous.score ||
    (candidate.score === previous.score && candidate.durationMs < previous.durationMs);
}
