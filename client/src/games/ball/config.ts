// O'yin dunyosining mantiqiy o'lchamlari (ekranga mos ravishda masshtablanadi)
export const WORLD_W = 360;
// 720: taxta (PADDLE_Y=590) ostida ~120 birlik bo'sh "barmoq zonasi" — barmoq taxtani yopmasin.
// Avval 640 edi va taxta ekranning eng pastida, barmoqlar orasida ko'rinmay qolardi.
export const WORLD_H = 720;

// G'ishtlar to'ri
// 25x26 = 650 katak. Tarix: 87x90 (7830) -> 61x64 (3904) -> 43x45 (1935) -> 25x26 (650).
// Maydon o'lchami o'zgarmagan, faqat g'isht yiriklashgan (oxirgi qadamda maydoni ~3 barobar).
export const CELL = 13.76; // bitta g'isht = 13.76x13.76 birlik
export const GRID_COLS = 25;
export const GRID_ROWS = 26;
export const GRID_X = (WORLD_W - GRID_COLS * CELL) / 2; // 8
export const GRID_Y = 44;
export const GRID_BOTTOM = GRID_Y + GRID_ROWS * CELL; // ~401.8

// Maydon devorlari (to'p shu chegaralardan qaytadi)
export const WALL_L = GRID_X;
export const WALL_R = GRID_X + GRID_COLS * CELL;
export const WALL_T = GRID_Y;

// Platforma
export const PADDLE_Y = 590;
// To'p taxtadan shuncha pastga tushsa — yo'qoldi (barmoq zonasiga kirib ketmasin)
export const BALL_LOST_Y = PADDLE_Y + 34;
// Barmoq zonasi (faqat ko'rinish uchun: boshqaruv baribir butun ekranda ishlaydi)
export const FINGER_ZONE_TOP = PADDLE_Y + 40;
export const PADDLE_H = 6;
export const PADDLE_WIDE_MULT = 1.6;
export const PADDLE_SHRINK_MULT = 0.6;
export const PADDLE_MIN_W = 34;

// To'p
export const BALL_R = 1.6;
export const BALL_CAPACITY = 4000; // massivlar sig'imi (qattiq chegara)

// Fizika: o'zgarmas qadam. 120 Hz da max tezlik 380 => qadam 3.2 < CELL (13.76), to'p g'ishtdan "o'tib ketmaydi"
export const PHYSICS_HZ = 120;
export const MAX_STEPS_PER_FRAME = 5;

// Sifat darajalari: bir vaqtda maksimal to'plar soni
export const QUALITY_CAPS = [3000, 1600, 800, 400] as const;

// G'alaba: buzsa bo'ladigan g'ishtlarning shu ulushi buzilganda qolganlari "portlab" tozalanadi.
// 0.96 — oxirgi tarqoq g'ishtlarni izlab vaqt ketmasin. Server 0.95 dan kam qabul qilmaydi (games.py).
export const WIN_THRESHOLD = 0.96;

// Bonuslar: har DROP_EVERY-g'isht buzilganda bittasi tushadi — jami g'ishtlarning o'ndan biri.
// Qaysi bonus — to'plar soniga bog'liq (PowerUps.ts -> randomPowerUp).
export const DROP_EVERY = 10;
// ×3 bonusi bir martada ko'pi bilan shuncha to'pni bo'ladi (+2x shu son) — o'sish juda portlovchi bo'lmasin
export const X3_MAX_SPLIT = 60;
// Avtomatik yordam: shuncha soniya davomida to'plar HELP_MAX_BALLS dan oshmasa, platformadan o'zi +3 uchadi.
// Bitta to'p bilan daqiqalab "sudralib" o'ynash bo'lmasin.
export const HELP_AFTER = 8;
export const HELP_MAX_BALLS = 3;
export const POWERUP_FALL_SPEED = 95;
export const POWERUP_R = 9;
export const FIRE_DURATION = 6; // soniya
export const WIDE_DURATION = 12; // soniya
export const SHRINK_DURATION = 10; // soniya (salbiy)
export const MAGNET_DURATION = 8; // soniya; tugaganda yopishgan to'plar o'zi uchadi
export const MAX_LIVES = 5;
export const START_LIVES = 3;

export const SCORE_BRICK = 10;
export const SCORE_LIFE_BONUS = 500;
export const SCORE_TIME_BONUS = 20; // par vaqtdan tejalgan har soniya uchun
