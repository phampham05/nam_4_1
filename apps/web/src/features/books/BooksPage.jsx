import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button, { IconButton } from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { selectClass } from '../../components/ui/styles.js';
import { useColumnVisibility } from '../../hooks/useColumnVisibility.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { saveBlob } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCompactCurrency, formatCurrency, stockMeta } from '../../lib/format.js';
import BookDetailModal from './BookDetailModal.jsx';
import BookFormModal from './BookFormModal.jsx';
import { booksApi } from './booksApi.js';
import ColumnToggle from './ColumnToggle.jsx';
import { BOOK_COLUMNS, COLUMN_STORAGE_KEY, SORT_OPTIONS } from './columns.js';
import ExportMenu from './ExportMenu.jsx';
import ImportModal from './ImportModal.jsx';
import ShortcutHelp from './ShortcutHelp.jsx';

const EMPTY_PAGE = { content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 };
const DEFAULT_SORT = 'popular';

/** Nội dung 1 ô theo từng cột */
function renderCell(column, book) {
  switch (column.key) {
    case 'title':
      return (
        <div className="flex items-center gap-3">
          <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-slate-100 shadow-xs ring-1 ring-slate-200">
            {book.image ? (
              <img alt="" className="h-full w-full object-cover" src={book.image} loading="lazy" />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-300">
                <MaterialIcon className="text-[18px]">menu_book</MaterialIcon>
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="max-w-[260px] truncate font-semibold text-slate-900" title={book.title}>{book.title}</p>
            <p className="max-w-[260px] truncate text-xs text-slate-500">{book.author || 'Chưa rõ tác giả'}</p>
          </div>
        </div>
      );
    case 'category':
      return (
        <span className="block max-w-[180px] truncate" title={book.category || ''}>
          <Badge tone="slate">{book.category || 'Chưa phân loại'}</Badge>
        </span>
      );
    case 'price':
      return <span className="font-semibold text-slate-900 whitespace-nowrap tabular-nums">{formatCurrency(book.price)}</span>;
    case 'stock':
      return <span className={`font-medium tabular-nums ${book.stock ? 'text-slate-700' : 'text-red-600'}`}>{book.stock ?? 0}</span>;
    case 'status': {
      const meta = stockMeta(book.stock);
      return (
        <Badge tone={meta.tone} dot>
          {meta.label}
        </Badge>
      );
    }
    case 'rating':
      return (
        <span className="inline-flex items-center gap-1 text-sm text-slate-700">
          <MaterialIcon fill className="text-[16px] text-amber-400">
            star
          </MaterialIcon>
          {book.rating ?? 0}
        </span>
      );
    case 'description':
      return <p className="line-clamp-2 max-w-xs text-xs text-slate-500">{book.description || '—'}</p>;
    case 'id':
      return <span className="font-mono text-[11px] text-slate-400">{book.id}</span>;
    default:
      return null;
  }
}

const alignClass = (column) => (column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : '');

function SkeletonRows({ columns, count = 5 }) {
  return Array.from({ length: count }, (_, i) => (
    <tr key={i}>
      <td className="px-3 py-4">
        <div className="h-4 w-4 animate-pulse rounded bg-slate-100" />
      </td>
      {columns.map((c) => (
        <td key={c.key} className="px-3 py-4">
          <div className={`h-4 animate-pulse rounded bg-slate-100 ${c.key === 'title' ? 'w-48' : 'w-16'}`} />
        </td>
      ))}
      <td className="px-3 py-4" />
    </tr>
  ));
}

export default function BooksPage() {
  const toast = useToast();
  const searchRef = useRef(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  // ----- Bộ lọc + phân trang (phía server) -----
  const [search, setSearch] = useState(urlQuery);
  const debouncedSearch = useDebouncedValue(search.trim());
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState(EMPTY_PAGE);
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refreshingRef = useRef(false); // true khi người dùng bấm "Làm mới"

  // ----- Chọn dòng -----
  const [selected, setSelected] = useState(() => new Set()); // các id đã tích chọn (giữ qua nhiều trang)
  const [activeIndex, setActiveIndex] = useState(-1); // dòng đang tô sáng (chọn bằng chuột hoặc ↑ ↓)

  // ----- Hộp thoại đang mở: create | edit | detail | import | help | confirmDelete -----
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);

  const { visible, visibleColumns, toggle, reset } = useColumnVisibility(COLUMN_STORAGE_KEY, BOOK_COLUMNS);

  const books = data.content;
  const activeBook = activeIndex >= 0 ? books[activeIndex] : undefined;
  const hasFilters = search.trim() !== '' || category !== '' || sort !== DEFAULT_SORT;
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Tìm nhanh từ thanh trên cùng (đổi ?q= trên URL) -> cập nhật ô tìm kiếm
  useEffect(() => {
    setSearch(urlQuery);
  }, [urlQuery]);

  // Đổi từ khóa -> quay về trang đầu và ghi từ khóa lên URL (F5 vẫn giữ kết quả tìm)
  useEffect(() => {
    setPage(0);
    if (debouncedSearch !== urlQuery) {
      setSearchParams(debouncedSearch ? { q: debouncedSearch } : {}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        if (refreshingRef.current) {
          refreshingRef.current = false;
          toast.success(`Đã cập nhật danh sách (${result.totalElements} sách)`);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        refreshingRef.current = false;
        setError(errorMessage(err));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, category, sort, page, size, reloadKey, toast]);

  // Thống kê + danh mục: tải lại mỗi khi dữ liệu thay đổi
  useEffect(() => {
    booksApi.stats().then(setStats).catch(() => setStats(null));
    booksApi.categories().then(setCategories).catch(() => setCategories([]));
  }, [reloadKey]);

  const handleRefresh = () => {
    refreshingRef.current = true;
    reload();
  };

  const clearFilters = () => {
    setSearch('');
    setCategory('');
    setSort(DEFAULT_SORT);
    setPage(0);
  };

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

  const statsLoading = stats === null;

  return (
    <>
      <PageHeader
        title="Thư viện sách"
        description="Quản lý, tìm kiếm và cập nhật kho sách của cửa hàng."
        actions={
          <>
            <Button variant="ghost" icon="keyboard" title="Xem phím tắt (?)" onClick={() => setDialog({ type: 'help' })}>
              Phím tắt
            </Button>
            <Button icon="upload_file" onClick={() => setDialog({ type: 'import' })}>
              Nhập file
            </Button>
            <ExportMenu selectedCount={selected.size} onExport={handleExport} />
            <Button variant="primary" icon="add" title="Thêm sách (N)" onClick={() => setDialog({ type: 'create' })}>
              Thêm sách mới
            </Button>
          </>
        }
      />

      {/* ----- Thẻ thống kê ----- */}
      <div className="mb-6 grid grid-cols-4 gap-4">
        <StatCard icon="menu_book" tone="blue" label="Tổng đầu sách" loading={statsLoading} value={stats?.totalBooks} hint={stats ? `${stats.deletedBooks} sách trong thùng rác` : null} />
        <StatCard icon="production_quantity_limits" tone="amber" label="Sắp hết hàng" loading={statsLoading} value={stats?.lowStock} hint="Còn từ 1 đến 9 cuốn" />
        <StatCard icon="remove_shopping_cart" tone="red" label="Hết hàng" loading={statsLoading} value={stats?.outOfStock} hint="Cần nhập thêm" />
        <StatCard icon="payments" tone="green" label="Giá trị tồn kho" loading={statsLoading} value={formatCompactCurrency(stats?.inventoryValue)} hint={stats ? `${stats.totalStock.toLocaleString('vi-VN')} cuốn trong kho` : null} />
      </div>

      <Card className="overflow-hidden">
        {/* ----- Thanh công cụ ----- */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              ref={searchRef}
              type="search"
              aria-label="Tìm kiếm sách"
              placeholder="Tìm theo tên sách, tác giả..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd className="rounded border border-slate-200 bg-white px-1.5 font-sans text-[10px] text-slate-400">⌘F</kbd>
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <select aria-label="Lọc theo danh mục" className={`${selectClass} w-52 truncate`} value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }}>
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select aria-label="Sắp xếp" className={`${selectClass} w-40`} value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {hasFilters ? (
              <Button variant="ghost" icon="filter_alt_off" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : null}
            <span className="mx-1 h-6 w-px bg-slate-200" />
            <ColumnToggle columns={BOOK_COLUMNS} visible={visible} onToggle={toggle} onReset={reset} />
            <Button icon="refresh" iconClassName={loading ? 'animate-spin' : ''} title="Tải lại danh sách" disabled={loading} onClick={handleRefresh}>
              Làm mới
            </Button>
          </div>
        </div>

        {/* ----- Thanh thao tác khi đã chọn nhiều sách ----- */}
        {selected.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-blue-100 bg-blue-50/70 px-4 py-2.5">
            <span className="mr-2 flex items-center gap-2 text-sm font-semibold text-blue-700">
              <MaterialIcon className="text-[18px]">check_box</MaterialIcon>
              Đã chọn {selected.size} sách
            </span>
            <Button size="sm" icon="content_copy" disabled={busy} onClick={() => doCopy([...selected])}>
              Sao chép
            </Button>
            <Button size="sm" variant="danger-ghost" icon="delete" onClick={() => askDelete([...selected])}>
              Xóa
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={clearSelection}>
              Bỏ chọn
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="m-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}

        {/* ----- Bảng sách ----- */}
        <div className="thin-scroll overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50/80">
              <tr className="border-b border-slate-100">
                <th className="w-12 px-3 py-3">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-blue-600"
                    aria-label="Chọn tất cả sách trên trang"
                    checked={allOnPageSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someOnPageSelected && !allOnPageSelected;
                    }}
                    onChange={toggleAllOnPage}
                  />
                </th>
                {visibleColumns.map((column) => (
                  <th key={column.key} className={`px-3 py-3 text-xs font-semibold whitespace-nowrap text-slate-500 ${alignClass(column)}`}>
                    {column.label}
                  </th>
                ))}
                <th className="sticky right-0 bg-slate-50 px-3 py-3 text-right text-xs font-semibold text-slate-500 shadow-[inset_1px_0_0_0_#f1f5f9]">Thao tác</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 transition-opacity ${loading && books.length > 0 ? 'opacity-60' : ''}`}>
              {loading && books.length === 0 ? <SkeletonRows columns={visibleColumns} /> : null}

              {!loading && books.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 2}>
                    <EmptyState
                      icon="search_off"
                      title="Không tìm thấy sách phù hợp"
                      description={hasFilters ? 'Thử đổi từ khóa hoặc xóa bộ lọc.' : 'Kho sách đang trống, hãy thêm cuốn sách đầu tiên.'}
                      action={
                        hasFilters ? (
                          <Button icon="filter_alt_off" onClick={clearFilters}>
                            Xóa bộ lọc
                          </Button>
                        ) : (
                          <Button variant="primary" icon="add" onClick={() => setDialog({ type: 'create' })}>
                            Thêm sách mới
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : null}

              {books.map((book, index) => {
                const isActive = index === activeIndex;
                const isChecked = selected.has(book.id);
                return (
                  <tr
                    key={book.id}
                    aria-selected={isActive}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-blue-50 shadow-[inset_3px_0_0_0_#2563eb]' : isChecked ? 'bg-[#f5f8ff]' : 'bg-white hover:bg-slate-50'}`}
                    onClick={() => setActiveIndex(index)}
                    onDoubleClick={() => setDialog({ type: 'detail', book })}
                  >
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label={`Chọn ${book.title}`} checked={isChecked} onChange={() => toggleOne(book.id)} />
                    </td>
                    {visibleColumns.map((column) => (
                      <td key={column.key} className={`px-3 py-3 ${alignClass(column)}`}>
                        {renderCell(column, book)}
                      </td>
                    ))}
                    <td className="sticky right-0 bg-inherit px-3 py-3 shadow-[inset_1px_0_0_0_#f1f5f9]" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-0.5 opacity-70 transition group-hover:opacity-100">
                        <IconButton icon="visibility" label={`Xem ${book.title}`} onClick={() => setDialog({ type: 'detail', book })} />
                        <IconButton icon="edit" tone="blue" label={`Sửa ${book.title}`} onClick={() => openEdit(book)} />
                        <IconButton icon="content_copy" tone="blue" label={`Sao chép ${book.title}`} disabled={busy} onClick={() => doCopy([book.id])} />
                        <IconButton icon="delete" tone="red" label={`Xóa ${book.title}`} onClick={() => askDelete([book.id])} />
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
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Mẹo: bấm vào 1 dòng rồi dùng phím <kbd className="font-sans font-semibold">E</kbd> để sửa, <kbd className="font-sans font-semibold">⌫</kbd> để xóa · nhấp đúp để xem chi tiết · nhấn <kbd className="font-sans font-semibold">?</kbd> để xem tất cả phím tắt.
      </p>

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
          message={`Chuyển ${dialog.ids.length} sách vào Thùng rác? Khách hàng sẽ không thấy các sách này nữa, bạn có thể khôi phục lại bất cứ lúc nào.`}
          onConfirm={() => doDelete(dialog.ids)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
