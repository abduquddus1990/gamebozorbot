/* "Yaratish" bo'limi: tarif tanlash, ko'rsatma, bepul forma, prompt, preview, Stars to'lov, navbat holati. */
import { inTelegram, telegram } from '../shared/telegram';
import { bind, closeOverlay, esc, overlay, render } from '../shared/ui';
import { getTiers, pollOrder, ugc, type Catalog, type Me, type OrderRes } from './api';
import { freeForm } from './forms';
import { engineName, errText, t } from './i18n';
import { PREVIEW_KEY } from './player/keys';
import { FREE_ENGINES, templates } from './templates';

export interface CreateOpts {
  ui: HTMLElement;
  tabs: () => string; // pastki menyu HTML
  bindTabs: () => void;
  openGame: (param: string) => void;
  home: () => void;
}

const nl2br = (s: string): string => esc(s).replace(/\n/g, '<br/>');

export async function showCreate(o: CreateOpts): Promise<void> {
  const { ui } = o;
  telegram.backButton(null);
  render(ui, `<div class="loader"><div class="spin"></div></div>${o.tabs()}`);
  o.bindTabs();
  const [cat, meR] = await Promise.all([getTiers(), inTelegram ? ugc.me() : Promise.resolve(null)]);
  const me = meR && meR.ok ? meR.data : null;
  if (!cat) {
    render(ui, `<div class="loader"><p>${t('net_error')}</p></div>${o.tabs()}`);
    o.bindTabs();
    return;
  }
  const tier = (id: string): string => {
    const tr = cat.tiers[id];
    const price = `${tr.price}⭐`;
    return `<button class="tcard t-${id}" data-tier="${id}">
      <div class="tc-head"><b>${t(`tier_${id}`)}</b><span>${price}</span></div>
      <div class="tc-sub">${t(`tier_${id}_sub`)}</div>
      <div class="tc-body">${nl2br(t(`g_${id}`))}</div>
      ${me?.credits[id]?.n ? `<div class="tc-credit">🎁 ${me.credits[id].n} × ${t(`cr_${id}`)}</div>` : ''}
    </button>`;
  };
  const tiersOff = !cat.flags.generation;
  render(
    ui,
    `<h2 class="section">${t('create')}</h2>
     <div class="tcards">${tier('free')}${tier('medium')}${cat.flags.pro ? tier('pro') : ''}</div>
     ${tiersOff ? `<p class="hint">${t('e_generation_off')}</p>` : ''}
     <div class="guide"><p>${nl2br(t('g_no'))}</p><h3>${t('g_tip_h')}</h3><p>${nl2br(t('g_tip'))}</p><p class="muted">${t('names_rule')}</p></div>
     <p class="support">${t('support', { u: cat.support })}</p>
     ${o.tabs()}`,
  );
  o.bindTabs();
  ui.querySelectorAll<HTMLButtonElement>('[data-tier]').forEach((b) =>
    b.addEventListener('click', () => {
      telegram.haptic('light');
      const id = b.dataset.tier!;
      if (id === 'free') chooseEngine(o, cat, me, 'free');
      else if (!tiersOff) chooseEngine(o, cat, me, id);
    }),
  );
}

function chooseEngine(o: CreateOpts, cat: Catalog, me: Me | null, tier: string): void {
  const { ui } = o;
  telegram.backButton(() => void showCreate(o));
  const rank = { free: 0, medium: 1, pro: 2 } as Record<string, number>;
  const list = Object.entries(cat.engines).filter(([, e]) => rank[e.min_tier] <= rank[tier]);
  render(
    ui,
    `<div class="head"><button class="icon" data-act="back">‹</button><h2>${t(`tier_${tier}`)} · ${t('choose_type')}</h2><span></span></div>
     <div class="egrid">${list
       .map(([id, e]) => `<button class="ecard ${e.min_tier === tier && tier !== 'free' ? 'new' : ''}" data-e="${id}"><span>${e.icon}</span><b>${esc(engineName(id))}</b></button>`)
       .join('')}</div>`,
  );
  bind(ui, { back: () => void showCreate(o) });
  ui.querySelectorAll<HTMLButtonElement>('[data-e]').forEach((b) =>
    b.addEventListener('click', () => (tier === 'free' ? chooseTemplate(o, cat, me, b.dataset.e!) : describe(o, cat, me, tier, b.dataset.e!))),
  );
}

// ------------------------------------------------------------------ bepul

