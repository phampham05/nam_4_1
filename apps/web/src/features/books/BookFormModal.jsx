import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { booksApi } from './booksApi.js';

const EMPTY = { title: '', author: '', category: '', price: '', stock: '0', image: '', description: '' };

const toForm = (book) =>
  book
    ? {
        title: book.title ?? '',
        author: book.author ?? '',
        category: book.category ?? '',
        price: String(book.price ?? ''),
        stock: String(book.stock ?? 0),
        image: book.image ?? '',
        description: book.description ?? '',
      }
    : EMPTY;

/** Chuỗi rỗng -> null (để backend lưu NULL thay vì chuỗi rỗng) */
const blankToNull = (value) => (value.trim() === '' ? null : value.trim());

function Section({ title, children }) {
  return (
    <fieldset className="grid grid-cols-2 gap-4">
      <legend className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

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

  const [writing, setWriting] = useState(false);
  const suggestDescription = async () => {
    setWriting(true);
    setError('');
    try {
      const { text } = await api.post('/ai/book-description', { title: form.title, author: form.author, category: form.category });
      setForm((current) => ({ ...current, description: text }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWriting(false);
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

  return (
    <Modal
      title={isEdit ? 'Cập nhật sách' : 'Thêm sách mới'}
      description={isEdit ? book.title : 'Điền thông tin sách, các trường có dấu * là bắt buộc'}
      icon={isEdit ? 'edit_note' : 'add_circle'}
      size="lg"
      onClose={onClose}
    >
      <form id="book-form" className="flex gap-6" onSubmit={handleSubmit}>
        {/* Ảnh bìa */}
        <div className="w-56 shrink-0">
          <span className={labelClass}>Ảnh bìa</span>
          <label className="group relative flex aspect-[3/4] w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-4 text-center transition hover:border-blue-400 hover:bg-blue-50/40">
            {form.image ? (
              <>
                <img alt="Ảnh bìa" className="absolute inset-0 h-full w-full object-cover" src={form.image} />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/70 to-transparent px-3 py-3 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
                  Bấm để đổi ảnh
                </span>
              </>
            ) : (
              <>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-blue-600 shadow-xs ring-1 ring-slate-200">
                  <MaterialIcon className={uploading ? 'animate-spin' : ''}>{uploading ? 'progress_activity' : 'add_photo_alternate'}</MaterialIcon>
                </span>
                <span className="text-sm font-medium text-slate-700">{uploading ? 'Đang tải ảnh...' : 'Tải ảnh bìa lên'}</span>
                <span className="text-xs text-slate-400">JPG, PNG, WEBP · tối đa 2MB</span>
              </>
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Tải ảnh bìa" onChange={handleUpload} />
          </label>
          <label className="mt-3 block">
            <span className={labelClass}>Hoặc dán link ảnh</span>
            <input className={inputClass} type="url" placeholder="https://..." maxLength={255} value={form.image} onChange={update('image')} />
          </label>
        </div>

        <div className="flex flex-1 flex-col gap-6">
          <Section title="Thông tin cơ bản">
            <label className="col-span-2">
              <span className={labelClass}>Tên sách *</span>
              <input className={inputClass} required maxLength={255} autoFocus placeholder="Ví dụ: Đắc Nhân Tâm" value={form.title} onChange={update('title')} />
            </label>
            <label>
              <span className={labelClass}>Tác giả</span>
              <input className={inputClass} maxLength={255} value={form.author} onChange={update('author')} />
            </label>
            <label>
              <span className={labelClass}>Danh mục</span>
              <input className={inputClass} maxLength={255} list="book-categories" placeholder="Chọn hoặc nhập mới" value={form.category} onChange={update('category')} />
              <datalist id="book-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          </Section>

          <Section title="Giá & tồn kho">
            <label>
              <span className={labelClass}>Giá bán (₫) *</span>
              <input className={inputClass} type="number" min="0" step="1000" required value={form.price} onChange={update('price')} />
            </label>
            <label>
              <span className={labelClass}>Tồn kho</span>
              <input className={inputClass} type="number" min="0" step="1" value={form.stock} onChange={update('stock')} />
            </label>
          </Section>

          <label>
            <span className={labelClass}>Mô tả</span>
            <textarea className={`${inputClass} min-h-28`} maxLength={5000} placeholder="Giới thiệu ngắn về nội dung sách" value={form.description} onChange={update('description')} />
          </label>
          <Button size="sm" disabled={writing || !form.title.trim()} onClick={suggestDescription}>{writing ? 'Đang viết...' : 'AI viết mô tả'}</Button>

          {error ? (
            <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
              <MaterialIcon className="text-[18px]">error</MaterialIcon>
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button variant="secondary" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" icon="save" disabled={saving || uploading}>
              {saving ? 'Đang lưu...' : 'Lưu'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
