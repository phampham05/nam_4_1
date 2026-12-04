import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize, currentAuth } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import {
  createUserSchema,
  updateMyInfoSchema,
  updateStatusSchema,
  updateUserSchema,
} from './user.schemas.js';
import * as userService from './user.service.js';

export const userRouter = Router();

// Mọi API /users đều cần đăng nhập
userRouter.use(authenticate);

// ----- Người dùng tự quản lý hồ sơ của mình (đặt TRƯỚC /:userId) -----
userRouter.get('/my-info', async (req, res) => {
  res.json(ok(await userService.getMyInfo(currentAuth(req).userId)));
});

userRouter.put('/me', validateBody(updateMyInfoSchema), async (req, res) => {
  res.json(ok(await userService.updateMyInfo(currentAuth(req).userId, req.body)));
});

// ----- Quản trị người dùng: cần quyền USER_MANAGE -----
const canManageUsers = authorize(Permission.USER_MANAGE);

userRouter.post('/', canManageUsers, validateBody(createUserSchema), async (req, res) => {
  res.json(ok(await userService.createUser(req.body)));
});

userRouter.get('/', canManageUsers, async (req, res) => {
  res.json(ok(await userService.getUsers()));
});

userRouter.get('/:userId', canManageUsers, async (req, res) => {
  res.json(ok(await userService.getUser(req.params.userId)));
});

userRouter.put('/:userId', canManageUsers, validateBody(updateUserSchema), async (req, res) => {
  const actorId = currentAuth(req).userId;
  res.json(ok(await userService.updateUser(actorId, req.params.userId, req.body)));
});

userRouter.patch('/:userId/status', canManageUsers, validateBody(updateStatusSchema), async (req, res) => {
  const actorId = currentAuth(req).userId;
  res.json(ok(await userService.updateUserStatus(actorId, req.params.userId, req.body)));
});

userRouter.delete('/:userId', canManageUsers, async (req, res) => {
  await userService.deleteUser(currentAuth(req).userId, req.params.userId);
  res.json(ok('User has been deleted'));
});
