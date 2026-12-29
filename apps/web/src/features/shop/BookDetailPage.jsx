import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useToast } from '../../components/Toast.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import BookCover from './BookCover.jsx';
import { useCart } from './CartContext.jsx';
import { shopApi } from './shopApi.js';
import { starsText } from './shopUtils.js';

function StarPicker({ value, onChange }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Số sao">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} sao`}
          onClick={() => onChange(n)}
          className={`text-2xl leading-none ${n <= value ? 'text-amber-400' : 'text-slate-300'} hover:scale-110`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

/** Form viết / sửa đánh giá. Chỉ người đã nhận hàng (đơn hoàn thành) mới viết được - backend kiểm tra lại. */
function ReviewForm({ initial, onSubmit, onCancel, busy }) {
  const [rating, setRating] = useState(initial?.rating ?? 5);
  const [content, setContent] = useState(initial?.content ?? '');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ rating, content: content.trim() });
      }}
      className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4"
    >
      <StarPicker value={rating} onChange={setRating} />
      <label className="block">
        <span className={labelClass}>Nhận xét của bạn</span>
        <textarea className={`${inputClass} min-h-24`} maxLength={2000} required value={content} onChange={(e) => setContent(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" icon="send" disabled={busy || !content.trim()}>
          {initial ? 'Lưu đánh giá' : 'Gửi đánh giá'}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Hủy
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function ReviewsSection({ bookId }) {
  const { status } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [mine, setMine] = useState(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setData(await shopApi.reviews(bookId));
    setMine(status === 'authenticated' ? await shopApi.myReviewStatus(bookId) : null);
  }, [bookId, status]);

  useEffect(() => {
    load().catch(() => setData({ summary: null, reviews: [] }));
  }, [load]);

  const save = async (body) => {
    setBusy(true);
    try {
      if (mine?.review) await shopApi.updateReview(bookId, mine.review.id, body);
      else await shopApi.createReview(bookId, body);
      toast.success('Đã lưu đánh giá. Cảm ơn bạn!');
      setEditing(false);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await shopApi.deleteReview(bookId, mine.review.id);
      toast.success('Đã xóa đánh giá');
      setDeleting(false);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const summary = data?.summary;
  return (
    <Card className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Đánh giá của khách hàng</h2>
        {summary?.count ? (
          <span className="text-sm text-slate-600">
            <span className="text-amber-500">{starsText(summary.average)}</span> {Number(summary.average).toFixed(1)}/5 · {summary.count} đánh giá
          </span>
        ) : null}
      </div>

      {status !== 'authenticated' ? (
        <p className="mb-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <Link to="/login" state={{ from: `/books/${bookId}` }} className="font-semibold text-blue-600 hover:underline">
            Đăng nhập
          </Link>{' '}
          để viết đánh giá (chỉ khách đã nhận hàng mới đánh giá được).
        </p>
      ) : null}
      {mine && !mine.review && mine.canReview ? <div className="mb-5"><ReviewForm onSubmit={save} busy={busy} /></div> : null}
      {mine && !mine.review && !mine.canReview ? (
        <p className="mb-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">Bạn có thể đánh giá sau khi đơn hàng có cuốn sách này hoàn thành.</p>
      ) : null}
      {mine?.review ? (
        <div className="mb-5">
          {editing ? (
            <ReviewForm initial={mine.review} onSubmit={save} onCancel={() => setEditing(false)} busy={busy} />
          ) : (
            <div className="flex items-center justify-between rounded-lg bg-blue-50/60 px-4 py-3 text-sm">
              <span>
                Bạn đã đánh giá <span className="text-amber-500">{starsText(mine.review.rating)}</span>
                {mine.review.status && mine.review.status !== 'APPROVED' ? <Badge tone="amber" className="ml-2">Đang bị ẩn</Badge> : null}
              </span>
              <span className="flex gap-1">
                <Button variant="ghost" size="sm" icon="edit" onClick={() => setEditing(true)}>
                  Sửa
                </Button>
                <Button variant="danger-ghost" size="sm" icon="delete" onClick={() => setDeleting(true)}>
                  Xóa
                </Button>
              </span>
            </div>
          )}
        </div>
      ) : null}

      {data && data.reviews.length === 0 ? <EmptyState icon="rate_review" title="Chưa có đánh giá" description="Hãy là người đầu tiên đánh giá cuốn sách này." /> : null}
      <ul className="divide-y divide-slate-100">
        {(data?.reviews ?? []).map((review) => (
          <li key={review.id} className="py-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-slate-900">{review.reviewerName}</span>
              <span className="text-amber-500">{starsText(review.rating)}</span>
              {review.verifiedPurchase ? <Badge tone="green">Đã mua hàng</Badge> : null}
              <span className="ml-auto text-xs text-slate-400">{formatDateTime(review.createdAt)}</span>
            </div>
            <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{review.content}</p>
            {review.adminReply ? (
              <div className="mt-2 rounded-lg border-l-4 border-blue-400 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <b className="text-blue-700">Phản hồi của cửa hàng:</b> {review.adminReply}
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {deleting ? (
        <ConfirmDialog danger busy={busy} title="Xóa đánh giá" confirmLabel="Xóa" message="Xóa đánh giá của bạn cho cuốn sách này?" onConfirm={remove} onCancel={() => setDeleting(false)} />
      ) : null}
    </Card>
  );
}

/** Chi tiết sách: thông tin, chọn số lượng + thêm vào giỏ, đánh giá */
export default function BookDetailPage() {
  const { id } = useParams();
  const { status } = useAuth();
  const { refresh } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setBook(null);
    setError('');
    shopApi.book(id).then(setBook).catch((err) => setError(errorMessage(err)));
  }, [id]);

  const addToCart = async (goToCart) => {
    if (status !== 'authenticated') {
      navigate('/login', { state: { from: location.pathname } });
      return;
    }
    setAdding(true);
    try {
      await shopApi.addToCart(book.id, quantity);
      await refresh();
      if (goToCart) navigate('/cart');
      else toast.success(`Đã thêm ${quantity} cuốn “${book.title}” vào giỏ`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  if (error) return <EmptyState icon="error" title="Không tải được sách" description={error} action={<Link to="/" className="text-sm font-semibold text-blue-600">Về trang chủ</Link>} />;
  if (!book) return <p className="py-20 text-center text-sm text-slate-500">Đang tải...</p>;

  const soldOut = !book.stock;
  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1 text-sm text-slate-500">
        <Link to="/" className="hover:text-blue-600">
          Sách
        </Link>
        {book.category ? (
          <>
            <MaterialIcon className="text-[16px]">chevron_right</MaterialIcon>
            <Link to={`/?category=${encodeURIComponent(book.category)}`} className="hover:text-blue-600">
              {book.category}
            </Link>
          </>
        ) : null}
      </nav>

      <Card className="grid grid-cols-[320px_1fr] gap-8 p-6">
        <BookCover src={book.image} title={book.title} className="aspect-[3/4] w-full rounded-xl" />
        <div className="flex flex-col">
          <h1 className="text-2xl font-bold text-slate-900">{book.title}</h1>
          <p className="mt-1 text-slate-600">{book.author || 'Chưa rõ tác giả'}</p>
          <p className="mt-2 text-sm text-amber-500">
            {starsText(book.rating)} <span className="text-slate-500">{Number(book.rating).toFixed(1)}/5</span>
          </p>
          <p className="mt-4 text-3xl font-bold text-blue-700">{formatCurrency(book.price)}</p>
          <p className={`mt-1 text-sm ${soldOut ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{soldOut ? 'Hết hàng' : `Còn ${book.stock} cuốn`}</p>

          {book.description ? <p className="mt-5 text-sm leading-relaxed whitespace-pre-line text-slate-700">{book.description}</p> : null}

          <div className="mt-auto flex items-end gap-3 pt-6">
            <label>
              <span className={labelClass}>Số lượng</span>
              <input
                type="number"
                className={`${inputClass} w-24`}
                min={1}
                max={book.stock || 1}
                value={quantity}
                disabled={soldOut}
                onChange={(e) => setQuantity(Math.min(Math.max(Number(e.target.value) || 1, 1), book.stock || 1))}
              />
            </label>
            <Button icon="add_shopping_cart" disabled={soldOut || adding} onClick={() => addToCart(false)}>
              Thêm vào giỏ
            </Button>
            <Button variant="primary" icon="bolt" disabled={soldOut || adding} onClick={() => addToCart(true)}>
              Mua ngay
            </Button>
          </div>
        </div>
      </Card>

      <ReviewsSection bookId={book.id} />
    </div>
  );
}
