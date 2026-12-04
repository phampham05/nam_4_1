import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import { formatCurrency, stockMeta } from '../../lib/format.js';

export default function BookDetailModal({ book, onClose, onEdit, onCopy, onDelete }) {
  const stock = stockMeta(book.stock);
  const rows = [
    ['Tác giả', book.author || '—'],
    ['Danh mục', book.category || 'Chưa phân loại'],
    ['Giá bán', formatCurrency(book.price)],
    ['Tồn kho', book.stock ?? 0],
    ['Đánh giá', `${book.rating ?? 0} / 5`],
    ['Mã sách', book.id],
  ];

  const action = 'flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600';

  return (
    <Modal
      title="Chi tiết sách"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${action} hover:text-blue-600`} onClick={() => onEdit(book)}>
            <MaterialIcon className="text-base">edit</MaterialIcon>Sửa
          </button>
          <button type="button" className={`${action} hover:text-blue-600`} onClick={() => onCopy([book.id])}>
            <MaterialIcon className="text-base">content_copy</MaterialIcon>Sao chép
          </button>
          <button type="button" className={`${action} hover:text-red-600`} onClick={() => onDelete([book.id])}>
            <MaterialIcon className="text-base">delete</MaterialIcon>Xóa
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-6 md:flex-row">
        <div className="aspect-[3/4] w-48 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-100">
          {book.image ? <img alt={book.title} src={book.image} className="h-full w-full object-cover" /> : null}
        </div>
        <div className="flex-1">
          <h3 className="text-2xl font-bold text-slate-900">{book.title}</h3>
          <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${stock.wrap}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${stock.dot}`} />
            {stock.label}
          </span>
          <dl className="mt-4 grid grid-cols-3 gap-y-2 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="col-span-3 grid grid-cols-3">
                <dt className="text-slate-500">{label}</dt>
                <dd className="col-span-2 font-medium break-all text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
          {/* React tự escape nội dung -> mô tả chứa thẻ <script> cũng chỉ hiện dạng chữ (chống XSS) */}
          <p className="mt-4 text-sm whitespace-pre-line text-slate-600">{book.description || 'Chưa có mô tả.'}</p>
        </div>
      </div>
    </Modal>
  );
}
