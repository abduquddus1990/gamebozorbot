/* O'yinlar markazi (katalog). Har bir o'yin alohida JS bo'lak sifatida faqat tanlanganda yuklanadi. */
import './shared/style.css';
import './ugc/ugc.css';
import { GAMES, findGame } from './games/registry';
import type { GameHandle } from './games/types';
import { inTelegram, initTelegram, isMobile, isPortrait, telegram } from './shared/telegram';
import { setMuted, suspendAudio, unlockAudio } from './shared/audio';
import { settings } from './shared/storage';
import { APP_NAME, CHOYXONA_URL } from './shared/env';
import { bind, esc, render } from './shared/ui';
import { refreshAdmin } from './shared/admin';
import { GAME_RU, lang, setLang, t } from './ugc/i18n';
import { ugc, type CatalogGame } from './ugc/api';
import { engineName } from './ugc/i18n';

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

  setLang(lang);
  if (inTelegram)
    void ugc.me().then((r) => {
      // tilni server bilan moslash (bot xabarlari ham shu tilda)
      if (r.ok && r.data.lang && r.data.lang !== lang) {
        setLang(r.data.lang);
        if (!current) showTab(tab);
      }
    });

  // Deep-link: t.me/<bot>/app?startapp=ball yoki ball_daily; u_<id> — foydalanuvchi o'yini; r_<uid> — taklif; create
  const raw = telegram.startParam || new URLSearchParams(location.search).get('game') || '';
  const [id, ...rest] = raw.split('_');
  const legacyDaily = new URLSearchParams(location.search).get('mode') === 'daily';
  if (id === 'r' && rest[0]) {
    if (inTelegram) void ugc.ref(rest[0]);
    showHub();
  } else if (id === 'create') showTab('create');
  else if (findGame(id)) void openGame(id, rest.join('_') || (legacyDaily ? 'daily' : ''));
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

// ======================================================================= pastki menyu: O'yinlar | Yaratish | Profil

type Tab = 'games' | 'create' | 'profile';
let tab: Tab = 'games';

function tabsHtml(): string {
  const b = (id: Tab, icon: string): string => `<button class="${tab === id ? 'on' : ''}" data-tab="${id}"><span>${icon}</span>${t(id)}</button>`;
  return `<div class="tab-spacer"></div><nav class="tabbar">${b('games', '🎮')}${b('create', '🛠')}${b('profile', '👤')}</nav>`;
}

function bindTabs(): void {
  uiEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((el) =>
    el.addEventListener('click', () => {
      telegram.haptic('light');
      showTab(el.dataset.tab as Tab);
    }),
  );
}

function ugcOpts() {
  return { ui: uiEl, tabs: tabsHtml, bindTabs, openGame: (p: string) => openParam(p), home: () => showTab('profile'), relang: () => showTab(tab) };
}

function showTab(next: Tab): void {
  tab = next;
  if (next === 'games') showHub();
  else if (next === 'create') void import('./ugc/create').then((m) => m.showCreate(ugcOpts()));
  else void import('./ugc/profile').then((m) => m.showProfile(ugcOpts()));
}

function openParam(raw: string): void {
  const [id, ...rest] = raw.split('_');
  if (findGame(id)) void openGame(id, rest.join('_'));
}

// ======================================================================= katalog

function showHub(): void {
  tab = 'games';
  telegram.backButton(null);
  const name = telegram.userName;
  const ru = lang === 'ru';
  const cards = GAMES.map((g) => {
    const sum = g.soon ? 'Tez kunda' : (g.summary?.() ?? '');
    const title = ru && GAME_RU[g.id] ? GAME_RU[g.id][0] : g.title;
    const tagline = ru && GAME_RU[g.id] ? GAME_RU[g.id][1] : g.tagline;
    return `<button class="gcard ${g.soon ? 'soon' : ''}" data-game="${g.id}" style="--accent:${g.accent}" ${g.soon ? 'disabled' : ''}>
      <span class="gicon ${g.logo ? 'gsvg' : ''}">${g.logo ?? g.icon}</span>
      <span class="gtext"><b>${esc(title)}</b><small>${esc(tagline)}</small>${sum ? `<em>${esc(sum)}</em>` : ''}</span>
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
       <div><div class="hello">${t('hello')}, ${esc(name)}!</div><div class="sub">${esc(APP_NAME)}</div></div>
       <button class="icon" data-act="mute" title="Tovush">${settings.data.muted ? '🔇' : '🔊'}</button>
     </div>
     <button class="create-banner" data-act="create"><span>🛠</span><b>${t('invite_text')}</b><i>›</i></button>
     <h2 class="section">${t('games')}</h2>
     <div class="games">${cards}${choyxona}</div>
     <h2 class="section ugc-head">${t('ugc_section')} <span><button class="mini on" data-sort="top">${t('top')}</button><button class="mini" data-sort="new">${t('new')}</button></span></h2>
     <div class="games ugc-list"><div class="spin small"></div></div>
     <p class="support">${t('support', { u: 'ai_loyihachi' })}</p>
     ${inTelegram ? '' : `<p class="hint">${t('browser_hint')}</p>`}
     ${tabsHtml()}`,
  );
  bindTabs();
  void loadUgc('top');
  uiEl.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach((b) =>
    b.addEventListener('click', () => {
      uiEl.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('on', x === b));
      void loadUgc(b.dataset.sort!);
    }),
  );
  bind(uiEl, {
    create: () => showTab('create'),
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

async function loadUgc(sort: string): Promise<void> {
  const box = uiEl.querySelector<HTMLElement>('.ugc-list');
  if (!box) return;
  if (!inTelegram) {
    box.innerHTML = `<p class="muted">${t('ugc_empty')}</p>`;
    return;
  }
  const r = await ugc.catalog(sort);
  if (!uiEl.contains(box)) return;
  const list: CatalogGame[] = r.ok ? r.data.games : [];
  box.innerHTML = list.length
    ? list
        .map(
          (g) => `<button class="gcard ugc" data-u="${g.id}"><span class="gicon">${g.engine === 'quiz' ? '❓' : g.engine === 'adventure' ? '🗺' : '🎮'}</span>
          <span class="gtext"><b>${esc(g.title)}</b><small>${esc(engineName(g.engine))} · 👥 ${g.players}${g.author ? ` · ${esc(g.author)}` : ''}</small>${g.ad ? `<em class="ad">${t('ad')}</em>` : ''}</span><span class="gplay">▶</span></button>`,
        )
        .join('')
    : `<p class="muted">${t('ugc_empty')}</p>`;
  box.querySelectorAll<HTMLButtonElement>('[data-u]').forEach((b) => b.addEventListener('click', () => void openGame('u', b.dataset.u!)));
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
    bind(uiEl, { back: () => showTab(tab) });
  } finally {
    opening = false;
  }
}

function closeGame(): void {
  current?.destroy();
  current = null;
  stageEl.innerHTML = '';
  showTab(tab);
}

boot();
