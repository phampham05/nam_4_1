/** Sao đánh giá dạng chữ: 4.5 -> ★★★★☆ (làm tròn) */
export const starsText = (rating) => {
  const full = Math.round(Number(rating) || 0);
  return '★★★★★'.slice(0, full) + '☆☆☆☆☆'.slice(0, 5 - full);
};
