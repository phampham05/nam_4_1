import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { errorMessage } from '../../lib/errors.js';
import { booksApi } from './booksApi.js';

const ACTION_BADGE = {
  create: { label: 'Thêm mới', tone: 'green' },
  update: { label: 'Cập nhật', tone: 'blue' },
  error: { label: 'Lỗi', tone: 'red' },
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
  const summary = preview
    ? [
        { label: 'Tổng', value: preview.total, className: 'bg-slate-50 text-slate-700' },
        { label: 'Thêm mới', value: preview.toCreate, className: 'bg-emerald-50 text-emerald-700' },
        { label: 'Cập nhật', value: preview.toUpdate, className: 'bg-blue-50 text-blue-700' },
        { label: 'Lỗi', value: preview.invalid, className: 'bg-red-50 text-red-700' },
      ]
    : [];

  return (
    <Modal
      title="Nhập sách từ file"
      description="Hỗ trợ Excel (.xlsx), JSON và XML · tối đa 5MB, 2.000 dòng"
      icon="upload_file"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button variant="primary" icon="cloud_upload" disabled={!preview || preview.invalid > 0 || busy} onClick={handleCommit}>
            {busy && preview ? 'Đang lưu...' : `Lưu ${preview ? preview.valid : 0} dòng`}
          </Button>
        </>
      }
    >
      <label className="flex cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-5 transition hover:border-blue-400 hover:bg-blue-50/40">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 shadow-xs ring-1 ring-slate-200">
          <MaterialIcon className={busy && !preview ? 'animate-spin' : ''}>{busy && !preview ? 'progress_activity' : 'upload_file'}</MaterialIcon>
        </span>
        <div className="text-sm">
          <p className="font-semibold text-slate-800">{file ? file.name : 'Bấm để chọn file .xlsx, .json hoặc .xml'}</p>
          <p className="mt-0.5 text-slate-500">
            Mẹo: dùng "Xuất file" để lấy file mẫu đúng cột. Dòng có <code className="rounded bg-slate-200/60 px-1">id</code> sẽ cập nhật sách đó, dòng không có id sẽ thêm sách mới.
          </p>
        </div>
        <input type="file" accept=".xlsx,.json,.xml" className="hidden" aria-label="Chọn file import" onChange={handleFile} />
      </label>

      {error ? (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
          <MaterialIcon className="text-[18px]">error</MaterialIcon>
          {error}
        </p>
      ) : null}

      {preview ? (
        <div className="mt-5">
          <div className="mb-4 grid grid-cols-4 gap-3">
            {summary.map((s) => (
              <div key={s.label} className={`rounded-xl px-4 py-3 ${s.className}`}>
                <p className="text-xs font-medium opacity-80">{s.label}</p>
                <p className="text-xl font-bold" aria-hidden="true">
                  {s.value}
                </p>
                {/* Dòng chữ ẩn cho trình đọc màn hình: "Lỗi: 1" */}
                <span className="sr-only">{`${s.label}: ${s.value}`}</span>
              </div>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {preview.invalid > 0 ? (
              <p className="flex items-center gap-1.5 text-sm text-red-600">
                <MaterialIcon className="text-[18px]">warning</MaterialIcon>
                File còn {preview.invalid} dòng lỗi. Hãy sửa file rồi chọn lại, hệ thống chỉ lưu khi không còn lỗi.
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-emerald-600">
                <MaterialIcon className="text-[18px]">check_circle</MaterialIcon>
                Tất cả các dòng hợp lệ, sẵn sàng lưu.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
              Chỉ hiện dòng lỗi
            </label>
          </div>

          <div className="thin-scroll max-h-80 overflow-auto rounded-xl ring-1 ring-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Dòng</th>
                  <th className="px-4 py-2.5">Kết quả</th>
                  <th className="px-4 py-2.5">Tên sách</th>
                  <th className="px-4 py-2.5">Giá</th>
                  <th className="px-4 py-2.5">Lỗi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const badge = ACTION_BADGE[row.errors.length ? 'error' : row.action];
                  return (
                    <tr key={row.row} className={row.errors.length ? 'bg-red-50/30' : ''}>
                      <td className="px-4 py-2 text-slate-500">{row.row}</td>
                      <td className="px-4 py-2">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">{String(row.data?.title ?? '')}</td>
                      <td className="px-4 py-2 text-slate-600">{String(row.data?.price ?? '')}</td>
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
