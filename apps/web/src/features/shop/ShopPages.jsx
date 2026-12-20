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

const FIELDS = [['fullName', 'Họ tên', 'text', 100], ['email', 'Email', 'email', 150], ['phone', 'Số điện thoại', 'tel', 12]];
const EMPTY = { fullName: '', email: '', phone: '', content: '', website: '' };

export function ContactPage() {
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState('');
  const bind = (name) => ({ name, value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/contacts', form);
      setForm(EMPTY);
      setMessage('Đã gửi tin nhắn.');
    } catch (err) {
      setMessage(err.status === 429 ? 'Bạn gửi quá nhiều lần, hãy thử lại sau 15 phút.' : errorMessage(err));
    }
  };
  return (
    <Shell>
      <h1 className="mb-2 text-2xl font-bold">Liên hệ N&amp;P Bookstore</h1>
      {/* Thông tin giả, chỉ để minh họa */}
      <p className="mb-4 text-sm text-slate-600">Địa chỉ: 123 đường Sách, Hà Nội<br />Hotline: 0900 000 000<br />Email: hotro@example.com<br />Giờ mở cửa: 8:00–21:00</p>
      <form onSubmit={submit} className="space-y-3">
        {FIELDS.map(([name, label, type, max]) => <label key={name} className="block"><span className={labelClass}>{label}</span><input className={inputClass} type={type} maxLength={max} required {...bind(name)} /></label>)}
        <label className="block"><span className={labelClass}>Nội dung</span><textarea className={`${inputClass} min-h-28`} maxLength={2000} required {...bind('content')} /></label>
        <input className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" {...bind('website')} />
        <Button variant="primary" type="submit">Gửi tin nhắn</Button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </form>
    </Shell>
  );
}
