/* /api/ugc/* uchun mijoz. Xato bo'lsa ham server javobini qaytaradi ({error: 'kod', ...}). */
import { API_URL } from '../shared/env';
import { telegram } from '../shared/telegram';

export interface ApiErr {
  error: string;
  [k: string]: unknown;
}
export type Res<T> = { ok: true; data: T } | { ok: false; err: ApiErr | null };

async function call<T>(path: string, body?: unknown): Promise<Res<T>> {
  try {
    const res = await fetch(API_URL + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': telegram.initData },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* bo'sh javob */
    }
    if (!res.ok) {
      if (res.status >= 500) window.__report?.('api', `${path.split('?')[0]} → HTTP ${res.status}`);
      return { ok: false, err: (data as ApiErr) ?? { error: `http_${res.status}` } };
    }
    return { ok: true, data: data as T };
  } catch (e) {
    window.__report?.('api-network', `${path.split('?')[0]}: ${(e as Error)?.message ?? e}`);
    return { ok: false, err: null };
  }
}

export interface TierInfo {
  id: string;
  price: number;
  prompt_max: number;
  max_levels: number;
  max_questions: number;
  watermark: string;
  leaderboard: boolean;
  edits: number;
  edit_days: number;
  extra_heroes: boolean;
  active_limit: number;
}
export interface AddonInfo {
  id: string;
  price: number;
  tiers: string[];
}
export interface Catalog {
  tiers: Record<string, TierInfo>;
  engines: Record<string, { min_tier: string; icon: string }>;
  addons: Record<string, AddonInfo>;
  assets: { heroes: string[]; heroes_extra: string[]; enemies: string[]; items: string[]; goals: string[]; balls: string[]; themes: string[] };
  flags: Record<string, boolean>;
  support: string;
  discount_pct: number;
}
export interface MyGame {
  id: string;
  tier: string;
  engine: string;
  title: string;
  catalog: string;
  watermark: string;
  leaderboard: number;
  sprites: number;
  edits_left: number;
  edits_until: number;
  top_until: number;
  players: number;
  plays: number;
}
export interface Me {
  lang: 'uz' | 'ru';
  parent_ok: boolean;
  credits: Record<string, { n: number; soonest: number }>;
  games: MyGame[];
  streak: number;
  flags: Record<string, boolean>;
  support: string;
  free_active: number;
  orders: { id: number; kind: string; status: string; game_id: string }[];
}
export interface OrderRes {
  order_id: number;
  status: string;
  invoice_url?: string;
  stars?: number;
  discount?: boolean;
  allowance?: boolean;
}
export interface OrderState {
  id: number;
  kind: string;
  status: string;
  game_id: string;
  error: string;
  position: number;
}
export interface PlayerGame {
  id: string;
  tier: string;
  engine: string;
  cfg: GameCfg;
  watermark: string;
  leaderboard: boolean;
  catalog: string;
  mine: boolean;
  author: string;
  remixable: boolean;
}
export interface CatalogGame {
  id: string;
  engine: string;
  title: string;
  tier: string;
  players: number;
  author: string;
  ad: boolean;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GameCfg = Record<string, any> & { engine: string; title: string; theme?: string };

export const ugc = {
  tiers: () => call<Catalog>('/api/ugc/tiers'),
  me: () => call<Me>('/api/ugc/me'),
  setLang: (lang: string) => call('/api/ugc/lang', { lang }),
  ref: (inviter: string) => call('/api/ugc/ref', { inviter }),
  createFree: (engine: string, cfg: GameCfg) => call<{ game_id: string }>('/api/ugc/free', { engine, cfg }),
  editFree: (game_id: string, cfg: GameCfg) => call('/api/ugc/free/edit', { game_id, cfg }),
  remix: (game_id: string) => call<{ game_id: string }>('/api/ugc/remix', { game_id }),
  preview: (b: { tier: string; engine: string; prompt: string; force?: boolean }) => call<{ preview_id: number }>('/api/ugc/preview', b),
  previewGet: (id: number) => call<{ status: string; error: string; cfg: GameCfg | null; engine: string }>(`/api/ugc/preview/${id}`),
  order: (b: Record<string, unknown>) => call<OrderRes>('/api/ugc/order', b),
  orderGet: (id: number) => call<OrderState>(`/api/ugc/order/${id}`),
  game: (id: string) => call<PlayerGame>(`/api/ugc/game/${id}`),
  played: (game_id: string) => call('/api/ugc/played', { game_id }),
  score: (game_id: string, score: number, timeMs: number) => call<{ rank: number | null }>('/api/ugc/score', { game_id, score, timeMs }),
  board: (game_id: string) => call<{ top: { rank: number; name: string; score: number; me?: boolean }[]; me: { rank: number; score: number } | null }>(
    `/api/ugc/board?game_id=${encodeURIComponent(game_id)}`,
  ),
  report: (game_id: string, reason: string) => call('/api/ugc/report', { game_id, reason }),
  submit: (game_id: string) => call('/api/ugc/submit', { game_id }),
  catalog: (sort: string) => call<{ games: CatalogGame[] }>(`/api/ugc/catalog?sort=${sort}`),
  legal: (doc: string, lang: string) => call<{ text: string }>(`/api/ugc/legal?doc=${doc}&lang=${lang}`),
};

let tiersCache: Catalog | null = null;
export async function getTiers(): Promise<Catalog | null> {
  if (tiersCache) return tiersCache;
  const r = await ugc.tiers();
  if (r.ok) tiersCache = r.data;
  return tiersCache;
}

/** Buyurtma holatini kuzatish (tayyor yoki xato bo'lguncha). */
export async function pollOrder(id: number, onTick: (s: OrderState) => void, stop: () => boolean): Promise<OrderState | null> {
  for (let i = 0; i < 200 && !stop(); i++) {
    const r = await ugc.orderGet(id);
    if (r.ok) {
      onTick(r.data);
      if (['done', 'failed', 'refunded', 'cancelled'].includes(r.data.status)) return r.data;
    }
    await new Promise((res) => setTimeout(res, i < 10 ? 2500 : 5000));
  }
  return null;
}
