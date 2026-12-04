import { useCallback, useEffect, useRef, useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { booksApi } from './booksApi.js';

const th = 'px-4 py-3 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase';

/** Thùng rác: sách đã xóa mềm, có thể khôi phục 1 hoặc nhiều sách */
export default function TrashPage() {
  const toast = useToast();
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
      <div className="mb-8">
        <p className="mb-2 text-xs font-medium tracking-widest text-slate-400 uppercase">Quản trị / Sách / Thùng rác</p>
        <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">Thùng rác</h2>
        <p className="mt-1 text-slate-500">Sách đã xóa không hiển thị cho khách hàng. Bạn có thể khôi phục bất cứ lúc nào.</p>
      </div>

      <section className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-white p-2 shadow-sm">
        <label className="flex min-w-64 flex-1 items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <MaterialIcon className="text-lg text-slate-400">search</MaterialIcon>
          <input ref={searchRef} type="search" aria-label="Tìm trong thùng rác" placeholder="Tìm theo tên sách, tác giả..." className="w-full bg-transparent text-sm outline-none" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button type="button" disabled={selected.size === 0 || busy} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40" onClick={() => restore([...selected])}>
          <MaterialIcon className="text-lg">restore_from_trash</MaterialIcon>
          Khôi phục {selected.size > 0 ? `(${selected.size})` : ''}
        </button>
      </section>

      {error ? <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50">
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Chọn tất cả" checked={allSelected} onChange={toggleAll} />
                </th>
                <th className={th}>Sách</th>
                <th className={`${th} text-right`}>Giá bán</th>
                <th className={th}>Thời điểm xóa</th>
                <th className={`${th} text-right`}>Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && books.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-slate-500">
                    Thùng rác trống.
                  </td>
                </tr>
              ) : null}
              {books.map((book) => (
                <tr key={book.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <input type="checkbox" aria-label={`Chọn ${book.title}`} checked={selected.has(book.id)} onChange={() => toggleOne(book.id)} />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900">{book.title}</p>
                    <p className="text-xs text-slate-500">{book.author || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(book.price)}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">{formatDateTime(book.deletedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" disabled={busy} aria-label={`Khôi phục ${book.title}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40" onClick={() => restore([book.id])}>
                      <MaterialIcon className="text-base">restore</MaterialIcon>
                      Khôi phục
                    </button>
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
      </div>
    </>
  );
}
