import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { Preloader } from './scenes/Preloader';
import { playStore } from './session';
import { seedFromDay } from '../shared/words/pick-bank';
import { dateFromUtcDay, utcDay } from '../shared/daily';
import { beginFaults } from './ui/faults';
import { beginPlayed, longestPlayed, mostScoredPlayed, playedWords } from './ui/played';
import { currentElapsedMs, beginWpm, pauseWpm, resumeWpm } from './ui/wpm';
import { loadDailyDay, recordDailyAttempt, recordDailyCompletion } from './daily-api';
import type { DailyArchiveEntry } from '../shared/daily';
import { mountGameOver } from './ui/game-over';
import { mountHud } from './ui/hud';
import { hasStarted, mountStartScreen } from './ui/start-screen';
import { mountArchive } from './ui/archive';
import { mountLeaderboard } from './ui/leaderboard';
import { mountSoundToggle } from './ui/sound-toggle';
import { mountHeaderMenu } from './ui/header-menu';
import { mountGlossary } from './ui/glossary';
import { mountVictoryWord } from './ui/victory-word';
import { mountWordBank } from './ui/word-bank';

const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#171a22',
  render: {
    antialias: true,
    roundPixels: true,
  },
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 800,
    height: 600,
  },
  scene: [Boot, Preloader, MainGame],
};

