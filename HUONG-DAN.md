# Gói 6B: Xác thực 2 lớp (2FA) bằng Google Authenticator

Gói này cũng có luôn phần **7E** bị thiếu trong commit `ab95da4 "7D + 7E"`:
`docs/HUONG-DAN-CHAY-VA-DEMO.md`, `.nvmrc` = 22, link trong README.

## 1. Áp gói

```bash
cd ~/Desktop/Book/web-project
git status                      # phải sạch (đã commit hết)
ZIP=$(ls -t ~/Downloads/gd6b*.zip | head -1)
rm -rf /tmp/gd6b && unzip -o "$ZIP" -d /tmp/gd6b
git apply --index /tmp/gd6b/thay-doi.patch
nvm use                         # đọc .nvmrc -> Node 22
```

## 2. Thêm khóa mã hóa 2FA vào `apps/api/.env`

Làm bước này **trước khi** cài 2FA cho tài khoản nào:

```bash
echo "MFA_ENCRYPTION_KEY=$(openssl rand -hex 32)" >> apps/api/.env
echo "MFA_ISSUER=PP Bookstore" >> apps/api/.env
```

- Khóa này chỉ nằm trên máy bạn, không gửi cho ai.
- Bỏ trống thì server tự sinh khóa từ `JWT_SECRET`.
- Đổi khóa sau khi đã cài 2FA thì mọi tài khoản phải cài lại. Nếu lỡ đổi: `npm run mfa:reset -- <email>`.

## 3. Database và khởi động lại API

```bash
npm run db:up
npm run db:migrate              # chạy 011_mfa_totp.sql (2 bảng mới: user_mfa, mfa_recovery_code)
npm run dev:api                 # dừng bản đang chạy (Ctrl+C) rồi chạy lại
```

## 4. Kiểm thử tự động

```bash
npm run test:api
npm run test:web
```

Số test mong đợi:
- API: **104 unit + 109 integration**
- Web: **91**

Test chỉ tạo tài khoản `@it-test.local` (bị xóa sau khi chạy), **không** bật 2FA cho `admin@admin.com`.

Nếu có test lỗi, gửi tôi nguyên phần log lỗi.

## 5. Thử trên giao diện

Cài **Google Authenticator** trên điện thoại.

**ADMIN (bắt buộc):**
1. Vào `http://localhost:5173/admin/login`, đăng nhập `admin@admin.com` / `12345678`.
2. Màn hình **Cài xác thực 2 lớp** hiện mã QR. Trong ứng dụng: dấu **+** → **Quét mã QR**.
3. Nhập mã 6 số → **Xác nhận và bật**.
4. Lưu 10 mã dự phòng (Sao chép hoặc Tải file .txt) → **Đã lưu, vào trang quản trị**.
5. Đăng xuất, đăng nhập lại: lần này chỉ cần mật khẩu + mã 6 số.
6. Thử **Mất điện thoại? Dùng mã dự phòng**: nhập 1 mã đã lưu. Mã đó không dùng lại được.
7. Menu **Hệ thống → Bảo mật tài khoản**: xem số mã dự phòng còn lại, tạo lại mã. ADMIN không có nút tắt.

**Khách (`a@gmail.com`, tùy chọn):** trang **Tài khoản** → thẻ **Xác thực 2 lớp** → **Bật xác thực 2 lớp**. Tắt thì cần mật khẩu + mã.

**Thử chống dò mã:** nhập sai mã 5 lần liên tiếp → báo khóa 15 phút (lỗi 1803).

**Mất điện thoại và hết mã dự phòng:**

```bash
npm run mfa:reset -- admin@admin.com
```

## 6. Commit và push

```bash
git add -A
git commit -m "6B: 2FA TOTP (Google Authenticator) + 7E huong dan demo"
git push PP main
```

## Thay đổi chính

| Phần | Nội dung |
|---|---|
| Thuật toán | Tự cài TOTP theo RFC 6238 (HMAC-SHA1, 6 số, 30 giây) bằng `node:crypto`, không thêm thư viện. Có test theo bộ giá trị mẫu của RFC 4226 / RFC 6238. |
| Lưu trữ | Khóa bí mật mã hóa **AES-256-GCM**. 10 mã dự phòng chỉ lưu **HMAC-SHA256**. |
| Đăng nhập | Đúng mật khẩu chưa cấp token/cookie, chỉ trả "vé" `mfaToken`: sống 5 phút, khóa ký riêng, không dùng được như access token. Vé của khu khách không dùng được ở khu quản trị. |
| Chống tấn công | Mã đã dùng không dùng lại được (chống replay). Sai 5 lần → khóa 15 phút. Vẫn giữ rate limit theo IP. |
| ADMIN | Bắt buộc ở mọi đường đăng nhập, kể cả `/auth/token` trên Swagger. Phiên cũ của ADMIN chưa cài 2FA bị từ chối khi gia hạn (1808). |
| STAFF / khách | Tự bật / tắt. Tắt cần mật khẩu + mã. |
| Sửa lỗ hổng cũ | Trường `twoFactorEnabled` của bản Java trước đây tự sửa được qua `PUT /users/me` mà không kiểm tra gì. Nay server bỏ qua trường này; cột trong DB do server tự cập nhật. |
| Mã lỗi mới | 1801–1808 (xem Swagger, nhóm "2FA (TOTP)") |
