import { API_URL } from './env';
import { telegram } from './telegram';

export interface ScorePayload {
  game: string; // o'yin identifikatori, masalan "ball"
  level: number; // kunlik uchun 0
  daily?: string;
  score: number;
  timeMs: number;
  stars: number;
  cleared: number;
}

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  timeMs: number;
  me?: boolean;
}

export interface Board {
  top: BoardRow[];
  me: BoardRow | null;
}

export interface Profile {
  admin?: boolean;
  name: string;
  games: Record<string, { plays: number; best: number; stars: number }>;
}

async function req<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(API_URL + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Init-Data': telegram.initData,
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      // 5xx — server muammosi: xabar beramiz (4xx — odatiy rad etish, masalan natija mos emas)
      if (res.status >= 500) window.__report?.('api', `${path.split('?')[0]} → HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (e) {
    window.__report?.('api-network', `${path.split('?')[0]}: ${(e as Error)?.message ?? e}`);
    return null; // tarmoq yo'q — o'yin baribir ishlaydi
  }
}

export const api = {
  submitScore(p: ScorePayload): Promise<{ ok: boolean; rank?: number } | null> {
    return req('/api/score', { method: 'POST', body: JSON.stringify(p) });
  },
  leaderboard(game: string, q: { level?: number; daily?: string }): Promise<Board | null> {
    const qs = q.daily ? `daily=${encodeURIComponent(q.daily)}` : `level=${q.level ?? 1}`;
    return req(`/api/leaderboard?game=${encodeURIComponent(game)}&${qs}`);
  },
  profile(): Promise<Profile | null> {
    return req('/api/me');
  },
};
