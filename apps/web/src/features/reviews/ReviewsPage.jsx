import { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { selectClass } from '../../components/ui/styles.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { errorMessage } from '../../lib/errors.js';
import ReviewCard, { REVIEW_STATUS } from './ReviewCard.jsx';
import { reviewsApi } from './reviewsApi.js';

const EMPTY_PAGE = { content: [], totalElements: 0, totalPages: 0 };

export default function ReviewsPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const [status, setStatus] = useState('');
  const [rating, setRating] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(EMPTY_PAGE);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hiding, setHiding] = useState(null); // đánh giá đang chờ xác nhận ẩn
  const refreshingRef = useRef(false);

  const hasFilters = Boolean(search.trim() || status || rating);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => setPage(0), [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reviewsApi
      .list({ q: debouncedSearch, status, rating, page, size })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError('');
        if (refreshingRef.current) toast.success(`Đã cập nhật danh sách (${result.totalElements} đánh giá)`);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => {
        refreshingRef.current = false;
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, status, rating, page, size, reloadKey, toast]);

  useEffect(() => {
    reviewsApi.summary().then(setSummary).catch(() => setSummary(null));
  }, [reloadKey]);

  const filterBy = (setter) => (event) => {
    setter(event.target.value);
    setPage(0);
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setRating('');
    setPage(0);
  };

  const quickFilter = (next) => {
    clearFilters();
    if (next.status) setStatus(next.status);
  };

  /** Chạy 1 thao tác, báo kết quả, tải lại danh sách. Trả về true nếu thành công. */
  const run = async (action, message) => {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      reload();
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Ẩn: hỏi lại trước (khách sẽ không thấy nữa, điểm sao sách được tính lại). Hiện lại: làm ngay.
  const toggleStatus = (review) => {
    if (review.status === 'REJECTED') {
      run(() => reviewsApi.setStatus(review.id, 'APPROVED'), 'Đã hiện lại đánh giá');
    } else {
      setHiding(review);
    }
  };

  const reply = (review, text) =>
    run(() => reviewsApi.reply(review.id, text), text ? 'Đã lưu câu trả lời' : 'Đã xóa câu trả lời');

  return (
    <>
      <PageHeader
        title="Đánh giá"
        description="Chỉ khách đã nhận hàng mới đánh giá được. Ẩn đánh giá vi phạm và trả lời khách."
        actions={
          <Button
            icon="refresh"
            iconClassName={loading ? 'animate-spin' : ''}
            disabled={loading}
            onClick={() => {
              refreshingRef.current = true;
              reload();
            }}
          >
            Làm mới
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-4 gap-4">
        <StatCard icon="star" tone="amber" label="Điểm trung bình" loading={!summary} value={summary ? `${summary.averageRating} ★` : null} hint={summary ? `${summary.approvedReviews} đánh giá đang hiện` : null} />
        <StatCard icon="fiber_new" tone="blue" label="Mới trong 7 ngày" loading={!summary} value={summary?.newLast7Days} hint={summary ? `Tổng ${summary.totalReviews} đánh giá` : null} />
        <StatCard icon="chat" tone="green" label="Chưa trả lời" loading={!summary} value={summary?.unansweredReviews} hint="Đánh giá đang hiện" onClick={() => quickFilter({ status: 'APPROVED' })} title="Bấm để lọc đánh giá đang hiện" />
        <StatCard icon="visibility_off" tone="red" label="Đã ẩn" loading={!summary} value={summary?.hiddenReviews} hint="Khách không nhìn thấy" onClick={() => quickFilter({ status: 'REJECTED' })} title="Bấm để lọc đánh giá đã ẩn" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              type="search"
              aria-label="Tìm kiếm đánh giá"
              placeholder="Tên sách, email, tên khách, nội dung..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <select aria-label="Lọc theo trạng thái" className={`${selectClass} w-40`} value={status} onChange={filterBy(setStatus)}>
              <option value="">Mọi trạng thái</option>
              {Object.entries(REVIEW_STATUS).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
            <select aria-label="Lọc theo số sao" className={`${selectClass} w-32`} value={rating} onChange={filterBy(setRating)}>
              <option value="">Mọi số sao</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} sao
                </option>
              ))}
            </select>
            {hasFilters ? (
              <Button variant="ghost" icon="filter_alt_off" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : null}
          </div>
        </div>

        {error ? (
          <p role="alert" className="m-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}

        <div className={`space-y-3 p-4 transition-opacity ${loading && data.content.length > 0 ? 'opacity-60' : ''}`}>
          {!loading && data.content.length === 0 ? (
            <EmptyState
              icon="reviews"
              title="Không có đánh giá phù hợp"
              description={hasFilters ? 'Thử đổi từ khóa hoặc xóa bộ lọc.' : 'Chưa có khách nào đánh giá sách.'}
            />
          ) : null}
          {data.content.map((review) => (
            <ReviewCard key={`${review.id}-${review.updatedAt}`} review={review} busy={busy} onToggleStatus={toggleStatus} onReply={reply} toast={toast} />
          ))}
        </div>

        <Pagination
          unit="đánh giá"
          page={page}
          size={size}
          totalElements={data.totalElements}
          totalPages={data.totalPages}
          onPageChange={setPage}
          onSizeChange={(s) => {
            setSize(s);
            setPage(0);
          }}
        />
      </Card>

      {hiding ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Ẩn đánh giá"
          confirmLabel="Ẩn đánh giá"
          message={`Ẩn đánh giá ${hiding.rating}★ của ${hiding.userEmail} cho "${hiding.bookTitle}"? Khách hàng sẽ không thấy nữa và điểm sao của sách được tính lại. Bạn có thể hiện lại bất cứ lúc nào.`}
          onConfirm={async () => {
            const target = hiding;
            setHiding(null);
            await run(() => reviewsApi.setStatus(target.id, 'REJECTED'), 'Đã ẩn đánh giá');
          }}
          onCancel={() => setHiding(null)}
        />
      ) : null}
    </>
  );
}
