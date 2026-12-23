/* Mini App tili: o'zbek (lotin) / rus. Tanlov localStorage + serverda (bot xabarlari ham shu tilda). */
export type Lang = 'uz' | 'ru';

const KEY = 'gh_lang_v1';

function detect(): Lang {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'uz' || s === 'ru') return s;
  } catch {
    /* e'tiborsiz */
  }
  const code = (window.Telegram?.WebApp as { initDataUnsafe?: { user?: { language_code?: string } } } | undefined)?.initDataUnsafe
    ?.user?.language_code;
  return code && ['ru', 'uk', 'be', 'kk', 'ky', 'tg'].includes(code.slice(0, 2)) ? 'ru' : 'uz';
}

export let lang: Lang = detect();

export function setLang(l: Lang): void {
  lang = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* e'tiborsiz */
  }
  document.documentElement.lang = l;
}

type Dict = Record<string, [string, string]>;

const D: Dict = {
  // umumiy
  hello: ['Salom', 'Привет'],
  games: ['O‘yinlar', 'Игры'],
  create: ['Yaratish', 'Создать'],
  profile: ['Profil', 'Профиль'],
  back: ['‹ Orqaga', '‹ Назад'],
  close: ['Yopish', 'Закрыть'],
  play: ['▶ O‘ynash', '▶ Играть'],
  share: ['📤 Do‘stlarga ulash', '📤 Поделиться'],
  loading: ['Yuklanmoqda…', 'Загрузка…'],
  net_error: ['Internet yoki server xatosi. Qayta urinib ko‘r.', 'Ошибка сети или сервера. Попробуй ещё раз.'],
  support: ['💬 Savol va takliflar bo‘yicha @{u} ga murojaat qiling', '💬 По вопросам и предложениям пишите @{u}'],
  browser_hint: ['Brauzer rejimi: reyting va o‘yin yaratish faqat Telegram ichida ishlaydi.', 'Режим браузера: рейтинг и создание игр работают только в Telegram.'],
  ugc_section: ['Foydalanuvchilar o‘yinlari', 'Игры пользователей'],
  ugc_empty: ['Hali katalogda o‘yin yo‘q — birinchi bo‘l!', 'В каталоге пока пусто — стань первым!'],
  ad: ['Reklama', 'Реклама'],
  top: ['Top', 'Топ'],
  new: ['Yangi', 'Новые'],
  players: ['o‘yinchi', 'игроков'],
  by: ['muallif', 'автор'],

  // tariflar
  tier_free: ['Bepul', 'Бесплатно'],
  tier_medium: ['O‘rta', 'Средний'],
  tier_pro: ['Pro', 'Pro'],
  tier_free_sub: ['Shablondan o‘yin', 'Игра из шаблона'],
  tier_medium_sub: ['O‘z g‘oyang bilan', 'По твоей идее'],
  tier_pro_sub: ['Katta o‘yin', 'Большая игра'],

  // ko'rsatma (Yaratish bo'limi)
  g_free: [
    'Tayyor o‘yinni tanla (Viktorina, Yuguruvchi, To‘p-g‘isht, Minora). Nomini, qahramonini, ranglarini va savollarini o‘zgartir.\n• 5 tagacha level yoki 10 ta savol\n• 3 ta o‘yin birdaniga faol tura oladi\n• O‘yinda “Gamebozor” belgisi bo‘ladi',
    'Выбери готовую игру (Викторина, Раннер, Арканоид, Башня). Меняй название, героя, цвета и вопросы.\n• до 5 уровней или 10 вопросов\n• одновременно до 3 активных игр\n• в игре будет значок «Gamebozor»',
  ],
  g_medium: [
    'O‘yiningni so‘z bilan tasvirlab ber, qolganini AI qiladi. Qo‘shimcha turlar: Platformer (sakrash, yig‘ish) va Xazina labirinti.\n• 15 tagacha level yoki 30 ta savol\n• Tavsif 1 500 belgigacha\n• Reyting jadvali bor\n• 7 kun ichida 2 marta bepul tuzatish',
    'Опиши игру словами — остальное сделает ИИ. Дополнительные жанры: Платформер (прыжки, сбор) и Лабиринт сокровищ.\n• до 15 уровней или 30 вопросов\n• описание до 1 500 символов\n• есть таблица рекордов\n• 2 бесплатные правки за 7 дней',
  ],
  g_pro: [
    'Hikoyasi bor sarguzasht: qahramonlar gaplashadi, buyum yig‘iladi, topshiriqlar bajariladi, oxirida boss.\n• 40 tagacha level, 3 xil final\n• Hikoya 5 000 so‘zgacha (tavsif 6 000 belgi)\n• Belgisiz, navbatsiz\n• 30 kun ichida 5 marta bepul tuzatish',
    'Приключение с сюжетом: герои разговаривают, собирают предметы, выполняют задания, в конце — босс.\n• до 40 уровней, 3 концовки\n• сюжет до 5 000 слов (описание 6 000 символов)\n• без значка, без очереди\n• 5 бесплатных правок за 30 дней',
  ],
  g_no: [
    '🚫 Hozircha yasab bo‘lmaydi: 3D o‘yinlar, do‘stlar bilan jonli (online) o‘yin, o‘z rasmingni yuklash, o‘z kodingni qo‘shish.',
    '🚫 Пока нельзя: 3D-игры, живая игра с друзьями (онлайн), загрузка своих картинок, свой код.',
  ],
  g_tip_h: ['✍️ Yaxshi tavsif shunday yoziladi', '✍️ Как написать хорошее описание'],
  g_tip: [
    '“Platformer. Qahramon — qizil mushuk. Tog‘da baliq yig‘adi, itlardan qochadi. 10 level, har birida qiyinroq. Fon — qishki tog‘.”\nKod yozish shart emas: oddiy so‘z bilan yoz, AI o‘zi tushunadi.',
    '«Платформер. Герой — рыжий кот. Собирает рыбу в горах, убегает от собак. 10 уровней, каждый сложнее. Фон — зимние горы.»\nКод писать не нужно: пиши простыми словами, ИИ поймёт.',
  ],
  names_rule: [
    'Real futbolchi va jamoalarning nomlarini yozish mumkin (rasmlari va logolari ishlatilmaydi).',
    'Можно писать имена реальных футболистов и команд (без фото и логотипов).',
  ],

  // yaratish oqimi
  choose_type: ['O‘yin turini tanla', 'Выбери тип игры'],
  choose_template: ['Shablonni tanla', 'Выбери шаблон'],
  describe: ['O‘yiningni tasvirla', 'Опиши свою игру'],
  chars: ['belgi', 'символов'],
  preview_btn: ['👀 Bepul preview (1-level)', '👀 Бесплатное превью (1 уровень)'],
  pay_btn: ['Yaratish — {p}⭐', 'Создать — {p}⭐'],
  pay_credit: ['🎁 Kredit bilan yaratish', '🎁 Создать за кредит'],
  parent_ok: ['Menga 18 yosh to‘lgan yoki ota-onam xaridga ruxsat bergan', 'Мне есть 18 или родители разрешили покупку'],
  needs_pro: ['Bu tavsifda Pro imkoniyatlari bor (dialog, boss, hikoya…). O‘rta tarifda ular bo‘lmaydi.', 'В описании есть возможности Pro (диалоги, босс, сюжет…). В тарифе «Средний» их не будет.'],
  switch_pro: ['Pro’ga o‘tish', 'Перейти на Pro'],
  continue_medium: ['Baribir O‘rta', 'Всё равно «Средний»'],
  queued: ['⏳ Navbatda: {n}-o‘rin. Tayyor bo‘lganda bot xabar beradi — ilovani yopsang ham bo‘ladi.', '⏳ В очереди: {n}-й. Бот сообщит, когда будет готово — можно закрыть приложение.'],
  running: ['⚙️ AI o‘yiningni yasayapti… (1–3 daqiqa)', '⚙️ ИИ создаёт игру… (1–3 минуты)'],
  done: ['✅ Tayyor!', '✅ Готово!'],
  failed: ['😕 Yasab bo‘lmadi — Stars/kredit qaytarildi.', '😕 Не получилось — Stars/кредит возвращены.'],
  preview_wait: ['👀 Preview tayyorlanmoqda…', '👀 Готовим превью…'],
  preview_ready: ['Preview tayyor! Yoqsa — to‘liq o‘yinni yarat.', 'Превью готово! Нравится — создай полную игру.'],
  try_preview: ['▶ Preview’ni o‘ynash', '▶ Играть в превью'],
  saved: ['✅ Saqlandi', '✅ Сохранено'],
  publish_free: ['✅ O‘yinni yaratish (bepul)', '✅ Создать игру (бесплатно)'],
  title: ['Nomi', 'Название'],
  theme: ['Fon', 'Фон'],
  hero: ['Qahramon', 'Герой'],
  obstacle: ['To‘siq', 'Препятствие'],
  coin: ['Yig‘iladigan', 'Собирать'],
  ball: ['To‘p', 'Мяч'],
  levels: ['Levellar', 'Уровни'],
  level: ['Level', 'Уровень'],
  questions: ['Savollar', 'Вопросы'],
  question: ['Savol', 'Вопрос'],
  answer: ['Javob', 'Ответ'],
  correct_hint: ['To‘g‘ri javobni ✓ bilan belgila', 'Отметь правильный ответ ✓'],
  add_q: ['+ Savol qo‘shish', '+ Добавить вопрос'],
  add_level: ['+ Level qo‘shish', '+ Добавить уровень'],
  remove: ['O‘chirish', 'Удалить'],
  speed: ['Tezlik', 'Скорость'],
  length: ['Uzunlik (soniya)', 'Длина (сек)'],
  obstacles: ['To‘siqlar', 'Препятствия'],
  coins: ['Tangalar', 'Монеты'],
  rows: ['Qatorlar', 'Ряды'],
  pattern: ['Shakl', 'Форма'],
  bonus: ['Bonuslar', 'Бонусы'],
  target: ['Bloklar soni', 'Кол-во блоков'],
  width: ['Boshlang‘ich eni %', 'Начальная ширина %'],
  time_q: ['Har savolga soniya', 'Секунд на вопрос'],
  intro: ['Kirish matni', 'Вступление'],

  // profil
  my_games: ['Mening o‘yinlarim', 'Мои игры'],
  no_games: ['Hali o‘yining yo‘q. “Yaratish” bo‘limiga o‘t!', 'У тебя пока нет игр. Перейди в «Создать»!'],
  credits: ['Kreditlarim', 'Мои кредиты'],
  no_credits: ['Hozircha kredit yo‘q', 'Кредитов пока нет'],
  cr_edit: ['bepul tahrir', 'бесплатная правка'],
  cr_medium: ['bepul O‘rta o‘yin', 'бесплатная игра «Средний»'],
  cr_pro: ['bepul Pro o‘yin', 'бесплатная игра Pro'],
  cr_addon: ['bepul qo‘shimcha', 'бесплатное дополнение'],
  cr_discount30: ['keyingi o‘yinga −30%', '−30% на следующую игру'],
  cr_until: ['{d} gacha', 'до {d}'],
  streak: ['🔥 Ketma-ket kunlar: {n}', '🔥 Дней подряд: {n}'],
  streak_hint: ['3 kun — bepul tahrir, 7 kun — bepul qo‘shimcha', '3 дня — бесплатная правка, 7 дней — бесплатное дополнение'],
  invite: ['👥 Do‘stni taklif qil', '👥 Пригласи друга'],
  invite_hint: [
    'Do‘sting birinchi o‘yinini yasasa — ikkalangizga bepul tahrir. U birinchi xaridni qilsa — senga bepul O‘rta o‘yin.',
    'Друг создаст первую игру — вам обоим бесплатная правка. Сделает первую покупку — тебе бесплатная игра «Средний».',
  ],
  invite_text: ['O‘z o‘yiningni qur va bonuslarga ega bo‘l! 🎮', 'Создай свою игру и получай бонусы! 🎮'],
  rules: ['📜 Qoidalar', '📜 Правила'],
  privacy: ['🔒 Maxfiylik', '🔒 Конфиденциальность'],
  language: ['🌐 Til: O‘zbekcha', '🌐 Язык: Русский'],
  edits_left: ['Bepul tahrir: {n} ta ({d} gacha)', 'Бесплатных правок: {n} (до {d})'],
  edit: ['✏️ Tahrirlash', '✏️ Изменить'],
  edit_prompt: ['Nimani o‘zgartiraylik? (masalan: “3-levelni osonroq qil”)', 'Что изменить? (например: «сделай 3-й уровень проще»)'],
  addons: ['Qo‘shimchalar', 'Дополнения'],
  a_edit: ['Tahrir', 'Правка'],
  a_big_edit: ['Katta tahrir', 'Большая правка'],
  a_levels: ['+10 level', '+10 уровней'],
  a_watermark: ['Belgini olib tashlash', 'Убрать значок'],
  a_sprites: ['Qahramonlar to‘plami', 'Набор героев'],
  a_leaderboard: ['Reyting jadvali', 'Таблица рекордов'],
  a_top: ['Katalogda TOP 7 kun', 'ТОП в каталоге 7 дней'],
  submit_catalog: ['📚 Katalogga yuborish', '📚 Отправить в каталог'],
  cat_pending: ['🕐 Katalog: tekshirilmoqda', '🕐 Каталог: на проверке'],
  cat_approved: ['📚 Katalogda', '📚 В каталоге'],
  cat_rejected: ['Katalogga qabul qilinmadi', 'Не принята в каталог'],
  cat_review: ['⚠️ Shikoyatlar sabab tekshirilmoqda', '⚠️ Проверяется из-за жалоб'],
  cat_sent: ['✅ Yuborildi. Admin tekshirgach xabar keladi.', '✅ Отправлено. После проверки придёт сообщение.'],
  use_credit: ['🎁 Kredit', '🎁 Кредит'],

  // o'yin ichida
  made_with: ['Gamebozor’da yasalgan', 'Сделано в Gamebozor'],
  win: ['G‘alaba! 🎉', 'Победа! 🎉'],
  lose: ['Yutqazding 😕', 'Проигрыш 😕'],
  score: ['Ball', 'Очки'],
  again: ['↻ Qayta', '↻ Ещё раз'],
  next: ['Keyingi ›', 'Дальше ›'],
  levels_menu: ['Levellar', 'Уровни'],
  board: ['🏆 Reyting', '🏆 Рейтинг'],
  report: ['🚩 Shikoyat', '🚩 Пожаловаться'],
  report_q: ['Bu o‘yinda nima yomon?', 'Что не так с игрой?'],
  report_ok: ['Rahmat, tekshiramiz.', 'Спасибо, проверим.'],
  remix: ['🔁 Remiks qilish', '🔁 Сделать ремикс'],
  remix_ok: ['✅ Nusxa sening o‘yinlaringga qo‘shildi — Profil’da tahrirla.', '✅ Копия добавлена в твои игры — измени её в Профиле.'],
  not_found: ['O‘yin topilmadi yoki o‘chirilgan.', 'Игра не найдена или удалена.'],
  tap_jump: ['Bos — sakra', 'Нажми — прыжок'],
  tap_drop: ['Bos — blokni tashla', 'Нажми — сбросить блок'],
  drag_paddle: ['Barmog‘ing bilan sur', 'Двигай пальцем'],
  swipe_move: ['Surib yur', 'Свайп — движение'],
  lives: ['Jon', 'Жизни'],
  time: ['Vaqt', 'Время'],
  attack: ['⚔️ Hujum', '⚔️ Атака'],
  defend: ['🛡 Himoya', '🛡 Защита'],
  enemy_hp: ['Dushman', 'Враг'],
  you_hp: ['Sen', 'Ты'],
  inventory: ['Sumka', 'Сумка'],
  need_item: ['Kerak: {x}', 'Нужно: {x}'],
  got_item: ['Topding: {x}', 'Найдено: {x}'],
  ending_win: ['🏆 Baxtli final', '🏆 Счастливый финал'],
  ending_lose: ['💀 Yomon final', '💀 Плохой финал'],
  ending_neutral: ['🌙 Final', '🌙 Финал'],
  correct: ['To‘g‘ri! ✅', 'Верно! ✅'],
  wrong: ['Noto‘g‘ri ❌', 'Неверно ❌'],
  result_q: ['{c} / {n} to‘g‘ri', '{c} из {n} верно'],

  // xatolar
  e_free_limit: ['Bepul tarifda 3 ta faol o‘yin. Eskisini o‘chir yoki O‘rta tarifni tanla.', 'В бесплатном тарифе до 3 активных игр. Удали старую или выбери «Средний».'],
  e_banned_word: ['Taqiqlangan so‘z topildi: “{w}”. Boshqacha yoz.', 'Найдено запрещённое слово: «{w}». Перепиши.'],
  e_prompt_short: ['Tavsif juda qisqa — kamida 10 belgi.', 'Описание слишком короткое — минимум 10 символов.'],
  e_prompt_long: ['Tavsif juda uzun — ko‘pi bilan {max} belgi.', 'Описание слишком длинное — максимум {max} символов.'],
  e_preview_new_account: ['Preview akkaunti 3 kundan eski foydalanuvchilar uchun.', 'Превью доступно аккаунтам старше 3 дней.'],
  e_preview_daily: ['Bugungi preview ishlatilgan — ertaga yana.', 'Превью на сегодня использовано — завтра снова.'],
  e_rate_limit: ['Soatiga 3 tadan ko‘p o‘yin yaratib bo‘lmaydi. Birozdan keyin.', 'Не больше 3 игр в час. Попробуй чуть позже.'],
  e_no_credit: ['Kredit yo‘q.', 'Нет кредитов.'],
  e_parent_ok_required: ['Pro uchun “ota-onam ruxsat bergan” belgisini qo‘y.', 'Для Pro поставь отметку «родители разрешили».'],
  e_preview_required: ['Avval bepul preview’ni ko‘rib chiq.', 'Сначала посмотри бесплатное превью.'],
  e_invalid: ['Sozlamada xato: {detail}', 'Ошибка в настройках: {detail}'],
  e_generation_off: ['O‘yin yaratish vaqtincha to‘xtatilgan.', 'Создание игр временно приостановлено.'],
  e_preview_off: ['Preview vaqtincha o‘chirilgan.', 'Превью временно отключено.'],
  e_too_fast: ['Juda tez — bir soniya kut.', 'Слишком быстро — подожди секунду.'],
  e_already: ['Bu allaqachon yoqilgan.', 'Уже включено.'],
  e_top_needs_catalog: ['TOP faqat katalogdagi o‘yinlar uchun.', 'ТОП только для игр из каталога.'],
  e_unknown: ['Xatolik: {code}', 'Ошибка: {code}'],
};

