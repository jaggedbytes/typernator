import navigateSound from '../assets/navigate.wav';
import { playSound } from './sound';

export type HeaderMenuController = {
  collapse: () => void;
};

export function mountHeaderMenu(
  root: HTMLElement,
  onOpen: () => boolean,
  onResume: () => void,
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
  for (let index = 0; index < 2; index += 1) {
    icon.append(document.createElement('span'));
  }
  menu.append(tail, circle, icon);

  let hideTimer = 0;
  let isPaused = false;
  const collapse = () => {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    menu.hidden = false;
    menu.getBoundingClientRect();
    isPaused = false;
    root.classList.remove('is-header-paused');
    icon.classList.remove('is-play');
    menu.setAttribute('aria-label', 'Open menu');
    menu.setAttribute('aria-expanded', 'false');
    root.classList.add('is-header-collapsed');
    for (const control of controls) control.inert = true;
    menu.focus();
  };

  const expand = () => {
    root.classList.remove('is-header-collapsed');
    menu.setAttribute('aria-expanded', 'true');
    for (const control of controls) control.inert = false;
    isPaused = onOpen();
    if (isPaused) {
      root.classList.add('is-header-paused');
      icon.classList.add('is-play');
      menu.setAttribute('aria-label', 'Resume game');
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
    playSound(navigateSound);
    expand();
  });

  root.append(menu);
  return { collapse };
}
