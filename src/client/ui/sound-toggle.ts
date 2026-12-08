import navigateSound from '../assets/navigate.wav';
import { createHeaderIcon } from './header-icon';
import { isSoundEnabled, playSound, setSoundEnabled } from './sound';

export function mountSoundToggle(root: HTMLElement): void {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'sound-trigger';
  trigger.setAttribute('aria-label', 'Sound effects');
  trigger.setAttribute('aria-pressed', String(isSoundEnabled()));

  const label = document.createElement('span');
  label.className = 'header-trigger-label';
  label.textContent = 'Sound';

  const render = () => {
    const enabled = isSoundEnabled();
    trigger.setAttribute('aria-pressed', String(enabled));
    trigger.classList.toggle('is-sound-on', enabled);
    trigger.classList.toggle('is-sound-off', !enabled);
    trigger.title = enabled ? 'Sound on' : 'Sound off';
    trigger.replaceChildren(label, createHeaderIcon(enabled ? 'volume' : 'mute'));
  };

  trigger.addEventListener('click', () => {
    const enabled = isSoundEnabled();
    setSoundEnabled(!enabled);
    if (!enabled) playSound(navigateSound);
    render();
  });
  render();
  root.append(trigger);
}
