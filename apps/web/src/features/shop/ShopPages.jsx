import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import Button from '../../components/ui/Button.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';

function Shell({ children }) {
  return (
    <div className="mx-auto max-w-3xl p-6">
      <nav className="mb-6 flex gap-4 text-sm font-semibold text-blue-700"><Link to="/shop">Sách</Link><Link to="/contact">Liên hệ</Link></nav>
      {children}
    </div>
  );
}
const stars = (rating) => (rating > 0 ? `${rating}★` : 'Chưa có đánh giá');

export function ShopPage() {
  const [books, setBooks] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/books', { query: { size: 50 } }).then((d) => setBooks(d.content ?? d)).catch((e) => setError(errorMessage(e)));
  }, []);
  return (
    <Shell>
      <h1 className="mb-4 text-2xl font-bold">Sách</h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {books.map((b) => <Link key={b.id} to={`/shop/${b.id}`} className="flex justify-between gap-3 border-b border-slate-200 py-2 hover:text-blue-600"><span>{b.title}</span><span>{stars(b.rating)}</span></Link>)}
    </Shell>
  );
}

export function BookPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { status } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ rating: 5, content: '' });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [book, reviews, mine] = await Promise.all([
        api.get(`/books/${id}`),
        api.get(`/books/${id}/reviews`),
        status === 'authenticated' ? api.get(`/books/${id}/reviews/me`) : null,
      ]);
      setData({ book, reviews, mine });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id, status]);
  useEffect(() => { load(); }, [load]);

  const submit = () => api.post(`/books/${id}/reviews`, form).then(() => (setError(''), load())).catch((e) => setError(errorMessage(e)));

  if (!data) return <Shell><p className="text-sm">{error || 'Đang tải...'}</p></Shell>;
  const { book, reviews, mine } = data;
  return (
    <Shell>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      <h1 className="text-2xl font-bold">{book.title}</h1>
      <p className="mb-4 text-slate-600">{book.author}, {Number(book.price).toLocaleString('vi-VN')} ₫, {stars(reviews.summary.average)} ({reviews.summary.count} đánh giá)</p>
      {status !== 'authenticated' && <p className="mb-4 text-sm"><Link className="text-blue-700 underline" to="/login" state={{ from: pathname }}>Đăng nhập</Link> để đánh giá sách đã mua.</p>}
      {mine?.reason === 'NOT_PURCHASED' && <p className="mb-4 text-sm text-slate-500">Bạn đánh giá được sau khi đã nhận sách này.</p>}
      {mine?.reason === 'ALREADY_REVIEWED' && <p className="mb-4 text-sm text-slate-500">Bạn đã đánh giá sách này.</p>}
      {mine?.canReview && (
        <div className="mb-4 space-y-3">
          <label className="block"><span className={labelClass}>Số sao</span><select className={inputClass} value={form.rating} onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} sao</option>)}</select></label>
          <label className="block"><span className={labelClass}>Nhận xét</span><textarea className={`${inputClass} min-h-24`} maxLength={2000} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></label>
          <Button variant="primary" disabled={!form.content.trim()} onClick={submit}>Gửi đánh giá</Button>
        </div>
      )}
      {reviews.reviews.map((r) => (
        <div key={r.id} className="border-t border-slate-200 py-3 text-sm">
          <p><b>{r.reviewerName}</b> {r.rating}★</p><p>{r.content}</p>
          {r.adminReply && <p className="mt-2 rounded-lg bg-slate-100 p-2">Cửa hàng: {r.adminReply}</p>}
        </div>
      ))}
    </Shell>
  );
}

/** Thông tin liên hệ: chỉ hiển thị (không gửi tin, không lưu DB). Tên, địa chỉ, hotline lấy từ Cài đặt. */
const FALLBACK = { storeName: 'PP Bookstore', officeAddress: '123 đường Sách, Hà Nội', supportPhone: '0900 000 000' };

export function ContactPage() {
  const [info, setInfo] = useState(FALLBACK);
  useEffect(() => {
    api
      .get('/settings/public')
      .then((s) => setInfo({ storeName: s.storeName || FALLBACK.storeName, officeAddress: s.officeAddress || FALLBACK.officeAddress, supportPhone: s.supportPhone || FALLBACK.supportPhone }))
      .catch(() => setInfo(FALLBACK));
  }, []);
  const rows = [
    ['Địa chỉ', info.officeAddress],
    ['Hotline', info.supportPhone],
    ['Email', 'hotro@example.com'], // thông tin minh họa
    ['Giờ mở cửa', '8:00 - 21:00, tất cả các ngày'],
  ];
  return (
    <Shell>
      <h1 className="mb-4 text-2xl font-bold">Liên hệ {info.storeName}</h1>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-28 text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </Shell>
  );
}
