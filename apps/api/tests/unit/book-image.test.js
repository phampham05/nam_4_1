import { describe, expect, it } from 'vitest';
import { detectImageType } from '../../src/modules/books/book-image.service.js';

describe('Nhận dạng ảnh bằng magic bytes (unit)', () => {
  it('Nhận đúng PNG / JPG / WEBP', () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    expect(detectImageType(png)).toBe('png');
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpg');
    expect(detectImageType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary'))).toBe('webp');
  });

  it('File văn bản / script đổi đuôi thành .png -> không được chấp nhận', () => {
    expect(detectImageType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(detectImageType(Buffer.from('abc'))).toBeNull();
  });
});
