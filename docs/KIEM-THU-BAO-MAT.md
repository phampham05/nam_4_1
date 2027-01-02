# Bộ kiểm thử tấn công (Giai đoạn 6E)

Mỗi test **đóng vai kẻ tấn công**: gửi request độc hại vào API thật (MySQL thật) rồi kiểm tra hệ thống chặn đúng.

```bash
npm run test:security       # chỉ chạy bộ tấn công (API + web)
npm run test:api            # toàn bộ test API (unit + integration + security)
```

Tài khoản test đều có đuôi `@it-test.local`, tự xóa sau khi chạy. Không đụng dữ liệu demo.

| Nhóm tấn công (OWASP Top 10 2021) | File test | Kịch bản chính | Cơ chế phòng thủ |
|---|---|---|---|
| **A03 Injection**: SQL Injection | `apps/api/tests/security/injection.test.js` | `' OR '1'='1`, `UNION SELECT`, `DROP TABLE` vào ô đăng nhập, ô tìm kiếm, thể loại, mã sách, sắp xếp, họ tên | Câu SQL có tham số `?` (mysql2), ORDER BY theo danh sách trắng, escape `%` `_` của LIKE, zod kiểm tra kiểu |
| **A01 Broken Access Control**: IDOR, leo thang đặc quyền | `access-control.test.js` | Đổi mã đơn / mã món giỏ hàng trên URL để xem, hủy, tải hóa đơn của người khác; khách gọi API quản trị; đăng ký kèm `roles: ["ADMIN"]` | Truy vấn luôn lọc theo `userId` trong token; RBAC `authorize()`; trả 404 thay vì 403 (không lộ đơn có tồn tại); zod bỏ trường lạ |
| **A07 Authentication Failures**: JWT, phiên | `jwt.test.js` | `alg: none`; sửa payload thành ROLE_ADMIN; tự ký bằng khóa đoán; hạ xuống HS256; token hết hạn / sai issuer; dùng token sau khi đăng xuất; dùng lại refresh token đã bị đánh cắp | Chỉ nhận HS512 + đúng issuer + còn hạn; danh sách token đã đăng xuất; refresh token xoay vòng, phát hiện dùng lại thì thu hồi cả chuỗi |
| **CSRF / CORS** | `csrf-cors.test.js` | Trang evil.com gửi request thay đổi dữ liệu bằng cookie của nạn nhân; đọc `/auth/refresh` chéo trang | API chỉ nhận access token ở header Authorization; cookie refresh HttpOnly + SameSite=Strict + Path=/auth; CORS danh sách trắng |
| **A07 Brute force** + **A02 lưu mật khẩu** | `brute-force.test.js` | Thử mật khẩu liên tục; dò email đã đăng ký; đọc hash trong DB / API | Giới hạn tần suất theo IP (429); lỗi giống nhau cho sai mật khẩu / không có email; bcrypt có salt; chính sách mật khẩu mạnh; 2FA khóa 15 phút sau 5 lần sai (`mfa.test.js`) |
| **A05 Security Misconfiguration**, **A04**, **XSS lưu trữ** | `headers-input.test.js` | Đọc `.env` bằng `../`; upload file HTML đổi đuôi `.png`; tên file `../../evil.png`; body 1,2 MB; JSON hỏng; `__proto__`; họ tên chứa `<script>` | helmet, ẩn X-Powered-By; express.static chặn `..` và file ẩn; kiểm tra magic bytes, tên file ngẫu nhiên; giới hạn body 1 MB; lỗi không lộ stack trace |
| **A03 XSS** ở giao diện | `apps/web/tests/security/xss.test.jsx` | Tên sách, mô tả, đánh giá chứa `<script>`, `<img onerror>`, `<svg onload>`, `<iframe>` | React tự escape; cấm `dangerouslySetInnerHTML` / `eval`; CSP bản build không có `unsafe-inline` / `unsafe-eval`, `frame-ancestors 'none'` |

Các biện pháp đã có ở giai đoạn trước, có test riêng:
- 2FA TOTP: `mfa.test.js`
- Cookie Secure sau HTTPS: `https-cookie.test.js`
- Chữ ký webhook HMAC: `payments.test.js`
- Báo giá ETH ký ECDSA, chống chữ ký low-s: `apps/chain`
- Sao lưu mã hóa: `tests/unit/backup.test.js`
- HTTPS: `npm run https:check`, `npm run https:demo`
