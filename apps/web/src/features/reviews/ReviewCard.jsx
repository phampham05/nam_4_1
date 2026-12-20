import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { inputClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { reviewsApi } from './reviewsApi.js';

export const REVIEW_STATUS = {
  APPROVED: { label: 'Đang hiện', tone: 'green' },
  REJECTED: { label: 'Đã ẩn', tone: 'red' },
  PENDING: { label: 'Chờ duyệt (cũ)', tone: 'amber' },
};

export function Stars({ value, size = 'text-[16px]' }) {
  return (
    <span className="inline-flex" aria-label={`${value} sao`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <MaterialIcon key={n} fill={n <= value} className={`${size} ${n <= value ? 'text-amber-400' : 'text-slate-200'}`}>
          star
        </MaterialIcon>
      ))}
    </span>
  );
}

/**
 * 1 đánh giá trong trang quản trị: ẩn / hiện, trả lời (sửa / xóa được), AI gợi ý câu trả lời,
 * xem thảo luận cũ của bản Java.
 */
export default function ReviewCard({ review, busy, onToggleStatus, onReply, toast }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(review.adminReply ?? '');
  const [suggesting, setSuggesting] = useState(false);
  const [legacy, setLegacy] = useState(null); // null = chưa tải
  const status = REVIEW_STATUS[review.status] ?? { label: review.status, tone: 'slate' };
  const hidden = review.status === 'REJECTED';

  const startEdit = () => {
    setDraft(review.adminReply ?? '');
    setEditing(true);
  };

  const suggest = async () => {
    setSuggesting(true);
    try {
      const { text } = await reviewsApi.suggestReply(review.id);
      setDraft(text);
      setEditing(true);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSuggesting(false);
    }
  };

  const save = async (text) => {
    if (await onReply(review, text)) setEditing(false);
  };

  const toggleLegacy = async () => {
    if (legacy) return setLegacy(null);
    try {
      setLegacy((await reviewsApi.get(review.id)).legacyReplies ?? []);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    return undefined;
  };

  return (
    <article aria-label={`Đánh giá của ${review.userEmail}`} className={`rounded-xl border p-4 ${hidden ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200 bg-white'}`}>
      <header className="flex items-start gap-3">
        <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-slate-100 ring-1 ring-slate-200">
          {review.bookImage ? <img src={review.bookImage} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{review.bookTitle ?? 'Sách đã bị xóa'}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <Stars value={review.rating} />
            <span>{review.userName || review.userEmail}</span>
            {review.userName ? <span>· {review.userEmail}</span> : null}
            <span>· {formatDateTime(review.createdAt)}</span>
            {review.verifiedPurchase ? (
              <Badge tone="blue">
                <MaterialIcon className="text-[12px]">verified</MaterialIcon> Đã mua hàng
              </Badge>
            ) : null}
          </div>
        </div>
        <Badge tone={status.tone} dot>
          {status.label}
        </Badge>
        <Button size="sm" variant={hidden ? 'secondary' : 'danger-ghost'} icon={hidden ? 'visibility' : 'visibility_off'} disabled={busy} onClick={() => onToggleStatus(review)}>
          {hidden ? 'Hiện lại' : 'Ẩn'}
        </Button>
      </header>

      <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap text-slate-700">{review.content}</p>

      {editing ? (
        <div className="mt-3 space-y-2 rounded-lg bg-blue-50/60 p-3 ring-1 ring-blue-100">
          <textarea
            aria-label="Câu trả lời của cửa hàng"
            className={`${inputClass} min-h-20`}
            maxLength={2000}
            placeholder="Cảm ơn bạn đã đánh giá..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" variant="primary" icon="send" disabled={busy || !draft.trim()} onClick={() => save(draft.trim())}>
              Lưu trả lời
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Hủy
            </Button>
            <span className="ml-auto text-xs text-slate-400">{draft.length}/2000</span>
          </div>
        </div>
      ) : review.adminReply ? (
        <div className="mt-3 rounded-lg bg-slate-100 p-3 text-sm">
          <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
            <MaterialIcon className="text-[14px]">storefront</MaterialIcon>
            Cửa hàng trả lời · {formatDateTime(review.repliedAt)}
          </p>
          <p className="whitespace-pre-wrap text-slate-700">{review.adminReply}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="ghost" icon="edit" onClick={startEdit}>
              Sửa trả lời
            </Button>
            <Button size="sm" variant="danger-ghost" icon="delete" disabled={busy} onClick={() => save('')}>
              Xóa trả lời
            </Button>
          </div>
        </div>
      ) : null}

      {!editing ? (
        <footer className="mt-3 flex items-center gap-2">
          {!review.adminReply ? (
            <Button size="sm" icon="reply" onClick={startEdit}>
              Trả lời
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" icon="auto_awesome" disabled={suggesting} onClick={suggest}>
            {suggesting ? 'AI đang soạn...' : 'AI gợi ý trả lời'}
          </Button>
          <Button size="sm" variant="ghost" icon="forum" className="ml-auto" onClick={toggleLegacy}>
            {legacy ? 'Ẩn thảo luận cũ' : 'Thảo luận cũ'}
          </Button>
        </footer>
      ) : null}

      {legacy ? (
        <div className="mt-3 space-y-2 border-l-2 border-slate-200 pl-3 text-sm">
          {/* Dữ liệu thảo luận của bản Java: chỉ để xem, không thêm mới */}
          {review.customerReply ? (
            <p className="text-slate-600">
              <b className="text-slate-800">Khách trả lời</b>: {review.customerReply}
            </p>
          ) : null}
          {legacy.length === 0 && !review.customerReply ? <p className="text-xs text-slate-500">Không có thảo luận cũ.</p> : null}
          {legacy.map((r) => (
            <p key={r.id} className="text-slate-600">
              <b className="text-slate-800">{r.author}</b> · {formatDateTime(r.createdAt)}: {r.content}
            </p>
          ))}
        </div>
      ) : null}
    </article>
  );
}
