/*
 * Klient sozlamalari `client/.env` faylidan olinadi (namuna: client/.env.example).
 * Bu yerda MAXFIY ma'lumot YO'Q — bular brauzerga ochiq ketadi. Token faqat server/.env da!
 */
const env = import.meta.env;

/** Ilova nomi (katalog sarlavhasi). */
export const APP_NAME: string = (env.VITE_APP_NAME as string | undefined) || "O'yin Markaz";

/** API manzili. Bo'sh — o'yin bilan bir domendagi /api (nginx). */
export const API_URL: string = (env.VITE_API_URL as string | undefined) ?? '';

/** Botning Mini App havolasi, masalan https://t.me/SeningBot/app — ulashish uchun. */
export const BOT_APP_URL: string = (env.VITE_BOT_APP_URL as string | undefined) ?? '';

/** Choyxona (Bura) botiga havola — katalogda kartochka sifatida. Bo'sh bo'lsa ko'rinmaydi. */
export const CHOYXONA_URL: string = (env.VITE_CHOYXONA_URL as string | undefined) ?? '';

/** O'yinga to'g'ridan-to'g'ri havola: https://t.me/<bot>/app?startapp=ball */
export function deepLink(param: string): string {
  if (!BOT_APP_URL) return location.origin + location.pathname + `?game=${encodeURIComponent(param)}`;
  return `${BOT_APP_URL}?startapp=${encodeURIComponent(param)}`;
}
