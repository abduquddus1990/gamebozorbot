/* Bepul tarif formasi: shablonni AI'siz tahrirlash (nom, fon, qahramon, savollar, levellar). */
import { esc } from '../shared/ui';
import type { Catalog, GameCfg } from './api';
import { lang, t, THEME_NAMES } from './i18n';

type Num = [key: string, min: number, max: number, label: string];

const LEVEL_NUM: Record<string, Num[]> = {
  runner: [
    ['length', 20, 120, 'length'],
    ['speed', 1, 5, 'speed'],
    ['obstacles', 1, 5, 'obstacles'],
    ['coins', 0, 5, 'coins'],
  ],
  breakout: [
    ['rows', 2, 8, 'rows'],
    ['speed', 1, 5, 'speed'],
    ['bonus', 0, 5, 'bonus'],
  ],
  tower: [
    ['target', 5, 60, 'target'],
    ['speed', 1, 5, 'speed'],
    ['width', 40, 90, 'width'],
  ],
};
const PATTERNS = ['full', 'pyramid', 'checker', 'heart', 'wave', 'random'];
const PATTERN_NAMES: Record<string, [string, string]> = {
  full: ['To‘liq', 'Сплошная'],
  pyramid: ['Piramida', 'Пирамида'],
  checker: ['Shaxmat', 'Шахматы'],
  heart: ['Yurak', 'Сердце'],
  wave: ['To‘lqin', 'Волна'],
  random: ['Tasodifiy', 'Случайная'],
};
const L2 = (p: [string, string]): string => p[lang === 'ru' ? 1 : 0];

export interface FormHandle {
  read(): GameCfg;
}

