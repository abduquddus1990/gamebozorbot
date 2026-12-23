"""Bot va server xabarlari: o'zbek (lotin) va rus."""

T: dict[str, dict[str, str]] = {
    "start": {
        "uz": "👋 Salom, {name}!\n\n<b>Gamebozor</b> — Telegram ichidagi o'yinlar markazi.\n🎮 Tayyor o'yinlarni o'yna\n🛠 O'z o'yiningni qur va bonuslarga ega bo'l\n\n💬 Savol va takliflar bo'yicha @{support} ga murojaat qiling.",
        "ru": "👋 Привет, {name}!\n\n<b>Gamebozor</b> — центр игр прямо в Telegram.\n🎮 Играй в готовые игры\n🛠 Создай свою игру и получай бонусы\n\n💬 По вопросам и предложениям пишите @{support}.",
    },
    "open": {"uz": "🎮 Ochish", "ru": "🎮 Открыть"},
    "lang_btn": {"uz": "🇷🇺 Русский", "ru": "🇺🇿 O'zbekcha"},
    "lang_set": {"uz": "✅ Til: o'zbekcha", "ru": "✅ Язык: русский"},
    "menu": {"uz": "🎮 O'yinlar", "ru": "🎮 Игры"},
    "game_ready": {
        "uz": "✅ O'yining tayyor: <b>{title}</b>\n\nDo'stlaringga ulash — kim ko'proq ball to'plarkin? 😉",
        "ru": "✅ Твоя игра готова: <b>{title}</b>\n\nПоделись с друзьями — кто наберёт больше очков? 😉",
    },
    "edit_ready": {"uz": "✅ O'yin yangilandi: <b>{title}</b>", "ru": "✅ Игра обновлена: <b>{title}</b>"},
    "addon_ready": {"uz": "✅ Qo'shimcha yoqildi: <b>{title}</b>", "ru": "✅ Дополнение включено: <b>{title}</b>"},
    "play_btn": {"uz": "▶ O'ynash", "ru": "▶ Играть"},
    "failed_refund": {
        "uz": "😕 O'yinni yasab bo'lmadi ({why}). {stars}⭐ hisobingga qaytarildi.",
        "ru": "😕 Не удалось создать игру ({why}). {stars}⭐ возвращены на твой счёт.",
    },
    "failed_credit": {
        "uz": "😕 O'yinni yasab bo'lmadi ({why}). Kredit qaytarildi — qayta urinib ko'r.",
        "ru": "😕 Не удалось создать игру ({why}). Кредит возвращён — попробуй ещё раз.",
    },
    "why_busy": {"uz": "AI hozir band, keyinroq urinib ko'r", "ru": "ИИ сейчас занят, попробуй позже"},
    "why_invalid": {"uz": "tavsif tushunarsiz bo'ldi", "ru": "описание оказалось непонятным"},
    "why_banned": {"uz": "taqiqlangan so'z topildi", "ru": "найдено запрещённое слово"},
    "why_error": {"uz": "texnik xato", "ru": "техническая ошибка"},
    "refund_admin": {"uz": "↩️ {stars}⭐ qaytarildi (buyurtma #{oid}).", "ru": "↩️ {stars}⭐ возвращены (заказ #{oid})."},
    "credit_got": {
        "uz": "🎁 Senga bonus: <b>{what}</b> (60 kun amal qiladi). Mini App → Profil.",
        "ru": "🎁 Тебе бонус: <b>{what}</b> (действует 60 дней). Mini App → Профиль.",
    },
    "credit_edit": {"uz": "1 ta bepul tahrir", "ru": "1 бесплатная правка"},
    "credit_medium": {"uz": "1 ta bepul O'rta o'yin", "ru": "1 бесплатная игра «Средний»"},
    "credit_pro": {"uz": "1 ta bepul Pro o'yin", "ru": "1 бесплатная игра «Pro»"},
    "credit_addon": {"uz": "1 ta bepul qo'shimcha", "ru": "1 бесплатное дополнение"},
    "credit_discount30": {"uz": "keyingi o'yinga −30%", "ru": "−30% на следующую игру"},
    "winner": {
        "uz": "🏆 Tabriklaymiz! <b>{title}</b> — «Hafta o'yini»! Senga bonus berildi, o'yining Instagram sahifamizda ko'rsatiladi.",
        "ru": "🏆 Поздравляем! <b>{title}</b> — «Игра недели»! Тебе начислен бонус, игру покажем в нашем Instagram.",
    },
    "inv_gen": {"uz": "{tier} o'yin: {engine}", "ru": "Игра «{tier}»: {engine}"},
    "inv_gen_d": {"uz": "AI sizning tavsifingiz bo'yicha o'yin yasaydi. Yasab bo'lmasa — Stars avtomatik qaytadi.",
                  "ru": "ИИ создаст игру по вашему описанию. Если не получится — Stars вернутся автоматически."},
    "inv_addon": {"uz": "Qo'shimcha: {name}", "ru": "Дополнение: {name}"},
    "inv_addon_d": {"uz": "O'yin: {title}", "ru": "Игра: {title}"},
    "paysupport": {
        "uz": "💳 To'lovlar bo'yicha: @{support}\n\nO'yin yasalmasa — Stars avtomatik qaytadi. O'yin o'ynalgan bo'lsa, qaytarish admin qarori bilan. Qoidalar: /terms",
        "ru": "💳 По оплате: @{support}\n\nЕсли игра не создана — Stars вернутся автоматически. Если в игру уже играли — возврат по решению админа. Правила: /terms",
    },
    "review_hidden": {"uz": "⚠️ O'yin shikoyatlar sabab katalogdan vaqtincha olindi: {gid}", "ru": "⚠️ Игра временно скрыта из каталога из-за жалоб: {gid}"},
    "catalog_ok": {"uz": "✅ «{title}» katalogga qo'shildi!", "ru": "✅ «{title}» добавлена в каталог!"},
    "catalog_no": {"uz": "❌ «{title}» katalogga qabul qilinmadi. Havola orqali o'ynash mumkin.",
                   "ru": "❌ «{title}» не принята в каталог. По ссылке играть можно."},
}

