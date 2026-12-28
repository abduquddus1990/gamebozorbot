/* VIDEO ZAVOD SOZLAMASI — matn, navbat va vaqtni faqat shu faylda o'zgartirasan.
   Har til — alohida video: o'z vaqti, o'z ovozi, o'z matnlari. Ingliz tili kerak bo'lsa,
   TILLAR ichiga `en: { ... }` qo'sh (ru/uz dan nusxa olib), ovoz faylini ovoz/en.mp3 qilib qo'y
   va .github/workflows/video.yml dagi cron + til ro'yxatiga qo'sh. */

export const KANAL = '@gameyasa'; // videolar shu yerga keladi, Instagram'ga shu yerdan olinadi
export const BOT = '@GamebozorBot';

// Uch uslub navbat bilan chiqadi. Bittasi yoqsa, faqat o'shani qoldir: ['gisht']
export const USLUBLAR = ['gisht', 'izoh', 'naqsh'];

/* Ovozli chaqiriq shu soniyada boshlanadi; ekrandagi chaqiriq ham shu payt chiqadi. */
export const CHAQIRIQ_BOSHLANISHI = 10;

/* Kamida shuncha soniyalik video (qolganlari o'yin tugashi bilan tugaydi). */
export const ENG_KAMI = { ball: 60, qizil: 60 };

export const TILLAR = {
  /* ---------------------------------------------------------------- RUS — ertalab */
  ru: {
    vaqt: '06:00', // Toshkent
    ovoz: 'ovoz/ru.mp3', // Klara, 10.5 s
    // Navbat: har kuni keyingisi. "Bu qaysi davlat?" yo'q — o'yin ichidagi savollar o'zbekcha.
    navbat: ['ball', 'minora', 'qizil', 'ball', 'xazina', 'qizil', 'ball', 'minora'],
    chaqiriq: {
      savol_davomi: 4.0, // «Ты тоже можешь сделать такую игру…» shu payt davom etadi
      javob_davomi: 6.9, // «Заходи в телеграм-бот…» + «Создавай игры…»
      savol: ['Ты тоже можешь', 'сделать', 'такую игру'],
      yol1: 'Заходи в Telegram-бот',
      yol2: 'или напиши в комментариях:',
      kalit: 'GAMEBOZOR', // piksel harflar: faqat G A M E B O Z R
      vada: 'Пришлю инструкцию',
    },
    matn: (O) =>
      `${O.tavsif}\n\nХочешь сделать такую же игру без программирования?\n👉 Telegram: ${BOT}\n💬 Или напиши в комментариях «GAMEBOZOR» — пришлю инструкцию.\n\n#gamebozor #игры #telegramигры ${O.teg}`,
    oyinlar: {
      ball: {
        nom: 'Ball ×3',
        ilgak: ['Сможет ли 1 мяч разбить всё?', 'Досмотри до последнего кирпича', 'Сколько мячей получится?'],
        tavsif: 'Начали с одного мяча… а сколько стало в конце? 👀',
        teg: '#satisfying #breakout #игра',
      },
      minora: {
        nom: 'Минора',
        ilgak: ['На каком этаже рухнет?', 'А сколько этажей построишь ты?'],
        tavsif: 'Сможешь построить выше? Пиши свой рекорд в комментариях 🏗',
        teg: '#stack #башня #satisfying',
      },
      qizil: {
        nom: 'Красный мяч',
        ilgak: ['Помнишь мяч на кнопочном телефоне?', 'Пройдёшь этот уровень?'],
        tavsif: 'Кто помнит эту игру — ставь «+» в комментариях 🔴',
        teg: '#ностальгия #ретро #bounce',
      },
      davlat: {
        nom: 'Угадай страну',
        ilgak: ['Сколько угадаешь?', 'Кто угадал все?'],
        tavsif: 'Сколько угадал? Только честно 😄',
        teg: '#география #викторина #флаги',
      },
      xazina: {
        nom: 'Сокровища Самарканда',
        ilgak: ['Найдёшь следующий ход?', 'Один ход — сколько взрывов?'],
        tavsif: 'Собираем сокровища на фоне Регистана 💎',
        teg: '#самарканд #match3 #satisfying',
      },
    },
  },

  /* ---------------------------------------------------------------- O'ZBEK — kechqurun */
  uz: {
    vaqt: '19:00',
    ovoz: 'ovoz/uz.mp3', // Ahmad, 8 s
    // 9 ta: har aylanishda keyingi daraja olinadi, video takrorlanmaydi
    navbat: ['ball', 'minora', 'qizil', 'ball', 'davlat', 'xazina', 'ball', 'qizil', 'minora'],
    chaqiriq: {
      savol_davomi: 5.4, // «Siz ham shunday o'yin qura olasiz…»
      javob_davomi: 3.8, // «Telegramda Gamebozor botiga o'ting»
      savol: ['O‘zing shunday', 'o‘yinlar', 'qurmoqchimisan?'],
      yol1: 'Telegram botga o‘t',
      yol2: 'yoki izohda yoz:',
      kalit: 'GAMEBOZOR',
      vada: 'Qo‘llanmani yuboraman',
    },
    matn: (O) =>
      `${O.tavsif}\n\nO‘zing shunday o‘yin qurmoqchimisan?\n👉 Telegram: ${BOT}\n💬 Yoki izohda “GAMEBOZOR” deb yoz, qo‘llanmani yuboraman.\n\n#gamebozor #uzbekistan #telegramoyin ${O.teg}`,
    oyinlar: {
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
    },
  },
};
