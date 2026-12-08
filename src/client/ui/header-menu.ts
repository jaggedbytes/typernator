import navigateSound from '../assets/navigate.wav';
import { playSound } from './sound';

export type HeaderMenuController = {
  collapse: () => void;
};

export function mountHeaderMenu(root: HTMLElement, onOpen: () => void): HeaderMenuController {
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
  const collapse = () => {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    menu.hidden = false;
    menu.getBoundingClientRect();
    menu.setAttribute('aria-label', 'Open menu');
    menu.setAttribute('aria-expanded', 'false');
    root.classList.add('is-header-collapsed');
    for (const control of controls) control.inert = true;
    menu.focus();
  };

  const expand = () => {
    root.classList.remove('is-header-collapsed');
    menu.setAttribute('aria-label', 'Close menu');
    menu.setAttribute('aria-expanded', 'true');
    for (const control of controls) control.inert = false;
    hideTimer = window.setTimeout(() => {
      if (!root.classList.contains('is-header-collapsed')) menu.hidden = true;
      hideTimer = 0;
    }, 420);
  };

  menu.addEventListener('click', () => {
    playSound(navigateSound);
    expand();
    onOpen();
  });

  root.append(menu);
  return { collapse };
}
