export type HeaderIconName = 'archive' | 'trophy' | 'volume' | 'mute';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const ICON_PATHS: Record<HeaderIconName, string> = {
  trophy: 'M7 3h10v4a5 5 0 0 1-10 0V3ZM7 5H4v2a5 5 0 0 0 5 5m8-7h3v2a5 5 0 0 1-5 5M12 12v4m-3 4h6m-5-4h4v4h-4z',
  archive: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3 9h18',
  volume: 'M3 9v6h4l5 4V5L7 9H3zM16 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12',
  mute: 'M3 9v6h4l5 4V5L7 9H3zM16 10l5 5m0-5-5 5',
};

export function createHeaderIcon(name: HeaderIconName): SVGSVGElement {
  const icon = document.createElementNS(SVG_NAMESPACE, 'svg');
  icon.classList.add('header-icon', `header-icon-${name}`);
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.7');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');

  const path = document.createElementNS(SVG_NAMESPACE, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  icon.append(path);
  return icon;
}
