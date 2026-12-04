import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import { errorMessage } from '../../lib/errors.js';
import { booksApi } from './booksApi.js';

const ACTION_BADGE = {
  create: { label: 'Thêm mới', className: 'bg-green-50 text-green-700 border-green-100' },
  update: { label: 'Cập nhật', className: 'bg-blue-50 text-blue-700 border-blue-100' },
  error: { label: 'Lỗi', className: 'bg-red-50 text-red-700 border-red-100' },
};

/**
 * Import 2 bước:
 *  1. Chọn file -> server kiểm tra từng dòng (xem trước, CHƯA lưu)
 *  2. Không còn dòng lỗi -> bấm "Lưu" để ghi vào database
 */
export default function ImportModal({ onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (event) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    setFile(selected);
    setPreview(null);
    setError('');
    setBusy(true);
    try {
      setPreview(await booksApi.importPreview(selected));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    setBusy(true);
    setError('');
    try {
      onImported(await booksApi.importCommit(file));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const rows = (preview?.rows ?? []).filter((row) => !onlyErrors || row.errors.length > 0);

  return (
    <Modal
      title="Nhập sách từ file"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="px-4 py-2 text-sm font-semibold text-slate-500 hover:text-slate-900" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            disabled={!preview || preview.invalid > 0 || busy}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            onClick={handleCommit}
          >
            <MaterialIcon className="text-base">upload</MaterialIcon>
            {busy && preview ? 'Đang lưu...' : `Lưu ${preview ? preview.valid : 0} dòng`}
          </button>
        </>
      }
    >
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-4 hover:border-blue-300">
        <MaterialIcon className="text-3xl text-slate-400">upload_file</MaterialIcon>
        <div className="text-sm">
          <p className="font-semibold text-slate-800">{file ? file.name : 'Chọn file .xlsx, .json hoặc .xml'}</p>
          <p className="text-slate-500">
            Mẹo: dùng "Xuất file" để lấy file mẫu đúng cột. Dòng có <code>id</code> sẽ cập nhật sách đó, dòng không có <code>id</code> sẽ thêm sách mới.
          </p>
        </div>
        <input type="file" accept=".xlsx,.json,.xml" className="hidden" aria-label="Chọn file import" onChange={handleFile} />
      </label>

      {busy && !preview ? <p className="mt-4 text-sm text-slate-500">Đang kiểm tra file...</p> : null}
      {error ? <p role="alert" className="mt-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

      {preview ? (
        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold">Tổng: {preview.total}</span>
            <span className="rounded-full bg-green-50 px-3 py-1 font-semibold text-green-700">Thêm mới: {preview.toCreate}</span>
            <span className="rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-700">Cập nhật: {preview.toUpdate}</span>
            <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">Lỗi: {preview.invalid}</span>
            <label className="ml-auto flex items-center gap-2 text-slate-600">
              <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
              Chỉ hiện dòng lỗi
            </label>
          </div>
          {preview.invalid > 0 ? (
            <p className="mb-3 text-sm text-red-600">File còn {preview.invalid} dòng lỗi. Hãy sửa file rồi chọn lại, hệ thống chỉ lưu khi không còn lỗi.</p>
          ) : null}

          <div className="max-h-96 overflow-auto rounded-lg border border-slate-100">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-2">Dòng</th>
                  <th className="px-4 py-2">Kết quả</th>
                  <th className="px-4 py-2">Tên sách</th>
                  <th className="px-4 py-2">Giá</th>
                  <th className="px-4 py-2">Lỗi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const badge = ACTION_BADGE[row.errors.length ? 'error' : row.action];
                  return (
                    <tr key={row.row}>
                      <td className="px-4 py-2 text-slate-500">{row.row}</td>
                      <td className="px-4 py-2">
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${badge.className}`}>{badge.label}</span>
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">{String(row.data?.title ?? '')}</td>
                      <td className="px-4 py-2">{String(row.data?.price ?? '')}</td>
                      <td className="px-4 py-2 text-red-600">{row.errors.join('; ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
