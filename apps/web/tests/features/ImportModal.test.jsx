import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { booksApi } from '../../src/features/books/booksApi.js';
import ImportModal from '../../src/features/books/ImportModal.jsx';

vi.mock('../../src/features/books/booksApi.js', () => ({
  booksApi: { importPreview: vi.fn(), importCommit: vi.fn() },
}));

describe('Hộp thoại import', () => {
  it('Xem trước có dòng lỗi -> hiện chi tiết lỗi và KHÔNG cho lưu', async () => {
    booksApi.importPreview.mockResolvedValue({
      total: 2,
      valid: 1,
      invalid: 1,
      toCreate: 1,
      toUpdate: 0,
      rows: [
        { row: 1, action: 'create', data: { title: 'Sách mới', price: 10000 }, errors: [] },
        { row: 2, action: null, data: { title: 'Sách lỗi', price: -1 }, errors: ['price: Price must be greater than or equal to 0'] },
      ],
    });

    render(<ImportModal onClose={() => {}} onImported={() => {}} />);
    const file = new File(['[]'], 'books.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Chọn file import'), { target: { files: [file] } });

    expect(await screen.findByText('Lỗi: 1')).toBeInTheDocument();
    expect(screen.getByText('price: Price must be greater than or equal to 0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lưu 1 dòng/ })).toBeDisabled();
    expect(booksApi.importCommit).not.toHaveBeenCalled();
  });
});
