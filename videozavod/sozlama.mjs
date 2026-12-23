/* VIDEO ZAVOD SOZLAMASI — matn, navbat va vaqtni faqat shu faylda o'zgartirasan. */

export const KANAL = '@gameyasa'; // videolar shu yerga keladi, Instagram'ga o'zing yuklaysan
export const BOT = '@GamebozorBot';

// Toshkent vaqti. Bu yerni o'zgartirsang, .github/workflows/video.yml dagi cron'ni ham o'zgartir.
export const VAQTLAR = { ertalab: '05:30', kech: '19:30' };

/* 15-soniyadagi chaqiriq */
export const CHAQIRIQ = {
  boshlanish: 15, // soniya
  savol_davomi: 2.4,
  javob_davomi: 4.8,
  savol: ['O‘zing shunday', 'o‘yinlar', 'qurmoqchimisan?'], // qatorlar
  yol1: 'Telegram botga o‘t',
  yol2: 'yoki izohda yoz:',
  kalit: 'GAMEBOZOR',
  vada: 'Qo‘llanmani yuboraman',
};

// Uch uslub navbat bilan chiqadi. Bittasi yoqsa, faqat o'shani qoldir: ['gisht']
export const USLUBLAR = ['gisht', 'izoh', 'naqsh'];

/* Navbat 9 ta: toq son bo'lgani uchun har o'yin goh ertalab, goh kechqurun chiqadi.
   Har aylanishda keyingi daraja olinadi, video takrorlanmaydi. */
export const NAVBAT = ['ball', 'minora', 'qizil', 'ball', 'davlat', 'xazina', 'ball', 'qizil', 'minora'];

/* Birinchi 2.5 soniyadagi ilgak + tavsif */
export const OYINLAR = {
  ball: {
    nom: 'Ball ×3',
    ilgak: ['1 ta to‘p hammasini buza oladimi?', 'Oxirgi g‘ishtgacha qara', 'Nechta to‘p bo‘lib ketadi?'],
    tavsif: '1 ta to‘pdan boshlandi… oxirida nechta bo‘ldi? 👀',
    teg: '#satisfying #breakout #oyin',
  },
  minora: {
    nom: 'Minora',
    ilgak: ['Nechanchi qavatda qulaydi?', 'Sen nechta qavat qurarding?'],
    tavsif: 'Sen bundan baland qura olasanmi? Qavatingni izohda yoz 🏗',
    teg: '#stack #minora #satisfying',
  },
  qizil: {
    nom: 'Qizil To‘p',
    ilgak: ['Tugmali telefondagi to‘p esingdami?', 'Shu darajadan o‘ta olasanmi?'],
    tavsif: 'Bu o‘yinni eslaganlar izohda “+” qo‘ysin 🔴',
    teg: '#nostalgiya #retro #qiziltop',
  },
  davlat: {
    nom: 'Bu qaysi davlat?',
    ilgak: ['Nechtasini topasan?', 'Hammasini topgan bormi?'],
    tavsif: 'Nechtasini topding? Rostini yoz 😄',
    teg: '#geografiya #viktorina #bayroqlar',
  },
  xazina: {
    nom: 'Samarqand Xazinasi',
    ilgak: ['Keyingi yurishni topa olasanmi?', 'Bitta yurish — nechta portlash?'],
    tavsif: 'Registon fonida xazina yig‘amiz 💎',
    teg: '#samarqand #match3 #satisfying',
  },
};
export const UMUMIY_TEG = '#gamebozor #uzbekistan #telegramoyin';
