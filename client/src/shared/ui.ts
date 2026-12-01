/* Hamma o'yinlar uchun umumiy UI yordamchilari. */
import { telegram } from './telegram';

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const fmtTime = (sec: number): string =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export const fmtNum = (n: number): string => n.toLocaleString('ru');

export const starsHtml = (n: number, max = 3): string =>
  Array.from({ length: max }, (_, i) => `<span class="star ${i < n ? 'on' : ''}">★</span>`).join('');

/** Ekran qatlamiga HTML chizish. */
export function render(root: HTMLElement, html: string, cls = 'screen'): void {
  root.innerHTML = `<div class="${cls}">${html}</div>`;
}

export function overlay(root: HTMLElement, html: string): void {
  closeOverlay(root);
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = `<div class="card">${html}</div>`;
  root.appendChild(el);
}

export function closeOverlay(root: HTMLElement): void {
  root.querySelector('.overlay')?.remove();
}

/** data-act="nom" tugmalarini funksiyalarga bog'lash. */
export function bind(root: HTMLElement, map: Record<string, () => unknown>): void {
  root.querySelectorAll<HTMLElement>('[data-act]').forEach((el) => {
    const fn = map[el.dataset.act!];
    if (fn && !el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        telegram.haptic('light');
        fn();
      });
    }
  });
}
