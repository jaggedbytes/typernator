/** Keep a button on the same row as the typing cursor. */
export function pinToCursor(button: HTMLElement): void {
  const place = () => {
    const caret = document.querySelector('.word-caret');
    const input = document.querySelector('.word-input');
    const target = caret instanceof HTMLElement ? caret : input;
    const app = document.getElementById('app');
    if (!(target instanceof HTMLElement) || !app) return;
    const targetBox = target.getBoundingClientRect();
    const appBox = app.getBoundingClientRect();
    const center = targetBox.top + targetBox.height / 2 - appBox.top;
    button.style.top = `${center}px`;
  };

  const watch = () => {
    place();
    const observer = new ResizeObserver(place);
    const bank = document.getElementById('word-bank');
    const list = document.querySelector('.word-bank-list');
    if (bank) observer.observe(bank);
    if (list) observer.observe(list);
    window.addEventListener('resize', place);
  };

  if (document.querySelector('.word-input')) watch();
  else requestAnimationFrame(watch);
}
