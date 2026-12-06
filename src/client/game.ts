import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { Preloader } from './scenes/Preloader';
import { playStore } from './session';
import { mountGameOver } from './ui/game-over';
import { mountHud } from './ui/hud';
import { mountStartScreen } from './ui/start-screen';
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
  if (app) mountGameOver(app, playStore);
  const hud = document.getElementById('hud');
  if (hud) mountHud(hud, playStore);
  const bank = document.getElementById('word-bank');
  if (bank) mountWordBank(bank, playStore);
  const stage = document.getElementById('game-container');
  if (stage) {
    mountVictoryWord(stage);
    mountGlossary(stage);
  }
  mountStartScreen(app ?? document.body);
  new Game(config);
});
