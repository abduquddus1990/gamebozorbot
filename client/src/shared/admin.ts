/*
 * Admin rejimi: server ADMIN_IDS dagi foydalanuvchini taniydi (/api/me -> admin: true).
 * Admin uchun barcha darajalar ochiq — o'yinni to'liq ko'rib chiqish uchun. Boshqalarda hech narsa o'zgarmaydi.
 * Natija keshlanadi: keyingi ochilishda darhol ishlaydi, server javobi bilan yangilanadi.
 */
import { api } from './api';
import { inTelegram } from './telegram';

const KEY = 'gh_admin_v1';
let admin = inTelegram && localStorage.getItem(KEY) === '1';

export const isAdmin = (): boolean => admin;

/** Ilova ochilganda bir marta. */
export async function refreshAdmin(): Promise<void> {
  if (!inTelegram) return;
  const me = await api.profile();
  if (!me) return; // tarmoq yo'q — eski qiymat qoladi
  admin = !!me.admin;
  try {
    if (admin) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* e'tiborsiz */
  }
}
