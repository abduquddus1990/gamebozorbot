/* "Profil": mening o'yinlarim (o'ynash, ulash, tahrir, qo'shimchalar, katalog), kreditlar, streak, taklif, qoidalar, til. */
import { BOT_APP_URL } from '../shared/env';
import { inTelegram, telegram } from '../shared/telegram';
import { bind, closeOverlay, esc, overlay, render } from '../shared/ui';
import { getTiers, ugc, type Catalog, type Me, type MyGame } from './api';
import { afterOrder, alertBox, freeEditor, type CreateOpts } from './create';
import { engineName, errText, lang, setLang, t } from './i18n';

const fmtDate = (ts: number): string => {
  const d = new Date(ts * 1000);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export async function showProfile(o: CreateOpts & { relang: () => void }): Promise<void> {
  const { ui } = o;
  telegram.backButton(null);
  render(ui, `<div class="loader"><div class="spin"></div></div>${o.tabs()}`);
  o.bindTabs();
  if (!inTelegram) {
    render(ui, `<p class="hint">${t('browser_hint')}</p>${langRulesHtml()}${o.tabs()}`);
    o.bindTabs();
    wireLangRules(o);
    return;
  }
  const [cat, r] = await Promise.all([getTiers(), ugc.me()]);
  if (!r.ok || !cat) {
    render(ui, `<div class="loader"><p>${t('net_error')}</p></div>${o.tabs()}`);
    o.bindTabs();
    return;
  }
  const me = r.data;
  const credits = Object.entries(me.credits)
    .map(([k, v]) => `<div class="cr"><b>${v.n} ×</b> ${t(`cr_${k}`)} <small>${t('cr_until', { d: fmtDate(v.soonest) })}</small></div>`)
    .join('');
  const games = me.games.map((g) => gameCard(g, cat)).join('');
  render(
    ui,
    `<h2 class="section">${t('my_games')}</h2>
     <div class="mygames">${games || `<p class="muted">${t('no_games')}</p>`}</div>
     <h2 class="section">${t('credits')}</h2>
     <div class="credits">${credits || `<p class="muted">${t('no_credits')}</p>`}</div>
     <div class="streak">${t('streak', { n: me.streak })}<small>${t('streak_hint')}</small></div>
     <button class="btn gold wide" data-act="invite">${t('invite')}</button>
     <p class="muted small center">${t('invite_hint')}</p>
     ${langRulesHtml()}
     <p class="support">${t('support', { u: me.support })}</p>
     ${o.tabs()}`,
  );
  o.bindTabs();
  wireLangRules(o);
  bind(ui, {
    invite: () => {
      const uid = window.Telegram?.WebApp?.initDataUnsafe?.user?.id ?? 0;
      const link = BOT_APP_URL ? `${BOT_APP_URL}?startapp=r_${uid}` : `${location.origin}/?game=r_${uid}`;
      telegram.share(link, t('invite_text'));
    },
  });
  ui.querySelectorAll<HTMLElement>('[data-g]').forEach((el) => {
    const g = me.games.find((x) => x.id === el.dataset.g)!;
    el.querySelector('[data-play]')?.addEventListener('click', () => o.openGame(`u_${g.id}`));
    el.querySelector('[data-share]')?.addEventListener('click', () =>
      telegram.share(BOT_APP_URL ? `${BOT_APP_URL}?startapp=u_${g.id}` : `${location.origin}/?game=u_${g.id}`, `${g.title} — ${t('invite_text')}`),
    );
    el.querySelector('[data-edit]')?.addEventListener('click', () => editGame(o, cat, me, g));
    el.querySelector('[data-addons]')?.addEventListener('click', () => addonsDialog(o, cat, me, g));
    el.querySelector('[data-submit]')?.addEventListener('click', async () => {
      const s = await ugc.submit(g.id);
      alertBox(ui, s.ok ? t('cat_sent') : errText(s.err));
    });
  });
}

function gameCard(g: MyGame, cat: Catalog): string {
  const now = Date.now() / 1000;
  const status =
    g.catalog === 'none' ? `<button class="chip" data-submit>${t('submit_catalog')}</button>` : `<span class="chip off">${t(`cat_${g.catalog}`)}</span>`;
  const edits = g.tier !== 'free' && g.edits_left > 0 && g.edits_until > now ? `<small>${t('edits_left', { n: g.edits_left, d: fmtDate(g.edits_until) })}</small>` : '';
  const hasAddons = Object.values(cat.addons).some((a) => a.tiers.includes(g.tier));
  return `<div class="mycard" data-g="${g.id}">
    <div class="mc-top"><b>${esc(g.title)}</b><span class="tier t-${g.tier}">${t(`tier_${g.tier}`)}</span></div>
    <div class="mc-sub">${esc(engineName(g.engine))} · 👥 ${g.players} · ▶ ${g.plays} ${g.top_until > now ? `· <span class="ad">${t('ad')}</span>` : ''}</div>
    ${edits}
    <div class="mc-act">
      <button class="chip on" data-play>${t('play')}</button>
      <button class="chip" data-share>📤</button>
      <button class="chip" data-edit>${t('edit')}</button>
      ${hasAddons ? `<button class="chip" data-addons>➕ ${t('addons')}</button>` : ''}
      ${status}
    </div>
  </div>`;
}

async function editGame(o: CreateOpts, cat: Catalog, me: Me, g: MyGame): Promise<void> {
  const { ui } = o;
  if (g.tier === 'free') {
    const r = await ugc.game(g.id);
    if (!r.ok) return alertBox(ui, errText(r.err));
    freeEditor(o, cat, me, r.data.cfg, g.id);
    return;
  }
  const free = g.edits_left > 0 && g.edits_until > Date.now() / 1000;
  const credit = me.credits.edit?.n ?? 0;
  overlay(
    ui,
    `<h2>${t('edit')}</h2>
     <textarea class="f-ta small" maxlength="${cat.tiers[g.tier].prompt_max}" placeholder="${esc(t('edit_prompt'))}"></textarea>
     <div class="menu">
       <button class="btn primary" data-act="go">${free ? t('edit') + ' (0⭐)' : `${t('a_edit')} — ${cat.addons.edit.price}⭐`}</button>
       ${!free && credit ? `<button class="btn gold" data-act="credit">${t('use_credit')} (${credit})</button>` : ''}
       <button class="btn" data-act="big">${t('a_big_edit')} — ${cat.addons.big_edit.price}⭐</button>
       <button class="btn ghost" data-act="cancel">${t('close')}</button>
     </div>`,
  );
  const send = async (kind: string, useCredit = false): Promise<void> => {
    const prompt = ui.querySelector<HTMLTextAreaElement>('.overlay .f-ta')!.value;
    const r = await ugc.order({ kind, game_id: g.id, prompt, use_credit: useCredit });
    closeOverlay(ui);
    if (!r.ok) return alertBox(ui, errText(r.err));
    await afterOrder({ ui, openGame: o.openGame, home: o.home }, r.data);
  };
  bind(ui, {
    go: () => void send('edit'),
    credit: () => void send('edit', true),
    big: () => void send('big_edit'),
    cancel: () => closeOverlay(ui),
  });
}

function addonsDialog(o: CreateOpts, cat: Catalog, me: Me, g: MyGame): void {
  const { ui } = o;
  const owned = (k: string): boolean =>
    (k === 'watermark' && g.watermark === 'none') || (k === 'sprites' && !!g.sprites) || (k === 'leaderboard' && !!g.leaderboard);
  const list = Object.values(cat.addons).filter((a) => a.tiers.includes(g.tier) && !['edit', 'big_edit'].includes(a.id));
  const credit = me.credits.addon?.n ?? 0;
  overlay(
    ui,
    `<h2>➕ ${t('addons')}</h2><div class="menu">${list
      .map((a) =>
        owned(a.id)
          ? `<button class="btn" disabled>✅ ${t(`a_${a.id}`)}</button>`
          : `<button class="btn" data-ad="${a.id}">${t(`a_${a.id}`)} — ${a.price}⭐</button>${
              credit && a.id !== 'top' ? `<button class="btn gold small" data-adc="${a.id}">${t('use_credit')}: ${t(`a_${a.id}`)}</button>` : ''
            }`,
      )
      .join('')}<button class="btn ghost" data-act="cancel">${t('close')}</button></div>`,
  );
  bind(ui, { cancel: () => closeOverlay(ui) });
  const buy = async (kind: string, useCredit: boolean): Promise<void> => {
    const r = await ugc.order({ kind, game_id: g.id, use_credit: useCredit, prompt: kind === 'levels' ? '+10 level' : undefined });
    closeOverlay(ui);
    if (!r.ok) return alertBox(ui, errText(r.err));
    await afterOrder({ ui, openGame: o.openGame, home: o.home }, r.data);
  };
  ui.querySelectorAll<HTMLButtonElement>('[data-ad]').forEach((b) => b.addEventListener('click', () => void buy(b.dataset.ad!, false)));
  ui.querySelectorAll<HTMLButtonElement>('[data-adc]').forEach((b) => b.addEventListener('click', () => void buy(b.dataset.adc!, true)));
}

function langRulesHtml(): string {
  return `<div class="menu">
    <button class="btn" data-act="lang">${t('language')}</button>
    <button class="btn ghost" data-act="rules">${t('rules')}</button>
    <button class="btn ghost" data-act="privacy">${t('privacy')}</button>
  </div>`;
}

function wireLangRules(o: CreateOpts & { relang: () => void }): void {
  bind(o.ui, {
    lang: () => {
      setLang(lang === 'uz' ? 'ru' : 'uz');
      if (inTelegram) void ugc.setLang(lang);
      o.relang();
    },
    rules: () => void showDoc(o, 'terms'),
    privacy: () => void showDoc(o, 'privacy'),
  });
}

async function showDoc(o: CreateOpts & { relang: () => void }, doc: string): Promise<void> {
  const { ui } = o;
  const back = (): void => void showProfile(o);
  telegram.backButton(back);
  render(ui, `<div class="loader"><div class="spin"></div></div>`);
  const r = await ugc.legal(doc, lang);
  const md = r.ok ? r.data.text : t('net_error');
  const html = md
    .split('\n')
    .map((l) => (l.startsWith('# ') ? `<h2>${esc(l.slice(2))}</h2>` : l.startsWith('## ') ? `<h3>${esc(l.slice(3))}</h3>` : l ? `<p>${esc(l)}</p>` : ''))
    .join('');
  render(ui, `<div class="head"><button class="icon" data-act="back">‹</button><h2></h2><span></span></div><div class="doc">${html}</div>`);
  bind(ui, { back });
}
