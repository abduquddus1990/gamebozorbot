/* Foydalanuvchi o'yinini o'ynatuvchi: ?game=u_<id> yoki preview (u_preview). Dvigatelni sozlama bo'yicha tanlaydi. */
import type { GameContext, GameHandle } from '../../games/types';
import { unlockAudio } from '../../shared/audio';
import { deepLink } from '../../shared/env';
import { telegram } from '../../shared/telegram';
import { bind, closeOverlay, esc, overlay, render } from '../../shared/ui';
import { ugc, type GameCfg, type PlayerGame } from '../api';
import { engineName, errText, t } from '../i18n';
import type { Engine, Run } from '../engines/common';
import { theme } from '../engines/common';
import { PREVIEW_KEY } from './keys';

const ENGINES: Record<string, () => Promise<Engine>> = {
  quiz: () => import('../engines/quiz').then((m) => m.quiz),
  runner: () => import('../engines/runner').then((m) => m.runner),
  breakout: () => import('../engines/breakout').then((m) => m.breakout),
  tower: () => import('../engines/tower').then((m) => m.tower),
  platformer: () => import('../engines/platformer').then((m) => m.platformer),
  maze: () => import('../engines/maze').then((m) => m.maze),
  adventure: () => import('../engines/adventure').then((m) => m.adventure),
};

interface Progress {
  unlocked: number;
  best: number[];
}


