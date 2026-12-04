import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import { errorMessage } from '../../lib/errors.js';
import { booksApi } from './booksApi.js';

const EMPTY = { title: '', author: '', category: '', price: '', stock: '0', rating: '0', image: '', description: '' };

const toForm = (book) =>
  book
    ? {
        title: book.title ?? '',
        author: book.author ?? '',
        category: book.category ?? '',
        price: String(book.price ?? ''),
        stock: String(book.stock ?? 0),
        rating: String(book.rating ?? 0),
        image: book.image ?? '',
        description: book.description ?? '',
      }
    : EMPTY;

/** Chuỗi rỗng -> null (để backend lưu NULL thay vì chuỗi rỗng) */
const blankToNull = (value) => (value.trim() === '' ? null : value.trim());

/** Hộp thoại thêm / sửa sách (dùng chung) */
export default function BookFormModal({ book, categories = [], onClose, onSaved }) {
  const isEdit = Boolean(book);
  const [form, setForm] = useState(() => toForm(book));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const { url } = await booksApi.uploadImage(file);
      setForm((current) => ({ ...current, image: url }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      title: form.title.trim(),
      author: blankToNull(form.author),
      category: blankToNull(form.category),
      price: Number(form.price),
      stock: Number(form.stock || 0),
      rating: Number(form.rating || 0),
      image: blankToNull(form.image),
      description: blankToNull(form.description),
    };
    try {
      const saved = isEdit ? await booksApi.update(book.id, payload) : await booksApi.create(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border-none bg-slate-100 px-4 py-2.5 text-slate-900 outline-none placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500/20';
  const labelClass = 'mb-1.5 block px-1 text-xs font-semibold text-slate-500';

  return (
    <Modal title={isEdit ? 'Cập nhật sách' : 'Thêm sách mới'} size="lg" onClose={onClose}>
      <form className="flex flex-col gap-6 md:flex-row" onSubmit={handleSubmit}>
        <div className="md:w-1/3">
          <span className={labelClass}>Ảnh bìa</span>
          <label className="flex aspect-[3/4] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-4 hover:border-blue-300 hover:bg-blue-50/40">
            {form.image ? (
              <img alt="Ảnh bìa" className="h-full w-full rounded-lg object-cover" src={form.image} />
            ) : (
              <>
                <MaterialIcon className="text-4xl text-slate-400">add_photo_alternate</MaterialIcon>
                <span className="text-center text-sm text-slate-600">{uploading ? 'Đang tải ảnh...' : 'Bấm để tải ảnh bìa'}</span>
                <span className="text-xs text-slate-400">JPG, PNG, WEBP - tối đa 2MB</span>
              </>
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Tải ảnh bìa" onChange={handleUpload} />
          </label>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
          <label className="md:col-span-2">
            <span className={labelClass}>Tên sách *</span>
            <input className={inputClass} required maxLength={255} autoFocus value={form.title} onChange={update('title')} />
          </label>
          <label>
            <span className={labelClass}>Tác giả</span>
            <input className={inputClass} maxLength={255} value={form.author} onChange={update('author')} />
          </label>
          <label>
            <span className={labelClass}>Danh mục</span>
            <input className={inputClass} maxLength={255} list="book-categories" value={form.category} onChange={update('category')} />
            <datalist id="book-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            <span className={labelClass}>Giá bán (₫) *</span>
            <input className={inputClass} type="number" min="0" step="1000" required value={form.price} onChange={update('price')} />
          </label>
          <label>
            <span className={labelClass}>Tồn kho</span>
            <input className={inputClass} type="number" min="0" step="1" value={form.stock} onChange={update('stock')} />
          </label>
          <label>
            <span className={labelClass}>Đánh giá (0–5)</span>
            <input className={inputClass} type="number" min="0" max="5" step="0.1" value={form.rating} onChange={update('rating')} />
          </label>
          <label>
            <span className={labelClass}>Link ảnh</span>
            <input className={inputClass} type="url" placeholder="https://..." maxLength={255} value={form.image} onChange={update('image')} />
          </label>
          <label className="md:col-span-2">
            <span className={labelClass}>Mô tả</span>
            <textarea className={`${inputClass} min-h-24`} maxLength={5000} value={form.description} onChange={update('description')} />
          </label>

          {error ? (
            <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 md:col-span-2">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 md:col-span-2">
            <button type="button" className="px-4 py-2 text-sm font-semibold text-slate-500 hover:text-slate-900" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" disabled={saving || uploading} className="flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              <MaterialIcon className="text-base">save</MaterialIcon>
              {saving ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
