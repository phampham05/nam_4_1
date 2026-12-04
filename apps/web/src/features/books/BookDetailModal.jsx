import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { formatCurrency, stockMeta } from '../../lib/format.js';

export default function BookDetailModal({ book, onClose, onEdit, onCopy, onDelete }) {
  const stock = stockMeta(book.stock);
  const facts = [
    { icon: 'sell', label: 'Giá bán', value: formatCurrency(book.price) },
    { icon: 'inventory_2', label: 'Tồn kho', value: `${book.stock ?? 0} cuốn` },
    { icon: 'star', label: 'Đánh giá', value: `${book.rating ?? 0} / 5` },
  ];

  return (
    <Modal
      title="Chi tiết sách"
      icon="menu_book"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-ghost" icon="delete" onClick={() => onDelete([book.id])}>
            Xóa
          </Button>
          <Button icon="content_copy" onClick={() => onCopy([book.id])}>
            Sao chép
          </Button>
          <Button variant="primary" icon="edit" onClick={() => onEdit(book)}>
            Sửa
          </Button>
        </>
      }
    >
      <div className="flex gap-6">
        <div className="aspect-[3/4] w-40 shrink-0 self-start overflow-hidden rounded-xl bg-slate-100 shadow-sm ring-1 ring-slate-200">
          {book.image ? (
            <img alt={book.title} src={book.image} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-slate-300">
              <MaterialIcon className="text-5xl">menu_book</MaterialIcon>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="slate">{book.category || 'Chưa phân loại'}</Badge>
            <Badge tone={stock.tone} dot>
              {stock.label}
            </Badge>
          </div>
          <h3 className="mt-2 text-xl font-bold text-slate-900">{book.title}</h3>
          <p className="text-sm text-slate-500">{book.author || 'Chưa rõ tác giả'}</p>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {facts.map((f) => (
              <div key={f.label} className="rounded-xl bg-slate-50 p-3">
                <p className="flex items-center gap-1 text-xs text-slate-500">
                  <MaterialIcon className="text-[14px]">{f.icon}</MaterialIcon>
                  {f.label}
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{f.value}</p>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs font-semibold tracking-wider text-slate-400 uppercase">Mô tả</p>
          {/* React tự escape nội dung -> mô tả chứa thẻ <script> cũng chỉ hiện dạng chữ (chống XSS) */}
          <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{book.description || 'Chưa có mô tả.'}</p>
          <p className="mt-4 font-mono text-[11px] break-all text-slate-400">Mã sách: {book.id}</p>
        </div>
      </div>
    </Modal>
  );
}