function chooseTemplate(o: CreateOpts, cat: Catalog, me: Me | null, engine: string): void {
  const { ui } = o;
  if (!FREE_ENGINES.includes(engine)) return;
  telegram.backButton(() => chooseEngine(o, cat, me, 'free'));
  const list = templates(engine);
  render(
    ui,
    `<div class="head"><button class="icon" data-act="back">‹</button><h2>${t('choose_template')}</h2><span></span></div>
     <div class="tpl">${list.map((x, i) => `<button class="gcard" data-i="${i}"><span class="gicon">${x.cfg.hero ?? x.cfg.ball ?? cat.engines[engine].icon}</span><span class="gtext"><b>${esc(x.cfg.title)}</b><small>${esc(engineName(engine))}</small></span><span class="gplay">›</span></button>`).join('')}</div>
     ${me && me.free_active >= cat.tiers.free.active_limit ? `<p class="hint">${t('e_free_limit')}</p>` : ''}`,
  );
  bind(ui, { back: () => chooseEngine(o, cat, me, 'free') });
  ui.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((b) => b.addEventListener('click', () => freeEditor(o, cat, me, list[Number(b.dataset.i)].cfg, null)));
}

export function freeEditor(o: CreateOpts, cat: Catalog, me: Me | null, cfg: Record<string, unknown> & { engine: string; title: string }, gameId: string | null): void {
  const { ui } = o;
  const back = gameId ? o.home : () => chooseTemplate(o, cat, me, cfg.engine);
  telegram.backButton(back);
  render(
    ui,
    `<div class="head"><button class="icon" data-act="back">‹</button><h2>${esc(engineName(cfg.engine))}</h2><span></span></div>
     <div class="fform"></div>
     <div class="menu sticky"><button class="btn primary" data-act="save">${gameId ? t('saved').replace('✅ ', '💾 ') : t('publish_free')}</button></div>`,
  );
  const tr = cat.tiers.free;
  const game = gameId ? me?.games.find((g) => g.id === gameId) : null;
  const form = freeForm(ui.querySelector<HTMLElement>('.fform')!, cfg, cat, { maxLevels: tr.max_levels, maxQuestions: tr.max_questions, extraHeroes: !!game?.sprites });
  bind(ui, {
    back,
    save: async () => {
      const c = form.read();
      const r = gameId ? await ugc.editFree(gameId, c) : await ugc.createFree(c.engine, c);
      if (!r.ok) return alertBox(ui, errText(r.err));
      telegram.haptic('success');
      const gid = gameId ?? (r.data as { game_id: string }).game_id;
      o.openGame(`u_${gid}`);
    },
  });
}

// ------------------------------------------------------------------ O'rta / Pro

