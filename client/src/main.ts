/* O'yinlar markazi (katalog). Har bir o'yin alohida JS bo'lak sifatida faqat tanlanganda yuklanadi. */
import './shared/style.css';
import { GAMES, findGame } from './games/registry';
import type { GameHandle } from './games/types';
import { inTelegram, initTelegram, isMobile, isPortrait, telegram } from './shared/telegram';
import { setMuted, suspendAudio, unlockAudio } from './shared/audio';
import { settings } from './shared/storage';
import { APP_NAME, CHOYXONA_URL } from './shared/env';
import { bind, esc, render } from './shared/ui';
import { refreshAdmin } from './shared/admin';

declare global {
  interface Window {
    /** index.html dagi xato kuzatuvchi: serverga /api/log yuboradi. */
    __report?: (kind: string, message: string, detail?: string) => void;
    __booted?: boolean;
  }
}

const stageEl = document.getElementById('stage')!;
const uiEl = document.getElementById('ui')!;

let current: GameHandle | null = null;
let opening = false;

function boot(): void {
  initTelegram('#121214');
  setMuted(settings.data.muted);
  void settings.syncCloud().then(() => setMuted(settings.data.muted));
  void refreshAdmin();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onHide();
  });
  telegram.onActiveChange((active) => {
    if (!active) onHide();
  });
  watchOrientation();

  // Deep-link: t.me/<bot>/app?startapp=ball yoki ball_daily; brauzerda ?game=ball
  const raw = telegram.startParam || new URLSearchParams(location.search).get('game') || '';
  const [id, ...rest] = raw.split('_');
  const legacyDaily = new URLSearchParams(location.search).get('mode') === 'daily';
  if (findGame(id)) void openGame(id, rest.join('_') || (legacyDaily ? 'daily' : ''));
  else showHub();
  window.__booted = true; // index.html dagi 12 soniyalik nazorat endi kerak emas
}

/**
 * O'yinlar tik holat uchun qilingan. Mini App telefonni o'zi bura olmaydi (Telegram'da bunday buyruq yo'q),
 * shuning uchun yotiq holatda o'yin pauza qilinadi va "telefonni buring" ko'rsatiladi; burilgach — tik holat qulflanadi.
 */
function watchOrientation(): void {
  let shown = false;
  const el = document.createElement('div');
  el.className = 'rotate-hint';
  el.innerHTML = '<div><div class="rotate-phone">📱</div><b>Telefonni tik holatga buring</b><small>O‘yin tik ekran uchun moslangan</small></div>';
  const check = (): void => {
    const need = isMobile() && !isPortrait();
    if (need && !shown) {
      document.body.appendChild(el);
      shown = true;
      onHide(); // o'yin pauzaga tushadi
    } else if (!need && shown) {
      el.remove();
      shown = false;
      telegram.lockPortrait();
    }
  };
  window.addEventListener('resize', check);
  window.addEventListener('orientationchange', () => setTimeout(check, 250));
  check();
}

function onHide(): void {
  suspendAudio();
  current?.onHide();
}

// ======================================================================= katalog

function showHub(): void {
  telegram.backButton(null);
  const name = telegram.userName;
  const cards = GAMES.map((g) => {
    const sum = g.soon ? 'Tez kunda' : (g.summary?.() ?? '');
    return `<button class="gcard ${g.soon ? 'soon' : ''}" data-game="${g.id}" style="--accent:${g.accent}" ${g.soon ? 'disabled' : ''}>
      <span class="gicon ${g.logo ? 'gsvg' : ''}">${g.logo ?? g.icon}</span>
      <span class="gtext"><b>${esc(g.title)}</b><small>${esc(g.tagline)}</small>${sum ? `<em>${esc(sum)}</em>` : ''}</span>
      <span class="gplay">${g.soon ? '🔒' : '▶'}</span>
    </button>`;
  }).join('');

  const choyxona = CHOYXONA_URL
    ? `<button class="gcard ext" data-act="choyxona" style="--accent:#f5a524">
         <span class="gicon">🃏</span>
         <span class="gtext"><b>Choyxona</b><small>Bura, 108, Durak — do‘stlar bilan</small></span>
         <span class="gplay">↗</span>
       </button>`
    : '';

  render(
    uiEl,
    `<div class="hub-head">
       <div class="avatar">${esc(name.slice(0, 1).toUpperCase())}</div>
       <div><div class="hello">Salom, ${esc(name)}!</div><div class="sub">${esc(APP_NAME)}</div></div>
       <button class="icon" data-act="mute" title="Tovush">${settings.data.muted ? '🔇' : '🔊'}</button>
     </div>
     <h2 class="section">O‘yinlar</h2>
     <div class="games">${cards}${choyxona}</div>
     ${inTelegram ? '' : '<p class="hint">Brauzer rejimi: reyting va bulutga saqlash faqat Telegram ichida ishlaydi.</p>'}`,
  );
  bind(uiEl, {
    mute: () => {
      settings.data.muted = !settings.data.muted;
      setMuted(settings.data.muted);
      settings.save();
      showHub();
    },
    choyxona: () => telegram.openLink(CHOYXONA_URL),
  });
  uiEl.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) =>
    b.addEventListener('click', () => {
      telegram.haptic('light');
      void openGame(b.dataset.game!, '');
    }),
  );
}

// ======================================================================= o'yinni ochish/yopish

async function openGame(id: string, param: string): Promise<void> {
  const meta = findGame(id);
  if (!meta?.load || opening) return;
  opening = true;
  unlockAudio();
  telegram.backButton(null);
  render(uiEl, `<div class="loader"><div class="spin"></div><p>${esc(meta.title)}</p></div>`);
  try {
    const mod = await meta.load();
    uiEl.innerHTML = '';
    current = await mod.mount({ ui: uiEl, stage: stageEl, exit: closeGame, param });
  } catch (e) {
    console.error(e);
    const err = e as Error;
    window.__report?.('game-load', `${id}: ${err?.message ?? String(e)}`, err?.stack ?? '');
    current = null;
    render(
      uiEl,
      `<div class="loader"><p>😕 O‘yinni yuklab bo‘lmadi.<br/><small>Internetni tekshirib, qayta urinib ko‘r.</small></p>
       <div class="menu"><button class="btn primary" data-act="back">‹ Orqaga</button></div></div>`,
    );
    bind(uiEl, { back: showHub });
  } finally {
    opening = false;
  }
}

function closeGame(): void {
  current?.destroy();
  current = null;
  stageEl.innerHTML = '';
  showHub();
}

boot();
