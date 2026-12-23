/* Sarguzasht (Pro): sahnalar, tanlovlar, buyumlar (sumka), dushman bilan navbatli jang, 1–3 final. */
import { sfx } from '../../shared/audio';
import { telegram } from '../../shared/telegram';
import { esc } from '../../shared/ui';
import { t } from '../i18n';
import { deferred, theme, type Engine } from './common';

interface Choice {
  text: string;
  to: string;
  need_item?: string;
  give_item?: string;
}
interface Scene {
  id: string;
  title?: string;
  text: string;
  theme?: string;
  speaker?: string;
  enemy?: { name: string; emoji: string; hp: number; power: number };
  choices?: Choice[];
  ending?: 'win' | 'lose' | 'neutral';
}

export const adventure: Engine = ({ el, cfg }) => {
  const done = deferred<{ win: boolean; score: number }>();
  const scenes = new Map<string, Scene>((cfg.scenes as Scene[]).map((s) => [s.id, s]));
  const items = new Map<string, { id: string; name: string; emoji: string }>(((cfg.items as { id: string; name: string; emoji: string }[]) ?? []).map((i) => [i.id, i]));
  const bag = new Set<string>();
  const beaten = new Set<string>();
  let score = 0;
  let visited = 0;
  let heroHp = 10;

  const box = document.createElement('div');
  box.className = 'ugc-adv';
  el.appendChild(box);

  const itemLabel = (id: string): string => {
    const it = items.get(id);
    return it ? `${it.emoji} ${it.name}` : id;
  };

  function paint(sc: Scene): void {
    const th = theme(sc.theme || cfg.theme);
    box.style.background = `linear-gradient(${th.top}, ${th.bottom})`;
    box.style.color = th.text;
  }

  function bagHtml(): string {
    if (!items.size) return '';
    return `<div class="adv-bag">${t('inventory')}: ${bag.size ? Array.from(bag).map((i) => esc(itemLabel(i))).join(' · ') : '—'}</div>`;
  }

  function show(id: string, intro = false): void {
    const sc = scenes.get(id);
    if (!sc) return finish('neutral');
    visited++;
    paint(sc);
    if (sc.ending) return finish(sc.ending, sc);
    if (sc.enemy && !beaten.has(sc.id)) return battle(sc);
    const ch = (sc.choices ?? [])
      .map((c, k) => {
        const locked = c.need_item && !bag.has(c.need_item);
        return `<button class="btn ${locked ? 'locked' : ''}" data-k="${k}" ${locked ? 'disabled' : ''}>${esc(c.text)}${
          locked ? `<small>${esc(t('need_item', { x: itemLabel(c.need_item!) }))}</small>` : ''
        }</button>`;
      })
      .join('');
    box.innerHTML = `
      <div class="adv-card">
        ${intro ? `<div class="adv-hero">${cfg.hero}</div><h2>${esc(cfg.title)}</h2><p class="adv-intro">${esc(cfg.intro)}</p><hr/>` : ''}
        ${sc.title ? `<h3>${esc(sc.title)}</h3>` : ''}
        ${sc.speaker ? `<div class="adv-speaker">${esc(sc.speaker)}:</div>` : ''}
        <p class="adv-text">${esc(sc.text).replace(/\n/g, '<br/>')}</p>
        <div class="adv-choices">${ch}</div>
        ${bagHtml()}
      </div>`;
    box.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = sc.choices![Number(b.dataset.k)];
        telegram.haptic('light');
        if (c.give_item && !bag.has(c.give_item)) {
          bag.add(c.give_item);
          score += 30;
          sfx.powerup();
          toast(t('got_item', { x: itemLabel(c.give_item) }));
        }
        score += 5;
        show(c.to);
      }),
    );
    box.scrollTop = 0;
  }

  function battle(sc: Scene): void {
    const e = sc.enemy!;
    let ehp = e.hp * 3;
    const emax = ehp;
    const render = (msg = ''): void => {
      box.innerHTML = `
        <div class="adv-card adv-battle">
          <div class="adv-foe">${e.emoji}</div>
          <h3>${esc(e.name)}</h3>
          <div class="adv-hp"><span>${t('enemy_hp')}</span><i><b style="width:${(ehp / emax) * 100}%"></b></i></div>
          <div class="adv-hp me"><span>${t('you_hp')}</span><i><b style="width:${heroHp * 10}%"></b></i></div>
          <p class="adv-text">${esc(msg || sc.text)}</p>
          <div class="adv-choices"><button class="btn primary" data-a="hit">${t('attack')}</button><button class="btn" data-a="def">${t('defend')}</button></div>
        </div>`;
      box.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => b.addEventListener('click', () => turn(b.dataset.a === 'hit')));
    };
    const turn = (hit: boolean): void => {
      const bonus = bag.size; // har buyum +1 kuch
      let msg = '';
      if (hit) {
        const dmg = 2 + Math.floor(Math.random() * 3) + bonus;
        ehp -= dmg;
        msg = `⚔️ −${dmg}`;
        sfx.brick();
      }
      if (ehp <= 0) {
        beaten.add(sc.id);
        score += 100;
        sfx.win();
        telegram.haptic('success');
        show(sc.id);
        return;
      }
      const raw = 1 + Math.floor(Math.random() * (e.power + 1));
      const dmg = hit ? raw : Math.max(0, raw - 3);
      heroHp -= dmg;
      msg += `  ${e.emoji} −${dmg}`;
      telegram.haptic(dmg ? 'medium' : 'light');
      if (heroHp <= 0) {
        sfx.lifeLost();
        return finish('lose');
      }
      if (!hit) heroHp = Math.min(10, heroHp + 1);
      render(msg);
    };
    render();
  }

  function finish(kind: 'win' | 'lose' | 'neutral', sc?: Scene): void {
    const win = kind !== 'lose';
    if (win) sfx.win();
    box.innerHTML = `
      <div class="adv-card adv-end">
        <h2>${t(`ending_${kind}`)}</h2>
        ${sc ? `<p class="adv-text">${esc(sc.text).replace(/\n/g, '<br/>')}</p>` : ''}
        <button class="btn primary" data-n>${t('next')}</button>
      </div>`;
    box.querySelector('[data-n]')!.addEventListener('click', () => done.resolve({ win, score: score + visited * 10 + (kind === 'win' ? 300 : 0) }));
  }

  function toast(msg: string): void {
    const d = document.createElement('div');
    d.className = 'ugc-toast';
    d.textContent = msg;
    el.appendChild(d);
    setTimeout(() => d.remove(), 1800);
  }

  show(cfg.start, true);
  return { result: done.promise, destroy: () => box.remove(), pause: () => {} };
};