export function freeForm(root: HTMLElement, start: GameCfg, cat: Catalog, opts: { maxLevels: number; maxQuestions: number; extraHeroes: boolean }): FormHandle {
  const s: GameCfg = JSON.parse(JSON.stringify(start));
  const heroes = [...cat.assets.heroes, ...(opts.extraHeroes ? cat.assets.heroes_extra : [])];

  const pick = (key: string, list: string[]): string =>
    `<label class="f-l">${t(key === 'obstacle' ? 'obstacle' : key === 'coin' ? 'coin' : key)}</label>
     <div class="f-emoji" data-pick="${key}">${list.map((e) => `<button type="button" class="${s[key] === e ? 'on' : ''}" data-v="${e}">${e}</button>`).join('')}</div>`;

  function render(): void {
    const e = s.engine;
    let html = `
      <label class="f-l">${t('title')}</label><input class="f-in" data-f="title" maxlength="40" value="${esc(String(s.title ?? ''))}"/>
      <label class="f-l">${t('theme')}</label>
      <div class="f-themes">${cat.assets.themes.map((th) => `<button type="button" class="${s.theme === th ? 'on' : ''}" data-theme="${th}">${esc(L2(THEME_NAMES[th] ?? [th, th]))}</button>`).join('')}</div>`;
    if (e === 'runner') html += pick('hero', heroes) + pick('obstacle', cat.assets.enemies) + pick('coin', cat.assets.items);
    if (e === 'breakout') html += pick('ball', cat.assets.balls);
    if (e === 'quiz') {
      html += `<label class="f-l">${t('time_q')}: <b>${s.time_per_q}</b></label><input type="range" min="5" max="30" data-f="time_per_q" value="${s.time_per_q}"/>
        <label class="f-l">${t('questions')} (${s.questions.length}/${opts.maxQuestions}) · <small>${t('correct_hint')}</small></label>`;
      (s.questions as { q: string; answers: string[]; correct: number }[]).forEach((q, i) => {
        html += `<div class="f-box"><div class="f-row"><b>${i + 1}.</b><input class="f-in" maxlength="140" data-q="${i}" value="${esc(q.q)}"/>
          ${s.questions.length > 1 ? `<button type="button" class="f-x" data-delq="${i}">✕</button>` : ''}</div>
          ${q.answers.map((a, k) => `<div class="f-row"><button type="button" class="f-ok ${q.correct === k ? 'on' : ''}" data-correct="${i},${k}">✓</button><input class="f-in" maxlength="60" data-a="${i},${k}" value="${esc(a)}"/></div>`).join('')}
          <div class="f-row f-mini">${q.answers.length < 4 ? `<button type="button" data-adda="${i}">+ ${t('answer')}</button>` : ''}${q.answers.length > 2 ? `<button type="button" data-dela="${i}">− ${t('answer')}</button>` : ''}</div></div>`;
      });
      if (s.questions.length < opts.maxQuestions) html += `<button type="button" class="btn ghost f-add" data-addq>${t('add_q')}</button>`;
    } else {
      html += `<label class="f-l">${t('levels')} (${s.levels.length}/${opts.maxLevels})</label>`;
      (s.levels as Record<string, number | string>[]).forEach((lv, i) => {
        html += `<div class="f-box"><div class="f-row"><b>${t('level')} ${i + 1}</b>${s.levels.length > 1 ? `<button type="button" class="f-x" data-dell="${i}">✕</button>` : ''}</div>`;
        if (e === 'breakout')
          html += `<div class="f-chips">${PATTERNS.map((p) => `<button type="button" class="${lv.pattern === p ? 'on' : ''}" data-pat="${i},${p}">${L2(PATTERN_NAMES[p])}</button>`).join('')}</div>`;
        for (const [k, min, max, label] of LEVEL_NUM[e] ?? [])
          html += `<label class="f-s">${t(label)}: <b>${lv[k]}</b><input type="range" min="${min}" max="${max}" data-lv="${i},${k}" value="${lv[k]}"/></label>`;
        html += `</div>`;
      });
      if (s.levels.length < opts.maxLevels) html += `<button type="button" class="btn ghost f-add" data-addl>${t('add_level')}</button>`;
    }
    root.innerHTML = html;
    wire();
  }

  function wire(): void {
    root.querySelectorAll<HTMLInputElement>('[data-f]').forEach((el) =>
      el.addEventListener('input', () => {
        const k = el.dataset.f!;
        s[k] = el.type === 'range' ? Number(el.value) : el.value;
        if (el.type === 'range') el.previousElementSibling!.querySelector('b')!.textContent = el.value;
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => b.addEventListener('click', () => ((s.theme = b.dataset.theme), render())));
    root.querySelectorAll<HTMLElement>('[data-pick]').forEach((box) =>
      box.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => b.addEventListener('click', () => ((s[box.dataset.pick!] = b.dataset.v), render()))),
    );
    root.querySelectorAll<HTMLInputElement>('[data-q]').forEach((el) => el.addEventListener('input', () => (s.questions[Number(el.dataset.q)].q = el.value)));
    root.querySelectorAll<HTMLInputElement>('[data-a]').forEach((el) =>
      el.addEventListener('input', () => {
        const [i, k] = el.dataset.a!.split(',').map(Number);
        s.questions[i].answers[k] = el.value;
      }),
    );
    const on = (sel: string, fn: (v: string) => void): void =>
      root.querySelectorAll<HTMLElement>(`[${sel}]`).forEach((b) => b.addEventListener('click', () => (fn(b.getAttribute(sel)!), render())));
    on('data-correct', (v) => {
      const [i, k] = v.split(',').map(Number);
      s.questions[i].correct = k;
    });
    on('data-addq', () => s.questions.push({ q: '', answers: ['', ''], correct: 0 }));
    on('data-delq', (v) => s.questions.splice(Number(v), 1));
    on('data-adda', (v) => s.questions[Number(v)].answers.push(''));
    on('data-dela', (v) => {
      const q = s.questions[Number(v)];
      q.answers.pop();
      if (q.correct >= q.answers.length) q.correct = 0;
    });
    on('data-addl', () => s.levels.push({ ...s.levels[s.levels.length - 1], name: String(s.levels.length + 1) }));
    on('data-dell', (v) => s.levels.splice(Number(v), 1));
    on('data-pat', (v) => {
      const [i, p] = v.split(',');
      s.levels[Number(i)].pattern = p;
    });
    root.querySelectorAll<HTMLInputElement>('[data-lv]').forEach((el) =>
      el.addEventListener('input', () => {
        const [i, k] = el.dataset.lv!.split(',');
        s.levels[Number(i)][k] = Number(el.value);
        el.parentElement!.querySelector('b')!.textContent = el.value;
      }),
    );
  }

  render();
  return { read: () => JSON.parse(JSON.stringify(s)) };
}