export async function mount(ctx: GameContext): Promise<GameHandle> {
  const { ui, param } = ctx;
  const isPreview = param === 'preview';
  let game: PlayerGame | null = null;

  if (isPreview) {
    try {
      const cfg = JSON.parse(sessionStorage.getItem(PREVIEW_KEY) || 'null') as GameCfg | null;
      if (cfg) game = { id: 'preview', tier: 'preview', engine: cfg.engine, cfg, watermark: 'big', leaderboard: false, catalog: 'none', mine: true, author: '', remixable: false };
    } catch {
      /* buzilgan */
    }
  } else {
    const r = await ugc.game(param);
    if (r.ok) game = r.data;
    else if (r.err === null) {
      render(ui, `<div class="loader"><p>${t('net_error')}</p><div class="menu"><button class="btn primary" data-act="back">${t('back')}</button></div></div>`);
      bind(ui, { back: ctx.exit });
      return { destroy() {}, onHide() {} };
    }
  }
  if (!game) {
    render(ui, `<div class="loader"><p>😕 ${t('not_found')}</p><div class="menu"><button class="btn primary" data-act="back">${t('back')}</button></div></div>`);
    bind(ui, { back: ctx.exit });
    return { destroy() {}, onHide() {} };
  }

  const g = game;
  const cfg = g.cfg;
  const th = theme(cfg.theme);
  const single = g.engine === 'quiz' || g.engine === 'adventure';
  const levels = single ? 1 : ((cfg.levels as unknown[]) ?? []).length;
  const key = `gh_u_${g.id}`;
  const prog: Progress = (() => {
    try {
      return { unlocked: 0, best: [], ...(JSON.parse(localStorage.getItem(key) || '{}') as Partial<Progress>) };
    } catch {
      return { unlocked: 0, best: [] };
    }
  })();
  const save = (): void => {
    try {
      localStorage.setItem(key, JSON.stringify(prog));
    } catch {
      /* to'la */
    }
  };
  let run: Run | null = null;
  let stage: HTMLElement | null = null;
  let playedSent = false;
  const started = { t: 0 };

  const mark = (): string => (g.watermark === 'none' ? '' : `<div class="ugc-mark ${g.watermark}">🎮 ${t('made_with')}</div>`);
  const shareGame = (): void => {
    if (isPreview) return;
    telegram.share(deepLink(`u_${g.id}`), `${cfg.title} — ${t('invite_text')}`);
  };

  function menu(): void {
    stopRun();
    telegram.backButton(ctx.exit);
    const btns: string[] = [`<button class="btn primary" data-act="play">${t('play')}</button>`];
    if (levels > 1) btns.push(`<button class="btn" data-act="levels">${t('levels_menu')}</button>`);
    if (g.leaderboard) btns.push(`<button class="btn" data-act="board">${t('board')}</button>`);
    if (!isPreview) btns.push(`<button class="btn gold" data-act="share">${t('share')}</button>`);
    if (g.remixable && !g.mine && !isPreview) btns.push(`<button class="btn ghost" data-act="remix">${t('remix')}</button>`);
    if (!g.mine && !isPreview) btns.push(`<button class="btn ghost small" data-act="report">${t('report')}</button>`);
    render(
      ui,
      `<div class="ugc-menu" style="--th-top:${th.top};--th-bottom:${th.bottom};--th-text:${th.text};--th-accent:${th.accent}">
         <div class="ugc-big">${cfg.hero ?? cfg.ball ?? (g.engine === 'quiz' ? '❓' : g.engine === 'tower' ? '🏗' : '🎮')}</div>
         <h1>${esc(cfg.title)}</h1>
         <p class="sub">${esc(engineName(g.engine))}${g.author ? ` · ${t('by')}: ${esc(g.author)}` : ''}${levels > 1 ? ` · ${levels} ${t('levels').toLowerCase()}` : ''}</p>
         ${isPreview ? `<p class="hint">👀 Preview</p>` : ''}
         <div class="menu">${btns.join('')}</div>
         ${mark()}
       </div>`,
    );
    bind(ui, {
      play: () => start(Math.min(prog.unlocked, levels - 1)),
      levels: levelsScreen,
      board: boardScreen,
      share: shareGame,
      remix: async () => {
        const r = await ugc.remix(g.id);
        overlay(ui, `<p>${r.ok ? t('remix_ok') : esc(errText(r.err))}</p><div class="menu"><button class="btn primary" data-act="ok">OK</button></div>`);
        bind(ui, { ok: () => closeOverlay(ui) });
      },
      report: reportDialog,
    });
  }

  function levelsScreen(): void {
    telegram.backButton(menu);
    const tiles = Array.from({ length: levels }, (_, i) => {
      const locked = i > prog.unlocked;
      return `<button class="tile ${locked ? 'locked' : ''}" data-lv="${i}" ${locked ? 'disabled' : ''}><span class="num">${locked ? '🔒' : i + 1}</span>${
        prog.best[i] ? `<small>⭐ ${prog.best[i]}</small>` : ''
      }</button>`;
    }).join('');
    render(ui, `<div class="head"><button class="icon" data-act="back">‹</button><h2>${t('levels_menu')}</h2><span></span></div><div class="grid">${tiles}</div>${mark()}`);
    bind(ui, { back: menu });
    ui.querySelectorAll<HTMLButtonElement>('[data-lv]').forEach((b) => b.addEventListener('click', () => start(Number(b.dataset.lv))));
  }

  async function boardScreen(): Promise<void> {
    telegram.backButton(menu);
    render(ui, `<div class="loader"><div class="spin"></div></div>`);
    const r = await ugc.board(g.id);
    const rows = r.ok
      ? r.data.top.map((x) => `<div class="row ${x.me ? 'me' : ''}"><span class="rk">${x.rank}</span><span class="nm">${esc(x.name)}</span><span class="sc">${x.score}</span></div>`).join('') ||
        `<p class="muted">—</p>`
      : `<p>${t('net_error')}</p>`;
    render(ui, `<div class="head"><button class="icon" data-act="back">‹</button><h2>${t('board')}</h2><span></span></div><div class="board">${rows}</div>`);
    bind(ui, { back: menu });
  }

  function reportDialog(): void {
    const reasons: [string, string][] = [
      ['spam', '📢 Spam / Спам'],
      ['haqorat', '🤬 Haqorat / Оскорбление'],
      ['18+', '🔞 18+'],
      ['boshqa', '❔ Boshqa / Другое'],
    ];
    overlay(
      ui,
      `<h2>${t('report_q')}</h2><div class="menu">${reasons.map(([x, l]) => `<button class="btn" data-r="${x}">${l}</button>`).join('')}
       <button class="btn ghost" data-act="cancel">${t('close')}</button></div>`,
    );
    bind(ui, { cancel: () => closeOverlay(ui) });
    ui.querySelectorAll<HTMLButtonElement>('[data-r]').forEach((b) =>
      b.addEventListener('click', async () => {
        await ugc.report(g.id, b.dataset.r!);
        closeOverlay(ui);
        overlay(ui, `<p>${t('report_ok')}</p><div class="menu"><button class="btn primary" data-act="ok">OK</button></div>`);
        bind(ui, { ok: () => closeOverlay(ui) });
      }),
    );
  }

  function stopRun(): void {
    run?.destroy();
    run = null;
    stage?.remove();
    stage = null;
  }

  async function start(level: number): Promise<void> {
    stopRun();
    unlockAudio();
    telegram.backButton(menu);
    ui.innerHTML = '';
    stage = document.createElement('div');
    stage.className = 'ugc-stage';
    ui.appendChild(stage);
    if (g.watermark !== 'none') stage.insertAdjacentHTML('beforeend', mark());
    if (!playedSent && !isPreview) {
      playedSent = true;
      void ugc.played(g.id);
    }
    const factory = await ENGINES[g.engine]();
    const mine = stage;
    run = factory({ el: mine, cfg, level });
    started.t = performance.now();
    const res = await run.result;
    if (stage !== mine) return; // foydalanuvchi chiqib ketdi
    const timeMs = Math.round(performance.now() - started.t);
    if (res.win) {
      prog.best[level] = Math.max(prog.best[level] ?? 0, res.score);
      if (level + 1 > prog.unlocked && level + 1 < levels) prog.unlocked = level + 1;
      save();
    }
    let rank = '';
    if (g.leaderboard && res.score > 0 && !isPreview) {
      const total = single ? res.score : prog.best.reduce((a, b) => a + (b || 0), 0);
      const sr = await ugc.score(g.id, Math.max(total, res.score), Math.max(1000, timeMs));
      if (sr.ok && sr.data.rank) rank = `<p class="muted">🏆 #${sr.data.rank}</p>`;
    }
    const hasNext = res.win && level + 1 < levels;
    overlay(
      ui,
      `<h2>${res.win ? t('win') : t('lose')}</h2>
       <div class="stats"><div><b>${res.score}</b><span>${t('score')}</span></div>${levels > 1 ? `<div><b>${level + 1}/${levels}</b><span>${t('level')}</span></div>` : ''}</div>
       ${rank}
       <div class="menu">
         ${hasNext ? `<button class="btn primary" data-act="next">${t('next')}</button>` : ''}
         <button class="btn ${hasNext ? '' : 'primary'}" data-act="again">${t('again')}</button>
         ${!isPreview ? `<button class="btn gold" data-act="share">${t('share')}</button>` : ''}
         <button class="btn ghost" data-act="menu">${t('back')}</button>
       </div>`,
    );
    bind(ui, {
      next: () => start(level + 1),
      again: () => start(level),
      share: shareGame,
      menu,
    });
  }

  menu();
  return {
    destroy: () => {
      stopRun();
      telegram.backButton(null);
    },
    onHide: () => run?.pause(),
  };
}
