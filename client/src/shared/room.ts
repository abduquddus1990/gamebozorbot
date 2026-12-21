/*
 * Online xona (do'st bilan navbatma-navbat). Server qoidalarni bilmaydi — holat o'yinning o'z JSON'i.
 * Ishlatish: Room.create('bilyard', state) yoki Room.join(id); keyin room.listen(cb) — har yangilikda cb.
 * Yurish: room.send(state, nextTurn, done?).
 */
import { API_URL } from './env';
import { inTelegram, telegram } from './telegram';
import { deepLink } from './env';

export interface RoomData<S> {
  id: string;
  game: string;
  seat: number; // 0 — yaratgan, 1 — qo'shilgan, -1 — tomoshabin
  names: [string, string];
  turn: number;
  status: 'wait' | 'play' | 'done';
  ver: number;
  state: S | null;
  /** Server vaqti (ms) — shaxmat soatini to'g'ri ko'rsatish uchun. */
  now?: number;
}

async function call<T>(path: string, init?: RequestInit, signal?: AbortSignal): Promise<{ data: T | null; status: number }> {
  try {
    const res = await fetch(API_URL + path, {
      ...init,
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': telegram.initData },
    });
    if (!res.ok) return { data: null, status: res.status };
    return { data: (await res.json()) as T, status: res.status };
  } catch {
    return { data: null, status: 0 };
  }
}

export class Room<S> {
  data: RoomData<S>;
  /** server_vaqti - Date.now() (ms). */
  skew = 0;
  private alive = true;
  private ctrl: AbortController | null = null;

  private constructor(d: RoomData<S>) {
    this.data = d;
    this.sync(d);
  }

  private sync(d: RoomData<S>): void {
    if (typeof d.now === 'number') this.skew = d.now - Date.now();
  }

  /** Server bo'yicha hozirgi vaqt (ms). */
  serverNow(): number {
    return Date.now() + this.skew;
  }

  static get available(): boolean {
    return inTelegram;
  }

  /** clock — har tomonga vaqt (daqiqa); server hisoblaydi va vaqti tugaganni yutqazgan deb belgilaydi. */
  static async create<S>(game: string, state: S, opts: { clock?: number } = {}): Promise<Room<S> | null> {
    const r = await call<RoomData<S>>('/api/room', { method: 'POST', body: JSON.stringify({ game, state, clock: opts.clock }) });
    return r.data ? new Room(r.data) : null;
  }

  static async join<S>(id: string): Promise<Room<S> | null> {
    const r = await call<RoomData<S>>('/api/room/join', { method: 'POST', body: JSON.stringify({ id }) });
    return r.data ? new Room(r.data) : null;
  }

  get myTurn(): boolean {
    return this.data.status === 'play' && this.data.turn === this.data.seat;
  }

  /** Do'stga yuboriladigan havola. */
  link(): string {
    return deepLink(`${this.data.game}_r${this.data.id}`);
  }

  invite(text: string): void {
    telegram.share(this.link(), text);
  }

  /** Long-poll: har yangi versiyada cb chaqiriladi (o'zimizning yurishimiz ham). */
  listen(cb: (d: RoomData<S>) => void): void {
    const loop = async () => {
      let fails = 0;
      while (this.alive) {
        this.ctrl = new AbortController();
        const r = await call<RoomData<S>>(`/api/room?id=${this.data.id}&since=${this.data.ver}`, undefined, this.ctrl.signal);
        if (!this.alive) return;
        if (r.data) {
          fails = 0;
          this.sync(r.data);
          if (r.data.ver !== this.data.ver || r.data.status !== this.data.status) {
            this.data = r.data;
            cb(r.data);
          }
          if (r.data.status === 'done') return;
        } else {
          fails++;
          await new Promise((res) => setTimeout(res, Math.min(10_000, 1000 * fails)));
        }
      }
    };
    void loop();
  }

  /** Yurish yuborish. false — rad etildi (navbat emas / eski versiya / tarmoq). */
  async send(state: S, turn: number, done = false): Promise<boolean> {
    const r = await call<RoomData<S>>('/api/room/move', {
      method: 'POST',
      body: JSON.stringify({ id: this.data.id, ver: this.data.ver, state, turn, status: done ? 'done' : undefined }),
    });
    if (r.data) {
      this.data = r.data;
      this.sync(r.data);
      return true;
    }
    return false;
  }

  /** Taslim bo'lish — navbat kimda bo'lishidan qat'i nazar. Server holatga `resign: <o'rindiq>` yozadi. */
  async resign(): Promise<boolean> {
    const r = await call<RoomData<S>>('/api/room/resign', { method: 'POST', body: JSON.stringify({ id: this.data.id }) });
    if (r.data) {
      this.data = r.data;
      return true;
    }
    return false;
  }

  /** Durang: offer — taklif, accept — qabul, decline — rad. */
  async draw(act: 'offer' | 'accept' | 'decline'): Promise<boolean> {
    const r = await call<RoomData<S>>('/api/room/draw', { method: 'POST', body: JSON.stringify({ id: this.data.id, act }) });
    if (r.data) {
      this.data = r.data;
      this.sync(r.data);
      return true;
    }
    return false;
  }

  close(): void {
    this.alive = false;
    this.ctrl?.abort();
  }
}