document.addEventListener('DOMContentLoaded', () => {
  const app = document.getElementById('app');
  const host = app ?? document.body;
  let activeDay = utcDay();
  let activeAttemptNumber: number | null = null;
  let activeDayRecord: DailyArchiveEntry | null = null;
  let activeDayRecordAvailable = false;
  let dailyAttemptRequest: Promise<number | null> = Promise.resolve(null);
  let reservedAttemptDay: string | null = null;
  let attemptGeneration = 0;
  let archiveLoadAttemptConfirmed = false;
  let showStartInstructions = () => {};

  const refreshActiveDayRecord = (date: string) => {
    if (activeDay !== date) return;
    activeDayRecord = null;
    activeDayRecordAvailable = false;
    window.dispatchEvent(new Event('typernator:daily-record-changed'));
    void loadDailyDay(date)
      .then((record) => {
        if (activeDay !== date) return;
        activeDayRecord = record;
        activeDayRecordAvailable = true;
        window.dispatchEvent(new Event('typernator:daily-record-changed'));
      })
      .catch(() => {
        if (activeDay !== date) return;
        activeDayRecord = null;
        activeDayRecordAvailable = false;
        window.dispatchEvent(new Event('typernator:daily-record-changed'));
      });
  };

  const recordAttemptForNextRun = (date: string) => {
    reservedAttemptDay = date;
    activeAttemptNumber = null;
    const generation = ++attemptGeneration;
    dailyAttemptRequest = recordDailyAttempt(date)
      .then((attempts) => {
        if (activeDay === date && generation === attemptGeneration) {
          activeAttemptNumber = attempts;
          window.dispatchEvent(new Event('daily-attempt-recorded'));
          window.dispatchEvent(new Event('daily-archive-changed'));
        }
        return attempts;
      })
      .catch((error: unknown) => {
        console.error('Could not save daily attempt:', error);
        return null;
      });
  };

  refreshActiveDayRecord(activeDay);

  const startDailyRun = () => {
    const date = dateFromUtcDay(activeDay);
    if (!date) return;
    playStore.restart(seedFromDay(date));
    beginWpm();
    beginPlayed();
    beginFaults();
    const attemptAlreadyReserved = reservedAttemptDay === activeDay;
    reservedAttemptDay = null;
    if (!attemptAlreadyReserved) recordAttemptForNextRun(activeDay);
  };

  if (app) {
    mountGameOver(app, playStore, () => showStartInstructions(), (snapshot) => {
      collapseHeader(true);
      const words = playedWords();
      const longest = longestPlayed(words);
      const mvp = mostScoredPlayed(words);
      const completedDay = activeDay;
      const attemptRequest = dailyAttemptRequest;
      const run = {
        score: snapshot.score,
        durationMs: currentElapsedMs(),
        longestWord: longest?.word ?? '',
        mvpWord: mvp?.word ?? '',
        wordsEntered: words.length,
      };
      void attemptRequest
        .then(() => recordDailyCompletion(completedDay, run))
        .then(() => {
          window.dispatchEvent(new Event('daily-archive-changed'));
          window.dispatchEvent(new Event('daily-leaderboard-changed'));
          refreshActiveDayRecord(completedDay);
        })
        .catch((error: unknown) => console.error('Could not save daily result:', error));
    }, () => activeAttemptNumber);
  }

  const hud = document.getElementById('hud');
  if (hud) mountHud(
    hud,
    playStore,
    () => activeAttemptNumber,
    () => activeDay,
    () => activeDayRecord,
    () => activeDayRecordAvailable,
    () => reservedAttemptDay === activeDay,
  );
  const bank = document.getElementById('word-bank');
  const wordBank = bank ? mountWordBank(bank, playStore) : undefined;
  const stage = document.getElementById('game-container');
  if (stage) {
    mountVictoryWord(stage);
    mountGlossary(stage);
  }

  const gameRef: { instance?: Game } = {};
  let collapseHeader: (gameOver?: boolean) => void = () => {};
  const startScreen = mountStartScreen(
    host,
    () => {
      collapseHeader();
      startDailyRun();
      gameRef.instance?.scene.resume('Game');
      wordBank?.focusInput();
    },
    () => {
      collapseHeader();
      gameRef.instance?.scene.resume('Game');
      resumeWpm('instructions');
      wordBank?.focusInput();
    },
    () => collapseHeader(true),
    () => recordAttemptForNextRun(activeDay),
  );
  showStartInstructions = () => {
    startScreen.setDate(activeDay);
    startScreen.show(false, false, true);
  };
  mountSoundToggle(host);
  mountLeaderboard(host, () => activeDay);
  let archiveOpenedDuringPause = false;
  mountArchive(host, (date) => {
    const shouldReserveAttempt = archiveLoadAttemptConfirmed;
    archiveLoadAttemptConfirmed = false;
    activeDay = date;
    activeAttemptNumber = null;
    reservedAttemptDay = null;
    attemptGeneration += 1;
    dailyAttemptRequest = Promise.resolve(null);
    refreshActiveDayRecord(date);
    window.dispatchEvent(new Event('typernator:active-day-changed'));
    startScreen.setDate(date);
    if (shouldReserveAttempt) recordAttemptForNextRun(date);
    if (hasStarted() && playStore.get().status !== 'over') {
      gameRef.instance?.scene.pause('Game');
      pauseWpm('instructions');
    }
    startScreen.show(false, false, true);
  }, (onConfirm) => {
    const shouldConfirm = archiveOpenedDuringPause;
    archiveOpenedDuringPause = false;
    if (shouldConfirm) {
      startScreen.showConfirmation(
        'Load Selected Day?',
        'Loading a new day will start a new game and count as an attempt to your current game. Are you sure?',
        () => {
          archiveLoadAttemptConfirmed = true;
          onConfirm();
        },
      );
    } else {
      onConfirm();
    }
  }, () => {
    archiveOpenedDuringPause = hasStarted() && playStore.get().status !== 'over' && startScreen.isPaused();
  }, () => activeDay);
  const headerMenu = mountHeaderMenu(host, () => {
    wordBank?.blurInput();
    const snapshot = playStore.get();
    const gameOver = snapshot.status === 'over';
    if (gameOver) return 'game-over';
    const canResume = hasStarted();
    const victoryWord = snapshot.status === 'bonus' ? snapshot.lastShot : '';
    if (canResume) {
      gameRef.instance?.scene.pause('Game');
      pauseWpm('instructions');
    }
    startScreen.show(canResume, false, false, victoryWord);
    return canResume ? 'paused' : false;
  }, () => startScreen.begin(), () => collapseHeader(true));
  window.addEventListener('typernator:show-start-navigation', () => headerMenu.showNavigation());
  collapseHeader = headerMenu.collapse;
  gameRef.instance = new Game(config);
});
