import { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useColumnVisibility } from '../../hooks/useColumnVisibility.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { saveBlob } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, stockMeta } from '../../lib/format.js';
import BookDetailModal from './BookDetailModal.jsx';
import BookFormModal from './BookFormModal.jsx';
import { booksApi } from './booksApi.js';
import ColumnToggle from './ColumnToggle.jsx';
import { BOOK_COLUMNS, COLUMN_STORAGE_KEY, SORT_OPTIONS } from './columns.js';
import ExportMenu from './ExportMenu.jsx';
import ImportModal from './ImportModal.jsx';
import ShortcutHelp from './ShortcutHelp.jsx';

const EMPTY_PAGE = { content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 };
const th = 'px-4 py-3 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase';
const iconButton = 'rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors disabled:opacity-40';

/** Nội dung 1 ô theo từng cột */
function renderCell(column, book) {
  switch (column.key) {
    case 'title':
      return (
        <div className="flex items-center gap-3">
          <div className="h-14 w-10 shrink-0 overflow-hidden rounded border border-slate-100 bg-slate-100">
            {book.image ? <img alt="" className="h-full w-full object-cover" src={book.image} loading="lazy" /> : null}
          </div>
          <div className="min-w-0">
            <p className="leading-tight font-bold text-slate-900">{book.title}</p>
            <p className="text-xs text-slate-500">{book.author || '—'}</p>
          </div>
        </div>
      );
    case 'category':
      return <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">{book.category || 'Chưa phân loại'}</span>;
    case 'price':
      return <span className="font-bold text-slate-900">{formatCurrency(book.price)}</span>;
    case 'stock':
      return <span className={`font-medium ${book.stock ? 'text-slate-900' : 'text-red-600'}`}>{book.stock ?? 0}</span>;
    case 'status': {
      const meta = stockMeta(book.stock);
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold whitespace-nowrap ${meta.wrap}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
          {meta.label}
        </span>
      );
    }
    case 'rating':
      return <span className="text-sm text-slate-700">★ {book.rating ?? 0}</span>;
    case 'description':
      return <p className="line-clamp-2 max-w-xs text-xs text-slate-500">{book.description || '—'}</p>;
    case 'id':
      return <span className="font-mono text-[10px] text-slate-400">{book.id}</span>;
    default:
      return null;
  }
}

const alignClass = (column) => (column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : '');

