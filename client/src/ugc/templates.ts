/* Bepul tarif uchun 20 ta tayyor shablon (har bir bepul turdan 5 tadan). Matnlar uz/ru. */
import type { GameCfg } from './api';
import { lang } from './i18n';

type Q = { q: [string, string]; a: [string, string][]; c: number };

const QUIZZES: { title: [string, string]; theme: string; qs: Q[] }[] = [
  {
    title: ['Futbol bilimdoni', 'Знаток футбола'],
    theme: 'kun',
    qs: [
      { q: ['2022-yilgi Jahon chempionatida qaysi davlat g‘olib bo‘ldi?', 'Кто выиграл чемпионат мира 2022 года?'], a: [['Argentina', 'Аргентина'], ['Fransiya', 'Франция'], ['Braziliya', 'Бразилия']], c: 0 },
      { q: ['Maydonda bitta jamoadan nechta o‘yinchi o‘ynaydi?', 'Сколько игроков одной команды на поле?'], a: [['10', '10'], ['11', '11'], ['12', '12']], c: 1 },
      { q: ['“Real Madrid” qaysi davlat klubi?', '«Реал Мадрид» — клуб какой страны?'], a: [['Italiya', 'Италия'], ['Angliya', 'Англия'], ['Ispaniya', 'Испания']], c: 2 },
      { q: ['Penalti necha metrdan tepiladi?', 'С какого расстояния бьют пенальти?'], a: [['9 metr', '9 метров'], ['11 metr', '11 метров'], ['16 metr', '16 метров']], c: 1 },
      { q: ['O‘zbekiston terma jamoasi 2026-yilgi Jahon chempionatiga yo‘llanma oldimi?', 'Вышла ли сборная Узбекистана на чемпионат мира 2026?'], a: [['Ha', 'Да'], ['Yo‘q', 'Нет']], c: 0 },
    ],
  },
  {
    title: ['O‘zbekistonni bilasanmi?', 'Знаешь Узбекистан?'],
    theme: 'chol',
    qs: [
      { q: ['O‘zbekiston poytaxti qaysi shahar?', 'Столица Узбекистана?'], a: [['Samarqand', 'Самарканд'], ['Toshkent', 'Ташкент'], ['Buxoro', 'Бухара']], c: 1 },
      { q: ['Registon maydoni qaysi shaharda?', 'В каком городе площадь Регистан?'], a: [['Samarqand', 'Самарканд'], ['Xiva', 'Хива'], ['Qo‘qon', 'Коканд']], c: 0 },
      { q: ['Ichan qal’a qaysi shaharda joylashgan?', 'Где находится Ичан-Кала?'], a: [['Buxoro', 'Бухара'], ['Termiz', 'Термез'], ['Xiva', 'Хива']], c: 2 },
      { q: ['Qaysi biri O‘zbekiston daryosi?', 'Какая река течёт в Узбекистане?'], a: [['Amudaryo', 'Амударья'], ['Volga', 'Волга'], ['Dunay', 'Дунай']], c: 0 },
      { q: ['O‘zbekistonda nechta viloyat bor?', 'Сколько областей в Узбекистане?'], a: [['10', '10'], ['12', '12'], ['14', '14']], c: 1 },
    ],
  },
  {
    title: ['Tez hisobla!', 'Считай быстро!'],
    theme: 'shahar',
    qs: [
      { q: ['7 × 8 = ?', '7 × 8 = ?'], a: [['54', '54'], ['56', '56'], ['64', '64']], c: 1 },
      { q: ['100 − 37 = ?', '100 − 37 = ?'], a: [['63', '63'], ['73', '73'], ['67', '67']], c: 0 },
      { q: ['15 + 27 = ?', '15 + 27 = ?'], a: [['32', '32'], ['41', '41'], ['42', '42']], c: 2 },
      { q: ['12 : 4 = ?', '12 : 4 = ?'], a: [['3', '3'], ['4', '4'], ['6', '6']], c: 0 },
      { q: ['9 × 9 = ?', '9 × 9 = ?'], a: [['72', '72'], ['81', '81'], ['99', '99']], c: 1 },
    ],
  },
  {
    title: ['Hayvonot olami', 'Мир животных'],
    theme: 'orman',
    qs: [
      { q: ['Quruqlikdagi eng katta hayvon?', 'Самое большое сухопутное животное?'], a: [['Jirafa', 'Жираф'], ['Fil', 'Слон'], ['Ayiq', 'Медведь']], c: 1 },
      { q: ['Qaysi biri sut emizuvchi?', 'Кто из них млекопитающее?'], a: [['Delfin', 'Дельфин'], ['Akula', 'Акула'], ['Toshbaqa', 'Черепаха']], c: 0 },
      { q: ['O‘rgimchakning nechta oyog‘i bor?', 'Сколько ног у паука?'], a: [['6', '6'], ['8', '8'], ['10', '10']], c: 1 },
      { q: ['Qaysi qush ucha olmaydi?', 'Какая птица не умеет летать?'], a: [['Burgut', 'Орёл'], ['Chumchuq', 'Воробей'], ['Pingvin', 'Пингвин']], c: 2 },
      { q: ['Tuyaning o‘rkachida nima to‘planadi?', 'Что запасается в горбе верблюда?'], a: [['Yog‘', 'Жир'], ['Suv', 'Вода'], ['Havo', 'Воздух']], c: 0 },
    ],
  },
  {
    title: ['Koinot sirlari', 'Тайны космоса'],
    theme: 'koinot',
    qs: [
      { q: ['Quyoshga eng yaqin sayyora?', 'Ближайшая к Солнцу планета?'], a: [['Venera', 'Венера'], ['Merkuriy', 'Меркурий'], ['Mars', 'Марс']], c: 1 },
      { q: ['Quyosh tizimidagi eng katta sayyora?', 'Самая большая планета Солнечной системы?'], a: [['Yupiter', 'Юпитер'], ['Saturn', 'Сатурн'], ['Yer', 'Земля']], c: 0 },
      { q: ['Oy — bu Yerning …', 'Луна — это … Земли'], a: [['yulduzi', 'звезда'], ['yo‘ldoshi', 'спутник'], ['kometasi', 'комета']], c: 1 },
      { q: ['Quyosh — bu …', 'Солнце — это …'], a: [['sayyora', 'планета'], ['kometa', 'комета'], ['yulduz', 'звезда']], c: 2 },
      { q: ['“Qizil sayyora” deb qaysi sayyorani aytishadi?', 'Какую планету называют «красной»?'], a: [['Mars', 'Марс'], ['Neptun', 'Нептун'], ['Uran', 'Уран']], c: 0 },
    ],
  },
];

