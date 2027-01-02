import { pool } from '../../config/database.js';
import * as settingsRepo from './settings.repository.js';

/** Tỉ giá demo mặc định: 1 ETH = 1.000.000.000 VND -> 1 VND = 1e9 wei */
export const DEFAULT_ETH_VND_RATE = 1_000_000_000;

const DEFAULTS = Object.freeze({
  storeName: 'PP Bookstore',
  officeAddress: null,
  supportPhone: null,
  newReview: true,
  periodicEmail: false,
  stockAlert: true,
  ethVndRate: DEFAULT_ETH_VND_RATE,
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
  // Client cũ không gửi tỉ giá -> giữ nguyên tỉ giá đang dùng
  const ethVndRate = input.ethVndRate ?? (await getSettings()).ethVndRate;
  await settingsRepo.saveSettings(pool, { ...input, ethVndRate });
  return getSettings();
}
