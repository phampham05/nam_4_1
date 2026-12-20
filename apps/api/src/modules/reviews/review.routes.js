import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize, currentAuth } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import {
  adminReplySchema,
  adminReviewQuerySchema,
  bookIdParamSchema,
  reviewBodySchema,
  reviewIdSchema,
  reviewStatusSchema,
} from './review.schemas.js';
import * as reviewService from './review.service.js';

const bookIdOf = (req) => bookIdParamSchema.parse(req.params.bookId);
const reviewIdOf = (req) => reviewIdSchema.parse(req.params.reviewId);

/**
 * Đánh giá của 1 cuốn sách: /books/:bookId/reviews (giống ReviewController.java).
 * Xem: ai cũng xem được. Viết: phải đăng nhập + đã mua, 1 lần / sách, không sửa / xóa.
 */
export const bookReviewRouter = Router({ mergeParams: true });

bookReviewRouter.get('/', async (req, res) => {
  res.json(ok(await reviewService.getBookReviews(bookIdOf(req))));
});

bookReviewRouter.get('/me', authenticate, async (req, res) => {
  res.json(ok(await reviewService.getMyReviewStatus(currentAuth(req).userId, bookIdOf(req))));
});

bookReviewRouter.post('/', authenticate, validateBody(reviewBodySchema), async (req, res) => {
  res.json(ok(await reviewService.createReview(currentAuth(req).userId, bookIdOf(req), req.body)));
});

/** Quản trị đánh giá: /reviews/admin (ADMIN, STAFF có quyền REVIEW_MANAGE) */
export const reviewAdminRouter = Router();
reviewAdminRouter.use(authenticate, authorize(Permission.REVIEW_MANAGE));

reviewAdminRouter.get('/', async (req, res) => {
  res.json(ok(await reviewService.listReviews(adminReviewQuerySchema.parse(req.query))));
});

reviewAdminRouter.get('/summary', async (req, res) => {
  res.json(ok(await reviewService.getSummary()));
});

reviewAdminRouter.get('/:reviewId', async (req, res) => {
  res.json(ok(await reviewService.getReview(reviewIdOf(req))));
});

reviewAdminRouter.patch('/:reviewId/status', validateBody(reviewStatusSchema), async (req, res) => {
  res.json(ok(await reviewService.updateStatus(reviewIdOf(req), req.body.status)));
});

reviewAdminRouter.put('/:reviewId/reply', validateBody(adminReplySchema), async (req, res) => {
  res.json(ok(await reviewService.reply(reviewIdOf(req), req.body.reply)));
});
