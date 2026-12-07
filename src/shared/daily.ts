export type DailyBestRun = {
  score: number;
  durationMs: number;
  longestWord: string;
  mvpWord?: string;
  completedAt: number;
  wordsEntered?: number;
  attemptNumber?: number;
};

export type DailyArchiveEntry = {
  date: string;
  attempts: number;
  best: DailyBestRun | null;
};

export type DailyArchivePage = {
  installDay: string;
  today: string;
  page: number;
  totalPages: number;
  hasOlder: boolean;
  hasNewer: boolean;
  entries: DailyArchiveEntry[];
};

export type DailyLeaderboardEntry = {
  username: string;
  snoovatarUrl: string | null;
  score: number;
  mvpWord: string;
  attemptNumber: number | null;
  durationMs: number;
  wordsEntered: number | null;
  wordsPerMinute: number | null;
};

export type DailyLeaderboardRun = Pick<DailyBestRun, 'score' | 'durationMs'> & {
  mvpWord: string;
  attemptNumber: number | null;
  wordsEntered: number | null;
  wordsPerMinute: number | null;
};

export type DailyLeaderboardRankedEntry = DailyLeaderboardEntry & {
  rank: number;
  additionalRun: DailyLeaderboardRun | null;
};

export type DailyLeaderboardResponse = {
  entries: DailyLeaderboardEntry[];
  currentPlayer: DailyLeaderboardRankedEntry | null;
};

export function utcDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function dateFromUtcDay(day: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || utcDay(date) !== day ? undefined : date;
}

export function isUtcDay(day: string): boolean {
  return dateFromUtcDay(day) !== undefined;
}

export function daysBetweenUtcDays(earlier: string, later: string): number | undefined {
  const first = dateFromUtcDay(earlier);
  const second = dateFromUtcDay(later);
  if (!first || !second || second < first) return undefined;
  return Math.floor((second.getTime() - first.getTime()) / 86_400_000);
}
