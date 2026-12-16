import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import { settingsSchema } from './settings.schemas.js';
import * as settingsService from './settings.service.js';

/** Cài đặt cửa hàng (giống SystemSettingsController.java, đổi /admin/settings -> /settings) */
export const settingsRouter = Router();

// Công khai: tên cửa hàng, địa chỉ, hotline (dùng cho giao diện khách)
settingsRouter.get('/public', async (req, res) => {
  res.json(ok(await settingsService.getPublicSettings()));
});

// Chỉ ADMIN (quyền SETTINGS_MANAGE). STAFF không có quyền này.
settingsRouter.get('/', authenticate, authorize(Permission.SETTINGS_MANAGE), async (req, res) => {
  res.json(ok(await settingsService.getSettings()));
});

settingsRouter.put('/', authenticate, authorize(Permission.SETTINGS_MANAGE), validateBody(settingsSchema), async (req, res) => {
  res.json(ok(await settingsService.updateSettings(req.body)));
});
