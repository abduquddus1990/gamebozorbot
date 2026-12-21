import { telegram } from './telegram';

/**
 * Har bir o'yin uchun alohida saqlash joyi: localStorage + Telegram CloudStorage.
 * Kalit: gh_<nom>_v1. Bulut bilan birlashtirish qoidasini o'yin o'zi beradi (odatda "eng yaxshisi qoladi").
 */
export class Store<T extends object> {
  readonly data: T;
  private key: string;
  private timer = 0;

  constructor(
    name: string,
    private defaults: () => T,
    private merge: (local: T, cloud: T) => T,
  ) {
    this.key = `gh_${name}_v1`;
    this.data = this.parse(localStorage.getItem(this.key)) ?? defaults();
  }

  private parse(s: string | null): T | null {
    if (!s) return null;
    try {
      return { ...this.defaults(), ...(JSON.parse(s) as Partial<T>) };
    } catch {
      return null;
    }
  }

  /** Ilova ochilganda bir marta: bulutdagi nusxa bilan birlashtirish (telefon almashsa ham yo'qolmaydi). */
  async syncCloud(): Promise<boolean> {
    const cloud = this.parse(await telegram.cloudGet(this.key));
    if (!cloud) return false;
    Object.assign(this.data, this.merge(this.data, cloud));
    this.saveLocal();
    return true;
  }

  save(): void {
    this.saveLocal();
    clearTimeout(this.timer);
    // CloudStorage'ga tez-tez yozmaslik (limit bor)
    this.timer = window.setTimeout(() => telegram.cloudSet(this.key, JSON.stringify(this.data)), 1500);
  }

  private saveLocal(): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* xotira to'la */
    }
  }
}

/** Umumiy sozlamalar (hamma o'yinga): tovush, grafika sifati. */
export interface Settings {
  muted: boolean;
  /** Shaxmat: botga qarshi qaysi rang bilan o'ynash (0 oq, 1 qora). */
  chessColor?: 0 | 1;
  /** Shaxmat: do'st bilan o'yinda har tomonga beriladigan vaqt (daqiqa). */
  chessClock?: number;
}

export const settings = new Store<Settings>(
  'settings',
  () => ({ muted: false }),
  (local) => local,
);
