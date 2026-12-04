/**
 * Các cột của bảng sách. Người dùng có thể ẩn/hiện (trừ cột alwaysVisible).
 * defaultVisible: false -> mặc định ẩn.
 */
export const BOOK_COLUMNS = [
  { key: 'title', label: 'Sách', alwaysVisible: true },
  { key: 'category', label: 'Danh mục' },
  { key: 'price', label: 'Giá bán', align: 'right' },
  { key: 'stock', label: 'Tồn kho', align: 'center' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'rating', label: 'Đánh giá', align: 'center', defaultVisible: false },
  { key: 'description', label: 'Mô tả', defaultVisible: false },
  { key: 'id', label: 'Mã sách', defaultVisible: false },
];

export const COLUMN_STORAGE_KEY = 'np.admin.books.columns';

export const SORT_OPTIONS = [
  { value: 'popular', label: 'Phổ biến' },
  { value: 'title_asc', label: 'Tên A → Z' },
  { value: 'title_desc', label: 'Tên Z → A' },
  { value: 'price_asc', label: 'Giá tăng dần' },
  { value: 'price_desc', label: 'Giá giảm dần' },
  { value: 'rating', label: 'Đánh giá cao' },
];
