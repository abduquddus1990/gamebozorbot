/* "Bu qaysi davlat?" — savollar va ochko (grafikasiz). */
import { COUNTRIES, type Country } from './data';
import { hashString, mulberry32 } from '../../shared/rng';

export type QType = 'flag' | 'shape' | 'pickFlag' | 'capital';

export interface Question {
  type: QType;
  target: Country;
  options: Country[]; // 4 ta, aralashtirilgan
}

export const QUESTIONS = 15;
export const LIVES = 3;
export const TIME_S = 10;

export function poolFor(level: number): Country[] {
  return level === 0 ? COUNTRIES : COUNTRIES.filter((c) => c.region === level);
}

function shuffle<T>(a: T[], rnd: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Quiz {
  readonly questions: Question[];
  idx = 0;
  lives = LIVES;
  score = 0;
  streak = 0;
  bestStreak = 0;
  correct = 0;
  known: string[] = [];
  over = false;

  constructor(
    readonly level: number,
    seed: number,
  ) {
    const rnd = mulberry32(seed);
    const pool = poolFor(level);
    const targets = shuffle([...pool], rnd).slice(0, QUESTIONS);
    const types: QType[] = ['flag', 'flag', 'flag', 'shape', 'shape', 'shape', 'pickFlag', 'pickFlag', 'capital', 'capital'];
    this.questions = targets.map((target, i) => {
      // birinchi savol — doim bayroq (oson kirish)
      let type = i === 0 ? 'flag' : types[Math.floor(rnd() * types.length)];
      if (type === 'capital' && !target.capital) type = 'flag';
      const others = shuffle(
        pool.filter((c) => c !== target && (type !== 'capital' || (c.capital && c.capital !== target.capital))),
        rnd,
      ).slice(0, 3);
      return { type, target, options: shuffle([target, ...others], rnd) };
    });
  }

  static forLevel(level: number, day?: string): Quiz {
    const seed = level === 0 ? hashString('davlat:' + day) : (Math.random() * 2 ** 32) >>> 0;
    return new Quiz(level, seed);
  }

  get q(): Question {
    return this.questions[this.idx];
  }

  /** Javob: tanlangan davlat (null — vaqt tugadi), qolgan vaqt soniyada. */
  answer(pick: Country | null, timeLeft: number): { ok: boolean; gained: number } {
    const ok = pick === this.q.target;
    let gained = 0;
    if (ok) {
      gained = 100 + Math.round(Math.max(0, timeLeft) * 10) + 20 * Math.min(this.streak, 10);
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.correct++;
      this.known.push(this.q.target.code);
    } else {
      this.streak = 0;
      this.lives--;
    }
    this.score += gained;
    return { ok, gained };
  }

  /** Keyingi savolga o'tish; false — o'yin tugadi. */
  next(): boolean {
    if (this.lives <= 0 || this.idx >= this.questions.length - 1) {
      this.over = true;
      return false;
    }
    this.idx++;
    return true;
  }

  get stars(): number {
    if (this.lives <= 0) return this.correct >= 10 ? 1 : 0;
    return this.correct >= 15 ? 3 : this.correct >= 13 ? 2 : this.correct >= 10 ? 1 : 0;
  }
}

/** "Fransiya" -> "Fransiyaning". */
export const genitive = (name: string): string => name + 'ning';