ENGINE_NAMES = {
    "quiz": {"uz": "Viktorina", "ru": "Викторина"},
    "runner": {"uz": "Yuguruvchi", "ru": "Раннер"},
    "breakout": {"uz": "To'p-g'isht", "ru": "Арканоид"},
    "tower": {"uz": "Minora", "ru": "Башня"},
    "platformer": {"uz": "Platformer", "ru": "Платформер"},
    "maze": {"uz": "Xazina labirinti", "ru": "Лабиринт сокровищ"},
    "adventure": {"uz": "Sarguzasht", "ru": "Приключение"},
}
TIER_NAMES = {"free": {"uz": "Bepul", "ru": "Бесплатно"}, "medium": {"uz": "O'rta", "ru": "Средний"}, "pro": {"uz": "Pro", "ru": "Pro"}}
ADDON_NAMES = {
    "edit": {"uz": "Tahrir", "ru": "Правка"},
    "big_edit": {"uz": "Katta tahrir", "ru": "Большая правка"},
    "levels": {"uz": "+10 level", "ru": "+10 уровней"},
    "watermark": {"uz": "Belgini olib tashlash", "ru": "Убрать значок"},
    "sprites": {"uz": "Qahramonlar to'plami", "ru": "Набор героев"},
    "leaderboard": {"uz": "Reyting jadvali", "ru": "Таблица рекордов"},
    "top": {"uz": "Katalogda TOP (7 kun)", "ru": "ТОП в каталоге (7 дней)"},
}


def t(key: str, lang: str, **kw) -> str:
    d = T.get(key, {})
    s = d.get(lang) or d.get("uz") or key
    return s.format(**kw) if kw else s


def name(table: dict, key: str, lang: str) -> str:
    return table.get(key, {}).get(lang) or table.get(key, {}).get("uz") or key