function describe(o: CreateOpts, cat: Catalog, me: Me | null, tier: string, engine: string, prompt = '', previewId = 0): void {
  const { ui } = o;
  const tr = cat.tiers[tier];
  telegram.backButton(() => chooseEngine(o, cat, me, tier));
  const credits = me?.credits[tier]?.n ?? 0;
  const disc = me?.credits.discount30?.n ? Math.ceil((tr.price * (100 - cat.discount_pct)) / 100) : 0;
  const needParent = tier === 'pro' && !me?.parent_ok;
  render(
    ui,
    `<div class="head"><button class="icon" data-act="back">‹</button><h2>${t(`tier_${tier}`)} · ${esc(engineName(engine))}</h2><span></span></div>
     <label class="f-l">${t('describe')}</label>
     <textarea class="f-ta" maxlength="${tr.prompt_max}" placeholder="${esc(t('g_tip').split('\n')[0])}">${esc(prompt)}</textarea>
     <div class="f-count"><span class="cnt">0</span> / ${tr.prompt_max} ${t('chars')}</div>
     <p class="muted small">${t('names_rule')}</p>
     ${needParent ? `<label class="f-check"><input type="checkbox" class="parent"/> ${t('parent_ok')}</label>` : ''}
     <div class="preview-box"></div>
     <div class="menu">
       ${cat.flags.preview ? `<button class="btn" data-act="preview">${t('preview_btn')}</button>` : ''}
       <button class="btn primary" data-act="pay">${t('pay_btn', { p: disc || tr.price })}${disc ? ` <s>${tr.price}</s>` : ''}</button>
       ${credits ? `<button class="btn gold" data-act="credit">${t('pay_credit')} (${credits})</button>` : ''}
     </div>`,
  );
  const ta = ui.querySelector<HTMLTextAreaElement>('.f-ta')!;
  const cnt = ui.querySelector<HTMLElement>('.cnt')!;
  const upd = (): void => {
    cnt.textContent = String(ta.value.length);
  };
  ta.addEventListener('input', upd);
  upd();
  const parentOk = (): boolean => !needParent || !!ui.querySelector<HTMLInputElement>('.parent')?.checked;
  let pid = previewId;
  if (pid) showPreviewReady(pid);

  async function doPreview(force = false): Promise<void> {
    const r = await ugc.preview({ tier, engine, prompt: ta.value, force });
    if (!r.ok) {
      if (r.err?.error === 'needs_pro') return needsProDialog(() => void doPreview(true));
      return alertBox(ui, errText(r.err));
    }
    const box = ui.querySelector<HTMLElement>('.preview-box')!;
    box.innerHTML = `<p class="status">${t('preview_wait')}</p>`;
    for (let i = 0; i < 60; i++) {
      await new Promise((res) => setTimeout(res, 2500));
      if (!ui.contains(box)) return;
      const s = await ugc.previewGet(r.data.preview_id);
      if (!s.ok) continue;
      if (s.data.status === 'done' && s.data.cfg) {
        pid = r.data.preview_id;
        sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(s.data.cfg));
        return showPreviewReady(pid);
      }
      if (s.data.status === 'failed') {
        box.innerHTML = `<p class="status bad">😕 ${esc(t(s.data.error === 'why_banned' ? 'e_banned_word' : 'failed').replace('{w}', ''))}</p>`;
        return;
      }
    }
  }

  function showPreviewReady(id: number): void {
    const box = ui.querySelector<HTMLElement>('.preview-box')!;
    box.innerHTML = `<p class="status ok">${t('preview_ready')}</p><button class="btn ghost" data-pv>${t('try_preview')}</button>`;
    box.querySelector('[data-pv]')!.addEventListener('click', () => o.openGame('u_preview'));
    pid = id;
  }

  async function doOrder(useCredit: boolean, force = false): Promise<void> {
    if (!parentOk()) return alertBox(ui, t('e_parent_ok_required'));
    const r = await ugc.order({ kind: 'gen', tier, engine, prompt: ta.value, preview_id: pid, use_credit: useCredit, force, parent_ok: tier === 'pro' ? parentOk() : undefined });
    if (!r.ok) {
      if (r.err?.error === 'needs_pro') return needsProDialog(() => void doOrder(useCredit, true));
      return alertBox(ui, errText(r.err));
    }
    await afterOrder(o, r.data);
  }

  function needsProDialog(cont: () => void): void {
    overlay(
      ui,
      `<p>${t('needs_pro')}</p><div class="menu">${cat.flags.pro ? `<button class="btn primary" data-act="pro">${t('switch_pro')}</button>` : ''}<button class="btn" data-act="cont">${t('continue_medium')}</button></div>`,
    );
    bind(ui, {
      pro: () => {
        closeOverlay(ui);
        describe(o, cat, me, 'pro', engine === 'platformer' || engine === 'maze' ? 'adventure' : engine, ta.value);
      },
      cont: () => {
        closeOverlay(ui);
        cont();
      },
    });
  }

  bind(ui, {
    back: () => chooseEngine(o, cat, me, tier),
    preview: () => void doPreview(),
    pay: () => void doOrder(false),
    credit: () => void doOrder(true),
  });
}

/** To'lov oynasi → navbat holati → tayyor. Tahrir va qo'shimchalar uchun ham ishlatiladi. */
export async function afterOrder(o: { ui: HTMLElement; openGame: (p: string) => void; home: () => void }, res: OrderRes): Promise<void> {
  const { ui } = o;
  if (res.status === 'pending' && res.invoice_url) {
    const st = await telegram.openInvoice(res.invoice_url);
    if (st === 'unsupported') return alertBox(ui, 'Telegram yangilang / Обновите Telegram');
    if (st !== 'paid' && st !== 'pending') return; // bekor qilindi
  }
  overlay(ui, `<div class="spin"></div><p class="status">${t('queued', { n: '…' })}</p><div class="menu"><button class="btn ghost" data-act="hide">${t('close')}</button></div>`);
  let stopped = false;
  bind(ui, {
    hide: () => {
      stopped = true;
      closeOverlay(ui);
      o.home();
    },
  });
  const fin = await pollOrder(
    res.order_id,
    (s) => {
      const p = ui.querySelector<HTMLElement>('.overlay .status');
      if (!p) return;
      if (s.status === 'queued') p.textContent = t('queued', { n: s.position || 1 });
      else if (s.status === 'running') p.textContent = t('running');
    },
    () => stopped,
  );
  if (stopped || !fin) return;
  closeOverlay(ui);
  if (fin.status === 'done') {
    telegram.haptic('success');
    overlay(ui, `<h2>${t('done')}</h2><div class="menu"><button class="btn primary" data-act="play">${t('play')}</button><button class="btn ghost" data-act="home">${t('profile')}</button></div>`);
    bind(ui, {
      play: () => {
        closeOverlay(ui);
        if (fin.game_id) o.openGame(`u_${fin.game_id}`);
      },
      home: () => {
        closeOverlay(ui);
        o.home();
      },
    });
  } else alertBox(ui, t('failed'));
}

export function alertBox(ui: HTMLElement, msg: string): void {
  telegram.haptic('warning');
  overlay(ui, `<p>${esc(msg)}</p><div class="menu"><button class="btn primary" data-act="ok">OK</button></div>`);
  bind(ui, { ok: () => closeOverlay(ui) });
}
