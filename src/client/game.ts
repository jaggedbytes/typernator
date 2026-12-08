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
import { currentElapsedMs, beginWpm } from './ui/wpm';
import { recordDailyAttempt, recordDailyCompletion } from './daily-api';
import { mountGameOver } from './ui/game-over';
import { mountHud } from './ui/hud';
import { mountStartScreen } from './ui/start-screen';
import { mountArchive } from './ui/archive';
import { mountLeaderboard } from './ui/leaderboard';
import { mountSoundToggle } from './ui/sound-toggle';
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
  let dailyAttemptRequest: Promise<void> = Promise.resolve();

  const startDailyRun = () => {
    const date = dateFromUtcDay(activeDay);
    if (!date) return;
    playStore.restart(seedFromDay(date));
    beginWpm();
    beginPlayed();
    beginFaults();
    dailyAttemptRequest = recordDailyAttempt(activeDay)
      .then(() => {
        window.dispatchEvent(new Event('daily-archive-changed'));
      })
      .catch((error: unknown) => console.error('Could not save daily attempt:', error));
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
    });
  }

  const hud = document.getElementById('hud');
  if (hud) mountHud(hud, playStore);
  const bank = document.getElementById('word-bank');
  if (bank) mountWordBank(bank, playStore);
  const stage = document.getElementById('game-container');
  if (stage) {
    mountVictoryWord(stage);
    mountGlossary(stage);
  }

  const startScreen = mountStartScreen(host, startDailyRun);
  mountArchive(host, (date) => {
    activeDay = date;
    startScreen.setDate(date);
    startScreen.show();
  });
  mountLeaderboard(host, () => activeDay);
  mountSoundToggle(host);
  new Game(config);
});
