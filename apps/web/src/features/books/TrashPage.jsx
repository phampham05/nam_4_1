import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { booksApi } from './booksApi.js';

/** Thùng rác: sách đã xóa mềm, có thể khôi phục 1 hoặc nhiều sách */
export default function TrashPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ content: [], totalElements: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const books = data.content;
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    booksApi
      .trash({ q: debouncedSearch, page, size })
      .then((result) => {
        if (cancelled) return;
        if (result.content.length === 0 && page > 0) {
          setPage(page - 1);
          return;
        }
        setData(result);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, page, size, reloadKey]);

  const allSelected = books.length > 0 && books.every((b) => selected.has(b.id));

  const toggleOne = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      books.forEach((b) => (allSelected ? next.delete(b.id) : next.add(b.id)));
      return next;
    });

  const restore = async (ids) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      if (ids.length === 1) await booksApi.restore(ids[0]);
      else await booksApi.bulkRestore(ids);
      toast.success(`Đã khôi phục ${ids.length} sách`);
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  useKeyboardShortcuts({
    search: () => {
      searchRef.current?.focus();
      return true;
    },
    escape: () => setSelected(new Set()),
    prevPage: () => page > 0 && setPage(page - 1),
    nextPage: () => page + 1 < data.totalPages && setPage(page + 1),
  });

  return (
    <>
      <PageHeader
        title="Thùng rác"
        description="Sách đã xóa không hiển thị cho khách hàng. Bạn có thể khôi phục bất cứ lúc nào."
        actions={
          <Button icon="arrow_back" onClick={() => navigate('/admin/books')}>
            Về danh sách sách
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input ref={searchRef} type="search" aria-label="Tìm trong thùng rác" placeholder="Tìm theo tên sách, tác giả..." className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <Button variant="primary" icon="restore_from_trash" disabled={selected.size === 0 || busy} onClick={() => restore([...selected])}>
            Khôi phục {selected.size > 0 ? `(${selected.size})` : ''}
          </Button>
        </div>

        {error ? (
          <p role="alert" className="m-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50/80">
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                <th className="w-12 px-4 py-3">
                  <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label="Chọn tất cả" checked={allSelected} onChange={toggleAll} />
                </th>
                <th className="px-4 py-3">Sách</th>
                <th className="px-4 py-3 text-right">Giá bán</th>
                <th className="px-4 py-3">Thời điểm xóa</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
              {!loading && books.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon="delete_sweep" title="Thùng rác trống" description="Sách bị xóa sẽ xuất hiện ở đây để bạn có thể khôi phục." />
                  </td>
                </tr>
              ) : null}
              {books.map((book) => (
                <tr key={book.id} className={selected.has(book.id) ? 'bg-blue-50/30' : 'hover:bg-slate-50'}>
                  <td className="px-4 py-3">
                    <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label={`Chọn ${book.title}`} checked={selected.has(book.id)} onChange={() => toggleOne(book.id)} />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{book.title}</p>
                    <p className="text-xs text-slate-500">{book.author || 'Chưa rõ tác giả'}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">{formatCurrency(book.price)}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDateTime(book.deletedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" icon="restore" disabled={busy} aria-label={`Khôi phục ${book.title}`} onClick={() => restore([book.id])}>
                      Khôi phục
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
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
    </>
  );
}
