import navigateSound from '../assets/navigate.wav';
import { playSound } from './sound';

export type HeaderMenuController = {
  collapse: (gameOver?: boolean) => void;
  showNavigation: () => void;
};

type HeaderMenuOpenState = false | 'paused' | 'game-over';

export function mountHeaderMenu(
  root: HTMLElement,
  onOpen: () => HeaderMenuOpenState,
  onResume: () => void,
  onGoBack: () => void,
): HeaderMenuController {
  const controls = Array.from(root.querySelectorAll<HTMLButtonElement>(
    '.archive-trigger, .leaderboard-trigger, .sound-trigger',
  ));
  const menu = document.createElement('button');
  menu.type = 'button';
  menu.className = 'header-menu-toggle';
  menu.hidden = true;
  menu.setAttribute('aria-label', 'Open menu');
  menu.setAttribute('aria-expanded', 'false');

  const tail = document.createElement('span');
  tail.className = 'header-menu-tail';
  tail.setAttribute('aria-hidden', 'true');
  const circle = document.createElement('span');
  circle.className = 'header-menu-circle';
  circle.setAttribute('aria-hidden', 'true');

  const icon = document.createElement('span');
  icon.className = 'header-menu-icon';
  icon.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < 3; index += 1) {
    icon.append(document.createElement('span'));
  }
  menu.append(tail, circle, icon);

  let hideTimer = 0;
  let isPaused = false;
  let isGameOver = false;
  const collapse = (gameOver = false) => {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    menu.hidden = false;
    menu.getBoundingClientRect();
    isPaused = false;
    isGameOver = false;
    root.classList.remove('is-header-paused', 'is-header-game-over');
    icon.classList.remove('is-play', 'is-back', 'is-hamburger');
    if (gameOver) icon.classList.add('is-hamburger');
    menu.setAttribute('aria-label', 'Open menu');
    menu.setAttribute('aria-expanded', 'false');
    root.classList.add('is-header-collapsed');
    for (const control of controls) control.inert = true;
    menu.focus();
  };

  const showNavigation = () => {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    isPaused = false;
    isGameOver = false;
    root.classList.remove('is-header-collapsed', 'is-header-paused', 'is-header-game-over');
    icon.classList.remove('is-play', 'is-back', 'is-hamburger');
    menu.hidden = true;
    menu.setAttribute('aria-label', 'Open menu');
    menu.setAttribute('aria-expanded', 'false');
    for (const control of controls) control.inert = false;
  };

  const expand = () => {
    root.classList.remove('is-header-collapsed', 'is-header-paused', 'is-header-game-over');
    icon.classList.remove('is-play', 'is-back', 'is-hamburger');
    menu.setAttribute('aria-expanded', 'true');
    for (const control of controls) control.inert = false;
    const openState = onOpen();
    isPaused = openState === 'paused';
    isGameOver = openState === 'game-over';
    if (isPaused) {
      root.classList.add('is-header-paused');
      icon.classList.add('is-play');
      menu.setAttribute('aria-label', 'Resume game');
      return;
    }
    if (isGameOver) {
      root.classList.add('is-header-game-over');
      icon.classList.add('is-back');
      menu.setAttribute('aria-label', 'Go back to Game Over');
      return;
    }
    menu.setAttribute('aria-label', 'Close menu');
    hideTimer = window.setTimeout(() => {
      if (!root.classList.contains('is-header-collapsed')) menu.hidden = true;
      hideTimer = 0;
    }, 420);
  };

  menu.addEventListener('click', () => {
    if (isPaused) {
      onResume();
      return;
    }
    if (isGameOver) {
      playSound(navigateSound);
      onGoBack();
      return;
    }
    playSound(navigateSound);
    expand();
  });

  root.append(menu);
  return { collapse, showNavigation };
}