export default function BooksPage() {
  const toast = useToast();
  const searchRef = useRef(null);

  // ----- Bộ lọc + phân trang (phía server) -----
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('popular');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState(EMPTY_PAGE);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // ----- Chọn dòng -----
  const [selected, setSelected] = useState(() => new Set()); // các id đã tích chọn (giữ qua nhiều trang)
  const [activeIndex, setActiveIndex] = useState(-1); // dòng đang tô sáng (chọn bằng chuột hoặc ↑ ↓)

  // ----- Hộp thoại đang mở: create | edit | detail | import | help | confirmDelete -----
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);

  const { visible, visibleColumns, toggle, reset } = useColumnVisibility(COLUMN_STORAGE_KEY, BOOK_COLUMNS);

  const books = data.content;
  const activeBook = activeIndex >= 0 ? books[activeIndex] : undefined;
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Đổi từ khóa tìm kiếm -> quay về trang đầu
  useEffect(() => {
    setPage(0);
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    booksApi
      .list({ q: debouncedSearch, category, sort, page, size })
      .then((result) => {
        if (cancelled) return;
        // Xóa hết sách ở trang cuối -> lùi về trang trước
        if (result.content.length === 0 && page > 0) {
          setPage(page - 1);
          return;
        }
        setData(result);
        setActiveIndex(-1);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, category, sort, page, size, reloadKey]);

  useEffect(() => {
    booksApi.categories().then(setCategories).catch(() => setCategories([]));
  }, [reloadKey]);

  // ----- Chọn nhiều -----
  const allOnPageSelected = books.length > 0 && books.every((b) => selected.has(b.id));
  const someOnPageSelected = books.some((b) => selected.has(b.id));

  const toggleOne = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAllOnPage = () =>
    setSelected((current) => {
      const next = new Set(current);
      books.forEach((b) => (allOnPageSelected ? next.delete(b.id) : next.add(b.id)));
      return next;
    });

  const clearSelection = () => setSelected(new Set());

  /** Sách cần thao tác: các sách đã tích chọn; nếu không có thì dùng dòng đang tô sáng */
  const targetIds = () => (selected.size > 0 ? [...selected] : activeBook ? [activeBook.id] : []);

  // ----- Thao tác -----
  const openEdit = (book) => setDialog({ type: 'edit', book });

  const editTarget = () => {
    if (selected.size > 1) return toast.info('Mỗi lần chỉ sửa được 1 sách');
    const target = selected.size === 1 ? books.find((b) => selected.has(b.id)) : activeBook;
    if (!target) return toast.info('Hãy chọn 1 sách để sửa (bấm vào dòng hoặc dùng phím ↑ ↓)');
    return openEdit(target);
  };

  const askDelete = (ids) => {
    if (ids.length === 0) return toast.info('Hãy chọn sách cần xóa');
    return setDialog({ type: 'confirmDelete', ids });
  };

  const doDelete = async (ids) => {
    setBusy(true);
    try {
      if (ids.length === 1) await booksApi.remove(ids[0]);
      else await booksApi.bulkDelete(ids);
      toast.success(`Đã chuyển ${ids.length} sách vào thùng rác`);
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
      setDialog(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const doCopy = async (ids) => {
    if (ids.length === 0) return toast.info('Hãy chọn sách cần sao chép');
    setBusy(true);
    try {
      const copies = ids.length === 1 ? [await booksApi.copy(ids[0])] : await booksApi.bulkCopy(ids);
      toast.success(`Đã sao chép ${copies.length} sách (tồn kho bản sao = 0)`);
      setDialog(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const handleSaved = (book, isEdit) => {
    toast.success(isEdit ? `Đã cập nhật "${book.title}"` : `Đã thêm "${book.title}"`);
    setDialog(null);
    reload();
  };

  const handleExport = async (scope, format) => {
    try {
      const query = scope === 'selected' ? { format, ids: [...selected] } : { format, q: debouncedSearch, category };
      const { blob, fileName } = await booksApi.exportFile(query);
      saveBlob(blob, fileName);
      toast.success(`Đã xuất file ${fileName}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleImported = ({ created, updated }) => {
    toast.success(`Import thành công: thêm ${created}, cập nhật ${updated} sách`);
    setDialog(null);
    reload();
  };

  // ----- Phím tắt (xem bảng bằng phím ?) -----
  const pageActions = dialog
    ? {}
    : {
        create: () => setDialog({ type: 'create' }),
        edit: editTarget,
        delete: () => askDelete(targetIds()),
        copy: () => doCopy(targetIds()),
        prevPage: () => page > 0 && setPage(page - 1),
        nextPage: () => page + 1 < data.totalPages && setPage(page + 1),
        up: () => setActiveIndex((i) => (books.length ? Math.max((i < 0 ? books.length : i) - 1, 0) : -1)),
        down: () => setActiveIndex((i) => (books.length ? Math.min(i + 1, books.length - 1) : -1)),
        help: () => setDialog({ type: 'help' }),
      };

  useKeyboardShortcuts({
    ...pageActions,
    escape: () => {
      if (dialog) setDialog(null);
      else if (selected.size > 0) clearSelection();
      else setActiveIndex(-1);
    },
    search: () => {
      if (dialog) return false; // đang mở hộp thoại -> để trình duyệt xử lý Ctrl+F bình thường
      searchRef.current?.focus();
      searchRef.current?.select();
      return true;
    },
  });

  const selectClass = 'border-none bg-transparent text-sm font-medium text-slate-900 focus:outline-none';

  return (
    <>
      {/* ----- Tiêu đề + nút chính ----- */}
      <div className="mb-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="mb-2 text-xs font-medium tracking-widest text-slate-400 uppercase">Quản trị / Sách</p>
          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">Thư viện Sách</h2>
          <p className="mt-1 text-slate-500">Quản lý và cập nhật kho sách của hệ thống.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" title="Phím tắt (?)" className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:text-blue-600" onClick={() => setDialog({ type: 'help' })}>
            <MaterialIcon className="text-lg">keyboard</MaterialIcon>
            Phím tắt
          </button>
          <button type="button" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:text-blue-600" onClick={() => setDialog({ type: 'import' })}>
            <MaterialIcon className="text-lg">upload_file</MaterialIcon>
            Nhập file
          </button>
          <ExportMenu selectedCount={selected.size} onExport={handleExport} />
          <button type="button" title="Thêm sách (N)" className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 active:scale-95" onClick={() => setDialog({ type: 'create' })}>
            <MaterialIcon>add</MaterialIcon>
            Thêm sách mới
          </button>
        </div>
      </div>

      {/* ----- Bộ lọc ----- */}
      <section className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-white p-2 shadow-sm">
        <label className="flex min-w-64 flex-1 items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <MaterialIcon className="text-lg text-slate-400">search</MaterialIcon>
          <input
            ref={searchRef}
            type="search"
            aria-label="Tìm kiếm sách"
            placeholder="Tìm theo tên sách, tác giả... (Ctrl/⌘ + F)"
            className="w-full bg-transparent text-sm outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
          <span>Danh mục</span>
          <select aria-label="Lọc theo danh mục" className={selectClass} value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }}>
            <option value="">Tất cả</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
          <span>Sắp xếp</span>
          <select aria-label="Sắp xếp" className={selectClass} value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <ColumnToggle columns={BOOK_COLUMNS} visible={visible} onToggle={toggle} onReset={reset} />
        <button type="button" className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-500 hover:text-blue-600" onClick={reload}>
          <MaterialIcon className="text-lg">restart_alt</MaterialIcon>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </section>

      {/* ----- Thanh thao tác khi đã chọn nhiều sách ----- */}
      {selected.size > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2 text-sm">
          <span className="font-semibold text-blue-700">Đã chọn {selected.size} sách</span>
          <button type="button" className="flex items-center gap-1 font-medium text-slate-700 hover:text-blue-700" onClick={() => doCopy([...selected])} disabled={busy}>
            <MaterialIcon className="text-base">content_copy</MaterialIcon>Sao chép
          </button>
          <button type="button" className="flex items-center gap-1 font-medium text-red-600 hover:text-red-700" onClick={() => askDelete([...selected])}>
            <MaterialIcon className="text-base">delete</MaterialIcon>Xóa
          </button>
          <button type="button" className="ml-auto font-medium text-slate-500 hover:text-slate-900" onClick={clearSelection}>
            Bỏ chọn
          </button>
        </div>
      ) : null}

      {error ? <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

      {/* ----- Bảng sách ----- */}
      <div className="overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả sách trên trang"
                    checked={allOnPageSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someOnPageSelected && !allOnPageSelected;
                    }}
                    onChange={toggleAllOnPage}
                  />
                </th>
                {visibleColumns.map((column) => (
                  <th key={column.key} className={`${th} ${alignClass(column)}`}>
                    {column.label}
                  </th>
                ))}
                <th className={`${th} text-right`}>Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && books.length === 0 ? (
                <tr>
                  <td className="px-6 py-10 text-center text-sm text-slate-500" colSpan={visibleColumns.length + 2}>
                    Không tìm thấy sách phù hợp.
                  </td>
                </tr>
              ) : null}

              {books.map((book, index) => {
                const isActive = index === activeIndex;
                return (
                  <tr
                    key={book.id}
                    aria-selected={isActive}
                    className={`cursor-pointer transition-colors ${isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'}`}
                    onClick={() => setActiveIndex(index)}
                    onDoubleClick={() => setDialog({ type: 'detail', book })}
                  >
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Chọn ${book.title}`} checked={selected.has(book.id)} onChange={() => toggleOne(book.id)} />
                    </td>
                    {visibleColumns.map((column) => (
                      <td key={column.key} className={`px-4 py-3 ${alignClass(column)}`}>
                        {renderCell(column, book)}
                      </td>
                    ))}
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" title="Xem chi tiết" aria-label={`Xem ${book.title}`} className={`${iconButton} hover:bg-slate-50 hover:text-slate-900`} onClick={() => setDialog({ type: 'detail', book })}>
                          <MaterialIcon className="text-lg">visibility</MaterialIcon>
                        </button>
                        <button type="button" title="Sửa (E)" aria-label={`Sửa ${book.title}`} className={`${iconButton} hover:bg-blue-50 hover:text-blue-600`} onClick={() => openEdit(book)}>
                          <MaterialIcon className="text-lg">edit</MaterialIcon>
                        </button>
                        <button type="button" title="Sao chép (Ctrl/⌘ + D)" aria-label={`Sao chép ${book.title}`} disabled={busy} className={`${iconButton} hover:bg-blue-50 hover:text-blue-600`} onClick={() => doCopy([book.id])}>
                          <MaterialIcon className="text-lg">content_copy</MaterialIcon>
                        </button>
                        <button type="button" title="Xóa (Delete)" aria-label={`Xóa ${book.title}`} className={`${iconButton} hover:bg-red-50 hover:text-red-600`} onClick={() => askDelete([book.id])}>
                          <MaterialIcon className="text-lg">delete</MaterialIcon>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <Pagination
          page={data.page ?? page}
          size={size}
          totalElements={data.totalElements}
          totalPages={data.totalPages}
          onPageChange={setPage}
          onSizeChange={(s) => {
            setSize(s);
            setPage(0);
          }}
        />
      </div>

      {/* ----- Hộp thoại ----- */}
      {dialog?.type === 'create' || dialog?.type === 'edit' ? (
        <BookFormModal book={dialog.book} categories={categories} onClose={() => setDialog(null)} onSaved={handleSaved} />
      ) : null}
      {dialog?.type === 'detail' ? (
        <BookDetailModal book={dialog.book} onClose={() => setDialog(null)} onEdit={openEdit} onCopy={doCopy} onDelete={askDelete} />
      ) : null}
      {dialog?.type === 'import' ? <ImportModal onClose={() => setDialog(null)} onImported={handleImported} /> : null}
      {dialog?.type === 'help' ? <ShortcutHelp onClose={() => setDialog(null)} /> : null}
      {dialog?.type === 'confirmDelete' ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Xóa sách"
          confirmLabel={`Xóa ${dialog.ids.length} sách`}
          message={`Chuyển ${dialog.ids.length} sách vào Thùng rác? Bạn có thể khôi phục lại trong mục "Thùng rác".`}
          onConfirm={() => doDelete(dialog.ids)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
