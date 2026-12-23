/* Telegram Mini App API ustidan yupqa qatlam. Telegram'dan tashqarida (oddiy brauzerda) ham xatosiz ishlaydi. */

interface TgHaptic {
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  notificationOccurred(type: 'error' | 'success' | 'warning'): void;
  selectionChanged(): void;
}

interface TgCloudStorage {
  setItem(key: string, value: string, cb?: (err: string | null, ok?: boolean) => void): void;
  getItem(key: string, cb: (err: string | null, value?: string) => void): void;
}

interface TgBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name?: string; username?: string }; start_param?: string };
  version: string;
  platform: string;
  isVersionAtLeast(v: string): boolean;
  ready(): void;
  expand(): void;
  close(): void;
  requestFullscreen?(): void;
  lockOrientation?(): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  setBottomBarColor?(c: string): void;
  openTelegramLink?(url: string): void;
  openInvoice?(url: string, cb?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void): void;
  onEvent(ev: string, cb: () => void): void;
  HapticFeedback?: TgHaptic;
  CloudStorage?: TgCloudStorage;
  BackButton?: TgBackButton;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const raw: TgWebApp | undefined = window.Telegram?.WebApp;
/** Haqiqiy Telegram ichida ochilganmi (initData bo'sh emas). */
export const inTelegram = !!raw && !!raw.initData;
const tg = inTelegram ? raw : undefined;

function atLeast(v: string): boolean {
  try {
    return !!tg && tg.isVersionAtLeast(v);
  } catch {
    return false;
  }
}

/** Telefon tik holatdami (eni bo'yidan kichik). */
export const isPortrait = (): boolean => window.innerHeight >= window.innerWidth;

/** Telefon yoki planshet (kompyuterda yotiq oyna — odatiy holat, so'ramaymiz). */
export const isMobile = (): boolean =>
  tg ? tg.platform === 'android' || tg.platform === 'ios' : matchMedia('(pointer: coarse)').matches;

export function initTelegram(bg: string): void {
  if (!tg) return;
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor?.(bg);
    tg.setBackgroundColor?.(bg);
    if (atLeast('7.10')) tg.setBottomBarColor?.(bg);
    // Pastga surilganda Mini App yopilib ketmasin — o'yinda juda muhim
    if (atLeast('7.7')) tg.disableVerticalSwipes?.();
    if (atLeast('8.0')) {
      // Faqat telefonlarda to'liq ekran (kompyuterda oyna kerak emas)
      if (tg.platform === 'android' || tg.platform === 'ios') tg.requestFullscreen?.();
      // Qulf faqat TIK holatda: lockOrientation() hozirgi holatni qulflaydi — yotiq bo'lsa yotiq qolib ketardi.
      // Yotiq ochilsa — main.ts "telefonni buring" deb so'raydi va burilganda qulflaydi.
      if (isPortrait()) tg.lockOrientation?.();
    }
  } catch (e) {
    console.warn('Telegram init', e);
  }
}

export const telegram = {
  get initData(): string {
    return tg?.initData ?? '';
  },
  get userName(): string {
    const u = tg?.initDataUnsafe.user;
    return u?.first_name || u?.username || 'Mehmon';
  },
  get startParam(): string {
    return tg?.initDataUnsafe.start_param ?? '';
  },

  haptic(kind: 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning'): void {
    const h = tg?.HapticFeedback;
    if (!h) return;
    try {
      if (kind === 'success' || kind === 'error' || kind === 'warning') h.notificationOccurred(kind);
      else h.impactOccurred(kind);
    } catch {
      /* eski versiya */
    }
  },

  closingConfirmation(on: boolean): void {
    try {
      if (on) tg?.enableClosingConfirmation?.();
      else tg?.disableClosingConfirmation?.();
    } catch {
      /* e'tiborsiz */
    }
  },

  /** Ilova fonga o'tganda/qaytganda (Bot API 8.0+). */
  onActiveChange(cb: (active: boolean) => void): void {
    if (!tg || !atLeast('8.0')) return;
    tg.onEvent('deactivated', () => cb(false));
    tg.onEvent('activated', () => cb(true));
  },

  /** Hozirgi holatni (tik) qulflash — telefon burilsa ham Mini App aylanmaydi. Bot API 8.0+. */
  lockPortrait(): void {
    try {
      if (tg && atLeast('8.0') && isPortrait()) tg.lockOrientation?.();
    } catch {
      /* eski versiya */
    }
  },

  backButton(cb: (() => void) | null): void {
    const b = tg?.BackButton;
    if (!b) return;
    if (current) b.offClick(current);
    current = cb;
    if (cb) {
      b.onClick(cb);
      b.show();
    } else b.hide();
  },

  cloudGet(key: string): Promise<string | null> {
    return new Promise((resolve) => {
      const cs = tg?.CloudStorage;
      if (!cs || !atLeast('6.9')) return resolve(null);
      const timer = setTimeout(() => resolve(null), 2500);
      cs.getItem(key, (err, value) => {
        clearTimeout(timer);
        resolve(err ? null : (value ?? null));
      });
    });
  },

  cloudSet(key: string, value: string): void {
    const cs = tg?.CloudStorage;
    if (!cs || !atLeast('6.9')) return;
    try {
      cs.setItem(key, value);
    } catch {
      /* e'tiborsiz */
    }
  },

  /** Boshqa botga / kanalga o'tish (masalan Choyxona). */
  openLink(url: string): void {
    if (tg?.openTelegramLink && url.startsWith('https://t.me/')) tg.openTelegramLink(url);
    else window.open(url, '_blank');
  },

  /** Telegram Stars to'lov oynasi. Natija: paid | cancelled | failed | pending. */
  openInvoice(url: string): Promise<string> {
    return new Promise((resolve) => {
      if (!tg?.openInvoice || !atLeast('6.1')) {
        resolve('unsupported');
        return;
      }
      try {
        tg.openInvoice(url, (status) => resolve(status));
      } catch {
        resolve('failed');
      }
    });
  },

  share(url: string, text: string): void {
    const link = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(link);
    else window.open(link, '_blank');
  },
};

let current: (() => void) | null = null;