const RUNNERS: { title: [string, string]; theme: string; hero: string; obstacle: string; coin: string }[] = [
  { title: ['Mushuk o‘rmonda', 'Кот в лесу'], theme: 'orman', hero: '🐱', obstacle: '🪨', coin: '🍎' },
  { title: ['Koinot raketasi', 'Космическая ракета'], theme: 'koinot', hero: '🚀', obstacle: '👾', coin: '⭐' },
  { title: ['Cho‘l tulkisi', 'Лис в пустыне'], theme: 'chol', hero: '🦊', obstacle: '🌵', coin: '🪙' },
  { title: ['Qishki quyon', 'Зимний заяц'], theme: 'qish', hero: '🐰', obstacle: '🐺', coin: '💎' },
  { title: ['Shahar chempioni', 'Чемпион города'], theme: 'shahar', hero: '⚽', obstacle: '💣', coin: '🏆' },
];

const BREAKOUTS: { title: [string, string]; theme: string; ball: string; patterns: string[] }[] = [
  { title: ['Klassik g‘isht', 'Классика'], theme: 'kun', ball: '⚪', patterns: ['full', 'pyramid', 'checker'] },
  { title: ['Yurakni buz', 'Разбей сердце'], theme: 'konfet', ball: '💎', patterns: ['heart', 'wave', 'heart'] },
  { title: ['Futbol devori', 'Футбольная стенка'], theme: 'shahar', ball: '⚽', patterns: ['pyramid', 'full', 'random'] },
  { title: ['Dengiz to‘lqini', 'Морская волна'], theme: 'dengiz', ball: '🟡', patterns: ['wave', 'checker', 'wave'] },
  { title: ['Vulqon toshlari', 'Камни вулкана'], theme: 'vulqon', ball: '🔴', patterns: ['random', 'full', 'pyramid'] },
];

const TOWERS: { title: [string, string]; theme: string }[] = [
  { title: ['Osmono‘par bino', 'Небоскрёб'], theme: 'shahar' },
  { title: ['Koinotga yo‘l', 'Дорога в космос'], theme: 'koinot' },
  { title: ['Shirin minora', 'Сладкая башня'], theme: 'konfet' },
  { title: ['Muz qasri', 'Ледяной замок'], theme: 'qish' },
  { title: ['Vulqon ustida', 'Над вулканом'], theme: 'vulqon' },
];

const L = (p: [string, string]): string => p[lang === 'ru' ? 1 : 0];

export interface Template {
  engine: string;
  cfg: GameCfg;
}

export function templates(engine: string): Template[] {
  if (engine === 'quiz')
    return QUIZZES.map((x) => ({
      engine,
      cfg: { engine, title: L(x.title), theme: x.theme, time_per_q: 15, questions: x.qs.map((q) => ({ q: L(q.q), answers: q.a.map(L), correct: q.c })) },
    }));
  if (engine === 'runner')
    return RUNNERS.map((x) => ({
      engine,
      cfg: {
        engine,
        title: L(x.title),
        theme: x.theme,
        hero: x.hero,
        obstacle: x.obstacle,
        coin: x.coin,
        levels: [1, 2, 3, 4, 5].map((i) => ({ name: `${i}`, length: 20 + i * 8, speed: Math.min(5, i), obstacles: Math.min(5, i), coins: 3 })),
      },
    }));
  if (engine === 'breakout')
    return BREAKOUTS.map((x) => ({
      engine,
      cfg: {
        engine,
        title: L(x.title),
        theme: x.theme,
        ball: x.ball,
        levels: x.patterns.map((p, i) => ({ name: `${i + 1}`, pattern: p, rows: 3 + i * 2, speed: 1 + i, bonus: 3 })),
      },
    }));
  if (engine === 'tower')
    return TOWERS.map((x) => ({
      engine,
      cfg: { engine, title: L(x.title), theme: x.theme, levels: [1, 2, 3, 4, 5].map((i) => ({ name: `${i}`, target: 8 + i * 6, speed: i, width: 80 - i * 6 })) },
    }));
  return [];
}

export const FREE_ENGINES = ['quiz', 'runner', 'breakout', 'tower'];
