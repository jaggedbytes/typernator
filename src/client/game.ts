import { Boot } from './scenes/Boot';
import { Game as MainGame, showArchivePreview } from './scenes/Game';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { Preloader } from './scenes/Preloader';
import { playStore } from './session';
import { seedFromDay } from '../shared/words/pick-bank';
import { dateFromUtcDay, utcDay } from '../shared/daily';
import { beginFaults } from './ui/faults';
import { beginPlayed, longestPlayed, mostScoredPlayed, playedWords } from './ui/played';
import { currentElapsedMs, beginWpm, pauseWpm, resumeWpm } from './ui/wpm';
import { recordDailyAttempt, recordDailyCompletion } from './daily-api';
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
  let dailyAttemptRequest: Promise<number | null> = Promise.resolve(null);

  const startDailyRun = () => {
    const date = dateFromUtcDay(activeDay);
    if (!date) return;
    playStore.restart(seedFromDay(date));
    beginWpm();
    beginPlayed();
    beginFaults();
    activeAttemptNumber = null;
    dailyAttemptRequest = recordDailyAttempt(activeDay)
      .then((attempts) => {
        activeAttemptNumber = attempts;
        window.dispatchEvent(new Event('daily-attempt-recorded'));
        window.dispatchEvent(new Event('daily-archive-changed'));
        return attempts;
      })
      .catch((error: unknown) => {
        console.error('Could not save daily attempt:', error);
        return null;
      });
  };

  if (app) {
    mountGameOver(app, playStore, startDailyRun, (snapshot) => {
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
        })
        .catch((error: unknown) => console.error('Could not save daily result:', error));
    }, () => activeAttemptNumber);
  }

  const hud = document.getElementById('hud');
  if (hud) mountHud(hud, playStore, () => activeAttemptNumber);
  const bank = document.getElementById('word-bank');
  const wordBank = bank ? mountWordBank(bank, playStore) : undefined;
  const stage = document.getElementById('game-container');
  if (stage) {
    mountVictoryWord(stage);
    mountGlossary(stage);
  }

  const gameRef: { instance?: Game } = {};
  let collapseHeader = () => {};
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
    () => collapseHeader(),
  );
  mountSoundToggle(host);
  mountLeaderboard(host, () => activeDay);
  mountArchive(host, (date) => {
    activeDay = date;
    startScreen.setDate(date);
    if (hasStarted() && playStore.get().status !== 'over') {
      gameRef.instance?.scene.pause('Game');
      pauseWpm('instructions');
    }
    startScreen.show(false, false, true);
    showArchivePreview();
  }, (onConfirm) => {
    if (hasStarted() && playStore.get().status !== 'over') {
      startScreen.showConfirmation(
        'Load Selected Day?',
        'Loading a new day will start a new game and count as an attempt to your current game. Are you sure?',
        onConfirm,
      );
    } else {
      onConfirm();
    }
  });
  const headerMenu = mountHeaderMenu(host, () => {
    wordBank?.blurInput();
    const gameOver = playStore.get().status === 'over';
    const canResume = hasStarted() && !gameOver;
    if (canResume) {
      gameRef.instance?.scene.pause('Game');
      pauseWpm('instructions');
    }
    startScreen.show(canResume, gameOver);
    return canResume;
  }, () => startScreen.begin());
  collapseHeader = headerMenu.collapse;
  gameRef.instance = new Game(config);
});
