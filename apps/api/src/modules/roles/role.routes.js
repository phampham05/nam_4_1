import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import { permissionSchema, roleSchema } from './role.schemas.js';
import * as roleService from './role.service.js';

// ----- /roles -----
export const roleRouter = Router();
roleRouter.use(authenticate);

// Trang quản lý người dùng cũng cần danh sách role để gán cho user
roleRouter.get('/', authorize(Permission.ROLE_MANAGE, Permission.USER_MANAGE), async (req, res) => {
  res.json(ok(await roleService.getRoles()));
});

roleRouter.post('/', authorize(Permission.ROLE_MANAGE), validateBody(roleSchema), async (req, res) => {
  res.json(ok(await roleService.saveRole(req.body)));
});

roleRouter.delete('/:role', authorize(Permission.ROLE_MANAGE), async (req, res) => {
  await roleService.removeRole(req.params.role);
  res.json(ok());
});

// ----- /permissions -----
// Bản Java quên kiểm tra quyền ở đây (user thường cũng tạo/xóa được permission) -> đã sửa.
export const permissionRouter = Router();
permissionRouter.use(authenticate, authorize(Permission.ROLE_MANAGE));

permissionRouter.get('/', async (req, res) => {
  res.json(ok(await roleService.getPermissions()));
});

permissionRouter.post('/', validateBody(permissionSchema), async (req, res) => {
  res.json(ok(await roleService.savePermission(req.body)));
});

permissionRouter.delete('/:permission', async (req, res) => {
  await roleService.removePermission(req.params.permission);
  res.json(ok());
});
