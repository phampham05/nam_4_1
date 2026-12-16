import { pool } from '../../config/database.js';
import * as settingsRepo from './settings.repository.js';

const DEFAULTS = Object.freeze({
  storeName: 'N&P Bookstore',
  officeAddress: null,
  supportPhone: null,
  newReview: true,
  periodicEmail: false,
  stockAlert: true,
});

export async function getSettings(db = pool) {
  return (await settingsRepo.getSettings(db)) ?? { ...DEFAULTS };
}

/** Thông tin công khai cho trang khách (chân trang, trang Liên hệ) - không lộ các cờ nội bộ */
export async function getPublicSettings() {
  const { storeName, officeAddress, supportPhone } = await getSettings();
  return { storeName, officeAddress, supportPhone };
}

export async function updateSettings(input) {
  await settingsRepo.saveSettings(pool, input);
  return getSettings();
}
