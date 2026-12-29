import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { selectClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency } from '../../lib/format.js';
import BookCover from './BookCover.jsx';
import { shopApi } from './shopApi.js';
import { starsText } from './shopUtils.js';

const PAGE_SIZE = 12;
const SORTS = [
  ['popular', 'Phổ biến'],
  ['price_asc', 'Giá tăng dần'],
  ['price_desc', 'Giá giảm dần'],
  ['title_asc', 'Tên A → Z'],
];

export function BookCard({ book }) {
  const soldOut = !book.stock;
  return (
    <Link to={`/books/${book.id}`} className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md">
      <BookCover src={book.image} title={book.title} className="aspect-[3/4] w-full" />
      <div className="flex flex-1 flex-col gap-1 p-3.5">
        <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-900 group-hover:text-blue-700">{book.title}</p>
        <p className="truncate text-xs text-slate-500">{book.author || 'Chưa rõ tác giả'}</p>
        <p className="text-xs text-amber-500" title={`${book.rating}/5`}>
          {starsText(book.rating)} <span className="text-slate-400">{Number(book.rating).toFixed(1)}</span>
        </p>
        <div className="mt-auto flex items-center justify-between pt-1">
          <span className="text-base font-bold text-blue-700">{formatCurrency(book.price)}</span>
          {soldOut ? <span className="text-xs font-medium text-red-500">Hết hàng</span> : null}
        </div>
      </div>
    </Link>
  );
}

/** Trang chủ cửa hàng: tìm kiếm (từ header), lọc thể loại, sắp xếp, phân trang */
export default function ShopHomePage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'popular';
  const page = Math.max(Number(params.get('page') ?? 0) || 0, 0);

  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    shopApi.categories().then((list) => setCategories(list ?? [])).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError('');
    shopApi
      .books({ q: q || undefined, category: category || undefined, sort, page, size: PAGE_SIZE })
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [q, category, sort, page]);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => (value === '' || value === undefined || value === null ? next.delete(key) : next.set(key, String(value))));
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };

  return (
    <div className="space-y-6">
      {!q && !category ? (
        <section className="flex items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 px-10 py-9 text-white">
          <div className="max-w-xl">
            <h1 className="text-3xl font-bold">Sách hay mỗi ngày</h1>
            <p className="mt-2 text-blue-100">
              Thanh toán khi nhận hàng, chuyển khoản VietQR hoặc ví tiền mã hóa. Mỗi hóa đơn được ghi lên blockchain, ai cũng kiểm tra được thật hay giả.
            </p>
          </div>
          <Link to="/verify" className="flex items-center gap-2 rounded-xl bg-white/15 px-4 py-3 text-sm font-semibold ring-1 ring-white/30 hover:bg-white/25">
            <MaterialIcon className="text-[20px]">verified_user</MaterialIcon>
            Kiểm tra hóa đơn
          </Link>
        </section>
      ) : null}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{q ? `Kết quả cho “${q}”` : category || 'Tất cả sách'}</h2>
          {data ? <p className="text-sm text-slate-500">{data.totalElements} cuốn</p> : null}
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Thể loại" className={`${selectClass} w-48`} value={category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">Mọi thể loại</option>
            {categories.map((c) => {
              const name = typeof c === 'string' ? c : c.name ?? c.category;
              return (
                <option key={name} value={name}>
                  {name}
                </option>
              );
            })}
          </select>
          <select aria-label="Sắp xếp" className={`${selectClass} w-40`} value={sort} onChange={(e) => update({ sort: e.target.value })}>
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {q || category ? (
            <Button variant="ghost" icon="filter_alt_off" onClick={() => setParams(new URLSearchParams())}>
              Xóa lọc
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {data && data.content.length === 0 ? <EmptyState icon="search_off" title="Không tìm thấy sách phù hợp" description="Thử từ khóa khác hoặc bỏ bộ lọc." /> : null}

      <div className="grid grid-cols-4 gap-5">
        {(data?.content ?? []).map((book) => (
          <BookCard key={book.id} book={book} />
        ))}
      </div>

      {data && data.totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" icon="chevron_left" disabled={page === 0} onClick={() => update({ page: page - 1 })}>
            Trước
          </Button>
          <span className="text-sm text-slate-600">
            Trang {page + 1} / {data.totalPages}
          </span>
          <Button variant="ghost" disabled={page + 1 >= data.totalPages} onClick={() => update({ page: page + 1 })}>
            Sau
          </Button>
        </div>
      ) : null}
    </div>
  );
}
