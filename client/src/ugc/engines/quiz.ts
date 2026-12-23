/* Viktorina: savol, 2–4 javob, taymer, izoh. G'alaba — kamida 50% to'g'ri. */
import { sfx } from '../../shared/audio';
import { telegram } from '../../shared/telegram';
import { esc } from '../../shared/ui';
import { t } from '../i18n';
import { deferred, theme, type Engine } from './common';

export const quiz: Engine = ({ el, cfg }) => {
  const th = theme(cfg.theme);
  const qs = (cfg.questions as { q: string; answers: string[]; correct: number; explain?: string }[]) ?? [];
  const per = Number(cfg.time_per_q) || 15;
  const done = deferred<{ win: boolean; score: number }>();
  const box = document.createElement('div');
  box.className = 'ugc-quiz';
  box.style.background = `linear-gradient(${th.top}, ${th.bottom})`;
  box.style.color = th.text;
  el.appendChild(box);

  let i = 0;
  let correct = 0;
  let score = 0;
  let timer = 0;
  let left = per;
  let paused = false;
  let locked = false;

  function show(): void {
    const q = qs[i];
    locked = false;
    left = per;
    box.innerHTML = `
      <div class="qz-top"><span>${i + 1} / ${qs.length}</span><span>⭐ ${score}</span></div>
      <div class="qz-bar"><i style="background:${th.accent}"></i></div>
      <div class="qz-q">${esc(q.q)}</div>
      <div class="qz-a">${q.answers.map((a, k) => `<button class="btn" data-k="${k}">${esc(a)}</button>`).join('')}</div>
      <div class="qz-x"></div>`;
    box.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => b.addEventListener('click', () => answer(Number(b.dataset.k))));
    tick();
  }

  function tick(): void {
    clearInterval(timer);
    const bar = box.querySelector<HTMLElement>('.qz-bar i')!;
    timer = window.setInterval(() => {
      if (paused || locked) return;
      left -= 0.1;
      bar.style.width = `${Math.max(0, (left / per) * 100)}%`;
      if (left <= 0) answer(-1);
    }, 100);
  }

  function answer(k: number): void {
    if (locked) return;
    locked = true;
    clearInterval(timer);
    const q = qs[i];
    const ok = k === q.correct;
    const btns = box.querySelectorAll<HTMLButtonElement>('[data-k]');
    btns.forEach((b, j) => {
      b.disabled = true;
      if (j === q.correct) b.classList.add('ok');
      else if (j === k) b.classList.add('bad');
    });
    if (ok) {
      correct++;
      score += 100 + Math.round(left * 10);
      sfx.powerup();
      telegram.haptic('success');
    } else {
      sfx.bad();
      telegram.haptic('error');
    }
    const x = box.querySelector<HTMLElement>('.qz-x')!;
    x.innerHTML = `<b>${ok ? t('correct') : t('wrong')}</b>${q.explain ? `<p>${esc(q.explain)}</p>` : ''}<button class="btn primary" data-n>${t('next')}</button>`;
    x.querySelector<HTMLButtonElement>('[data-n]')!.addEventListener('click', () => {
      i++;
      if (i < qs.length) show();
      else finish();
    });
  }

  function finish(): void {
    const win = correct * 2 >= qs.length;
    if (win) sfx.win();
    done.resolve({ win, score });
  }

  if (qs.length) show();
  else done.resolve({ win: false, score: 0 });

  return {
    result: done.promise,
    destroy: () => {
      clearInterval(timer);
      box.remove();
    },
    pause: () => {
      paused = true; // keyingi bosishda davom etadi
      box.addEventListener('pointerdown', () => (paused = false), { once: true });
    },
  };
};