export function t(key: string, vars?: Record<string, string | number>): string {
  const pair = D[key];
  let s = pair ? pair[lang === 'ru' ? 1 : 0] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function errText(e: { error?: string; [k: string]: unknown } | null): string {
  if (!e) return t('net_error');
  const code = e.error ?? 'unknown';
  const k = `e_${code}`;
  if (D[k]) return t(k, { w: String(e.word ?? ''), max: String(e.max ?? ''), detail: String(e.detail ?? '') });
  return t('e_unknown', { code });
}

export const ENGINE_NAMES: Record<string, [string, string]> = {
  quiz: ['Viktorina', 'Викторина'],
  runner: ['Yuguruvchi', 'Раннер'],
  breakout: ['To‘p-g‘isht', 'Арканоид'],
  tower: ['Minora', 'Башня'],
  platformer: ['Platformer', 'Платформер'],
  maze: ['Xazina labirinti', 'Лабиринт сокровищ'],
  adventure: ['Sarguzasht', 'Приключение'],
};
export const engineName = (e: string): string => (ENGINE_NAMES[e] ?? [e, e])[lang === 'ru' ? 1 : 0];

export const THEME_NAMES: Record<string, [string, string]> = {
  kun: ['Kunduz', 'День'],
  tun: ['Tun', 'Ночь'],
  qish: ['Qish', 'Зима'],
  chol: ['Cho‘l', 'Пустыня'],
  orman: ['O‘rmon', 'Лес'],
  dengiz: ['Dengiz', 'Море'],
  koinot: ['Koinot', 'Космос'],
  shahar: ['Shahar', 'Город'],
  vulqon: ['Vulqon', 'Вулкан'],
  konfet: ['Konfet', 'Сладости'],
};

/** Katalogdagi tayyor o'yinlar uchun ruscha nom/tavsif (o'zbekchasi registry.ts da). */
export const GAME_RU: Record<string, [string, string]> = {
  davlat: ['Что за страна?', 'Флаг, карта, столица — 102 страны'],
  shaxmat: ['Шахматы', 'Бот (5 уровней) или онлайн с другом'],
  bilyard: ['Бильярд 3D', 'Свободная пирамида — бот или онлайн'],
  nard: ['Нарды 3D', 'Длинные нарды — бот или онлайн'],
  kamonchi: ['Лучник 3D', 'Учти ветер — попади в центр с 90 метров'],
  ball: ['Ball ×3 Breakout', 'Сотни мячей, стены и 8 бонусов'],
  qizil: ['Красный мяч', '24 уровня: пещера, под водой, лёд, вулкан'],
  xazina: ['Сокровища Самарканда', 'Регистан и Бухара — собери камни'],
  minora: ['Башня', 'От города до космоса — блок за блоком'],
  penalty: ['Пенальти', 'Удар и сейв — до чемпионата мира'],
};
