/*
 * Har bir o'yin shu "shartnoma"ga bo'ysunadi. Katalog o'yinni faqat shu orqali ochadi va yopadi.
 * Yangi o'yin qo'shish: games/<nom>/ papka + registry.ts ga bitta yozuv.
 */

export interface GameContext {
  /** O'yin ekranlari (menyu, HUD, oynalar) uchun DOM qatlam. */
  ui: HTMLElement;
  /** Canvas joylashadigan element. */
  stage: HTMLElement;
  /** Katalogga qaytish. */
  exit(): void;
  /** Deep-link qo'shimchasi: "ball_daily" => "daily". */
  param: string;
}

export interface GameHandle {
  /** Xotirani to'liq tozalash: canvas, teksturalar, tinglovchilar. */
  destroy(): void;
  /** Ilova fonga o'tdi (qo'ng'iroq, boshqa chat) — pauza qilish. */
  onHide(): void;
}

export interface GameModule {
  mount(ctx: GameContext): Promise<GameHandle>;
}

export interface GameMeta {
  id: string; // server bilan bir xil: server/app/games.py dagi kalit
  title: string;
  tagline: string;
  icon: string; // emoji
  /** Ixtiyoriy SVG logo — bo'lsa, katalogda emoji o'rniga chiqadi. */
  logo?: string;
  accent: string; // kartochka rangi
  /** Kodni faqat o'yin tanlanganda yuklaydi (alohida JS bo'lak). */
  load?: () => Promise<GameModule>;
  /** Katalog kartochkasidagi qisqa holat (localStorage'dan, yengil). */
  summary?: () => string;
  /** Tez kunda — hali tayyor emas. */
  soon?: boolean;
  /** Katalogda ko'rinmaydi (masalan foydalanuvchi o'yinlari o'yinchisi: ?game=u_<id>). */
  hidden?: boolean;
}
