import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { authenticate, currentAuth, customerOnly } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import { addToCartSchema, cartItemIdSchema, updateCartSchema } from './cart.schemas.js';
import * as cartService from './cart.service.js';

/**
 * Giỏ hàng của người đang đăng nhập (giống CartController.java).
 * userId luôn lấy từ token -> không thể xem / sửa giỏ hàng của người khác.
 */
export const cartRouter = Router();
cartRouter.use(authenticate);

cartRouter.get('/', async (req, res) => {
  res.json(ok(await cartService.getCart(currentAuth(req).userId)));
});

cartRouter.post('/', customerOnly, validateBody(addToCartSchema), async (req, res) => {
  res.json(ok(await cartService.addToCart(currentAuth(req).userId, req.body)));
});

// Đặt TRƯỚC "/:id" để "clear" không bị hiểu là id
cartRouter.delete('/clear', async (req, res) => {
  res.json(ok(await cartService.clear(currentAuth(req).userId)));
});

cartRouter.put('/:id', customerOnly, validateBody(updateCartSchema), async (req, res) => {
  const itemId = cartItemIdSchema.parse(req.params.id);
  res.json(ok(await cartService.updateQuantity(currentAuth(req).userId, itemId, req.body.quantity)));
});

cartRouter.delete('/:id', async (req, res) => {
  const itemId = cartItemIdSchema.parse(req.params.id);
  res.json(ok(await cartService.removeItem(currentAuth(req).userId, itemId)));
});
