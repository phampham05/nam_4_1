import { useCallback, useEffect, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { inputClass } from '../../components/ui/styles.js';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';

function useList(path, page) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.get(path, { query: { page } }).then(setData).catch((e) => setError(errorMessage(e))), [path, page]);
  useEffect(() => { load(); }, [load]);
  const run = (action) => action.then(() => (setError(''), load())).catch((e) => setError(errorMessage(e)));
  return { data, error, run };
}

function ReviewItem({ review, run }) {
  const [reply, setReply] = useState('');
  const hidden = review.status === 'REJECTED';
  const [busy, setBusy] = useState(false);
  const suggest = () => {
    setBusy(true);
    run(api.post(`/ai/review-reply/${review.id}`).then((r) => setReply(r.text)).finally(() => setBusy(false)));
  };
  return (
    <Card className="p-4 text-sm">
      <div className="flex justify-between gap-3">
        <p><b>{review.bookTitle}</b>, {review.userEmail}, {review.rating}★ {hidden && <span className="text-red-600">(đang ẩn)</span>}</p>
        <Button size="sm" onClick={() => run(api.patch(`/reviews/admin/${review.id}/status`, { status: hidden ? 'APPROVED' : 'REJECTED' }))}>{hidden ? 'Hiện' : 'Ẩn'}</Button>
      </div>
      <p className="my-2">{review.content}</p>
      {review.adminReply ? <p className="rounded-lg bg-slate-100 p-2">Cửa hàng: {review.adminReply}</p> : (
        <div className="flex gap-2">
          <input aria-label="Câu trả lời" className={inputClass} maxLength={2000} placeholder="Trả lời (chỉ được 1 lần)" value={reply} onChange={(e) => setReply(e.target.value)} />
          <Button disabled={busy} onClick={suggest}>{busy ? 'Đang soạn...' : 'AI gợi ý'}</Button>
          <Button variant="primary" disabled={!reply.trim()} onClick={() => run(api.put(`/reviews/admin/${review.id}/reply`, { reply }))}>Gửi trả lời</Button>
        </div>
      )}
    </Card>
  );
}

export function ReviewsPage() {
  const [page, setPage] = useState(0);
  const { data, error, run } = useList('/reviews/admin', page);
  return (
    <>
      <PageHeader title="Đánh giá" description={data ? `${data.totalElements} đánh giá` : 'Đang tải...'} />
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      <div className="space-y-3">{data?.content.map((r) => <ReviewItem key={r.id} review={r} run={run} />)}</div>
      <div className="mt-4 flex gap-2">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>Trang trước</Button>
        <Button disabled={!data || page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button>
      </div>
    </>
  );
}

export function ContactsPage() {
  const { data, error, run } = useList('/contacts');
  return (
    <>
      <PageHeader title="Liên hệ" description="100 tin gần đây, tin chưa xử lý xếp trước" />
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {data?.length === 0 && <p className="text-sm text-slate-500">Chưa có tin nhắn.</p>}
      <div className="space-y-3">
        {data?.map((m) => (
          <Card key={m.id} className="p-4 text-sm">
            <div className="flex justify-between gap-3">
              <p><b>{m.fullName}</b>, {m.email}, {m.phone}</p>
              {m.status === 'NEW' ? <Button size="sm" onClick={() => run(api.patch(`/contacts/${m.id}/done`))}>Đánh dấu đã xử lý</Button> : <span className="text-slate-500">Đã xử lý</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap">{m.content}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
