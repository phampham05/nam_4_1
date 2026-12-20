import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 3B: Đánh giá sách.
 * Quy tắc đã chốt: chỉ người đã NHẬN HÀNG (đơn hoàn thành) được đánh giá, 1 lần / sách,
 * hiện ngay; admin ẩn / hiện và trả lời 1 lần; điểm sao sách = trung bình đánh giá đang hiện.
 */
describe('Reviews (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const shipping = { phone: '0912345678', address: '123 Nguyễn Trãi' };
  const buyerEmail = uniqueEmail('review_buyer');
  let staffToken = '';
  let buyerToken = '';
  let buyer2Token = '';
  let strangerToken = '';
  let book;

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  /** Mua sách và admin giao xong đơn (COMPLETED) */
  async function buyAndReceive(token, bookId) {
    await request(app).post('/cart').set(auth(token)).send({ bookId, quantity: 1 }).expect(200);
    const { orderId } = (await request(app).post('/orders').set(auth(token)).send(shipping).expect(200)).body.result;
    for (const status of ['CONFIRMED', 'SHIPPING', 'COMPLETED']) {
      await request(app).patch(`/orders/admin/${orderId}/status`).set(auth(staffToken)).send({ status }).expect(200);
    }
    return orderId;
  }

  const reviewsOf = async (bookId) => (await request(app).get(`/books/${bookId}/reviews`).expect(200)).body.result;
  const ratingOf = async (bookId) => (await request(app).get(`/books/${bookId}`).expect(200)).body.result.rating;
  const postReview = (token, body) => request(app).post(`/books/${book.id}/reviews`).set(auth(token)).send(body);

  beforeAll(async () => {
    staffToken = await login(uniqueEmail('review_staff'), 'STAFF');
    buyerToken = await login(buyerEmail);
    buyer2Token = await login(uniqueEmail('review_buyer2'));
    strangerToken = await login(uniqueEmail('review_stranger'));
    book = (
      await request(app)
        .post('/books')
        .set(auth(staffToken))
        .send({ title: `${TEST_BOOK_PREFIX} review book`, price: 50000, stock: 10, rating: 0 })
        .expect(200)
    ).body.result;
  });

  afterAll(async () => {
    await cleanupTestUsers(); // đánh giá bị xóa theo (ON DELETE CASCADE)
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Chưa đăng nhập -> 401; chưa mua -> 1453; đơn chưa giao xong cũng chưa được đánh giá', async () => {
    await request(app).post(`/books/${book.id}/reviews`).send({ rating: 5, content: 'Hay' }).expect(401);

    const notBought = await postReview(strangerToken, { rating: 5, content: 'Chưa mua mà khen' }).expect(403);
    expect(notBought.body.code).toBe(1453);
    const status = (await request(app).get(`/books/${book.id}/reviews/me`).set(auth(strangerToken)).expect(200)).body.result;
    expect(status).toEqual({ canReview: false, reason: 'NOT_PURCHASED', review: null });

    // Đặt hàng nhưng đơn mới "Chờ xử lý" -> vẫn chưa được đánh giá
    await request(app).post('/cart').set(auth(strangerToken)).send({ bookId: book.id, quantity: 1 }).expect(200);
    await request(app).post('/orders').set(auth(strangerToken)).send(shipping).expect(200);
    expect((await postReview(strangerToken, { rating: 1, content: 'x' }).expect(403)).body.code).toBe(1453);
  });

  it('Đã nhận hàng -> đánh giá được, hiện ngay, có nhãn Đã mua; điểm sao sách tự tính', async () => {
    await buyAndReceive(buyerToken, book.id);
    expect((await request(app).get(`/books/${book.id}/reviews/me`).set(auth(buyerToken)).expect(200)).body.result.canReview).toBe(true);

    const review = (await postReview(buyerToken, { rating: 4, content: 'Sách hay', status: 'REJECTED' }).expect(200)).body.result;
    expect(review).toMatchObject({ rating: 4, content: 'Sách hay', verifiedPurchase: true, mine: true });

    const publicList = await reviewsOf(book.id);
    expect(publicList.summary).toMatchObject({ average: 4, count: 1 });
    expect(publicList.reviews[0].reviewerName).toMatch(/^it\*\*\*@it-test\.local$/);
    expect(JSON.stringify(publicList)).not.toContain(buyerEmail); // không lộ email đầy đủ
    expect(await ratingOf(book.id)).toBe(4);

    // Mỗi người chỉ 1 đánh giá / sách
    expect((await postReview(buyerToken, { rating: 5, content: 'Lần 2' }).expect(400)).body.code).toBe(1033);
  });

  it('Người thứ 2 đánh giá -> điểm trung bình; sửa đánh giá -> tính lại', async () => {
    await buyAndReceive(buyer2Token, book.id);
    await postReview(buyer2Token, { rating: 2, content: 'Bình thường' }).expect(200);
    expect(await ratingOf(book.id)).toBe(3);

    const mine = (await request(app).get(`/books/${book.id}/reviews/me`).set(auth(buyer2Token)).expect(200)).body.result;
    expect(mine.reason).toBe('ALREADY_REVIEWED');
    await request(app).put(`/books/${book.id}/reviews/${mine.review.id}`).set(auth(buyer2Token)).send({ rating: 5, content: 'Đọc lại thấy hay' }).expect(200);
    expect(await ratingOf(book.id)).toBe(4.5);
  });

  it('IDOR: không sửa / xóa được đánh giá của người khác (1034)', async () => {
    const { reviews } = await reviewsOf(book.id);
    const othersReview = reviews.find((r) => r.content === 'Sách hay');
    const edit = await request(app).put(`/books/${book.id}/reviews/${othersReview.id}`).set(auth(buyer2Token)).send({ rating: 1, content: 'Sửa trộm' });
    expect(edit.status).toBe(403);
    expect(edit.body.code).toBe(1034);
    await request(app).delete(`/books/${book.id}/reviews/${othersReview.id}`).set(auth(strangerToken)).expect(403);
    expect((await reviewsOf(book.id)).reviews.find((r) => r.id === othersReview.id).content).toBe('Sách hay');
  });

  it('Admin: USER không vào được; ẩn đánh giá -> mất khỏi trang sách + tính lại sao; trả lời 1 lần', async () => {
    await request(app).get('/reviews/admin').set(auth(buyerToken)).expect(403);

    const list = (await request(app).get(`/reviews/admin?q=${encodeURIComponent('review book')}&size=50`).set(auth(staffToken)).expect(200)).body.result;
    const low = list.content.find((r) => r.rating === 4 && r.bookId === book.id);
    expect(low.userEmail).toBe(buyerEmail); // admin thấy đủ email

    const hidden = (await request(app).patch(`/reviews/admin/${low.id}/status`).set(auth(staffToken)).send({ status: 'REJECTED' }).expect(200)).body.result;
    expect(hidden.status).toBe('REJECTED');
    expect((await reviewsOf(book.id)).reviews.map((r) => r.id)).not.toContain(low.id);
    expect(await ratingOf(book.id)).toBe(5);

    await request(app).patch(`/reviews/admin/${low.id}/status`).set(auth(staffToken)).send({ status: 'APPROVED' }).expect(200);
    expect(await ratingOf(book.id)).toBe(4.5);

    const replied = (await request(app).put(`/reviews/admin/${low.id}/reply`).set(auth(staffToken)).send({ reply: 'Cảm ơn bạn!' }).expect(200)).body.result;
    expect(replied.adminReply).toBe('Cảm ơn bạn!');
    expect((await reviewsOf(book.id)).reviews.find((r) => r.id === low.id).adminReply).toBe('Cảm ơn bạn!');
    const removed = (await request(app).put(`/reviews/admin/${low.id}/reply`).set(auth(staffToken)).send({ reply: '' }).expect(200)).body.result;
    expect(removed.adminReply).toBeNull();

    const summary = (await request(app).get('/reviews/admin/summary').set(auth(staffToken)).expect(200)).body.result;
    expect(summary.totalReviews).toBeGreaterThanOrEqual(2);
  });

  it('Xóa đánh giá của mình -> được viết lại', async () => {
    const mine = (await request(app).get(`/books/${book.id}/reviews/me`).set(auth(buyerToken)).expect(200)).body.result.review;
    await request(app).delete(`/books/${book.id}/reviews/${mine.id}`).set(auth(buyerToken)).expect(200);
    expect(await ratingOf(book.id)).toBe(5);
    expect((await request(app).get(`/books/${book.id}/reviews/me`).set(auth(buyerToken)).expect(200)).body.result.canReview).toBe(true);
  });
});
