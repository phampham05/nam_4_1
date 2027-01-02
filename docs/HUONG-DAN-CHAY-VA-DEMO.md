# PP Bookstore: hướng dẫn chạy và kịch bản demo

Tài liệu dùng cho buổi demo / vấn đáp. Tất cả lệnh chạy ở **thư mục gốc `web-project`** trên macOS. Mỗi dòng lệnh chạy riêng.

## 1. Thành phần hệ thống

| Thành phần | Công nghệ | Địa chỉ |
|---|---|---|
| Web (khách + quản trị) | React 19 + Vite + Tailwind 4 | https://localhost:5173 (HTTPS cục bộ; chưa tạo chứng chỉ thì http) |
| API | Node.js (Express 5, JavaScript ES Modules) | http://127.0.0.1:8080 (chỉ nghe trên máy này, trình duyệt gọi qua `/api` của web), Swagger: http://localhost:8080/api/docs |
| Database | MySQL 8 trong Docker (`np-mysql`) | cổng 3307 |
| Blockchain | Anvil (Foundry) trong Docker (`np-chain`), chainId 31337 | http://127.0.0.1:8545 |
| Smart contract | `InvoiceRegistry` (hóa đơn điện tử), `OrderPayment` (thanh toán ETH, giữ tiền) | Solidity 0.8.24, Hardhat 2 |
| Ví | MetaMask trên Chrome | — |

Các trang chính:

| Trang | Ai dùng |
|---|---|
| `/` cửa hàng, `/login`, `/register`, `/cart`, `/checkout`, `/orders` | Khách hàng |
| `/admin/login`, `/admin/...` (đơn hàng, giao dịch ngân hàng, cài đặt...) | ADMIN / STAFF (phiên đăng nhập riêng) |
| `/verify` | Ai cũng dùng được, không cần đăng nhập |

## 2. Cài đặt lần đầu

**Cần có:**
- Node.js 22 qua nvm.
- Docker Desktop đang chạy.
- Chrome có cài MetaMask.

```bash
nvm install 22
nvm use                     # đọc file .nvmrc -> Node 22 (Hardhat không hỗ trợ Node 20)
nvm alias default 22        # Terminal mới mở cũng dùng Node 22
```

**Cấu hình** (file `.env` không bao giờ được commit):
```bash
cp .env.example .env                     # sửa MYSQL_ROOT_PASSWORD, DB_PASSWORD
cp apps/api/.env.example apps/api/.env
openssl rand -hex 64                     # dán kết quả vào JWT_SECRET trong apps/api/.env
```

**Cài thư viện:**
```bash
npm --prefix apps/api install
npm --prefix apps/web install
npm --prefix apps/chain install
```

**Database:**
```bash
npm run db:up
npm run db:check            # số bảng / số dòng phải khớp cột "mong_doi"
npm run db:migrate          # chạy migrations 001 -> 011
```

**Blockchain + contract** (chain lưu dữ liệu bền trong volume Docker, nên chỉ deploy 1 lần):
```bash
npm run chain:up
npm run chain:deploy           # in ra INVOICE_CONTRACT_ADDRESS=0x...
npm run chain:deploy:payment   # in ra PAYMENT_CONTRACT_ADDRESS=0x...
```
Dán 2 dòng địa chỉ in ra vào `apps/api/.env`.

**Webhook giả lập VietQR** (tùy chọn): tạo secret bằng `openssl rand -hex 32`, rồi điền vào `SEPAY_WEBHOOK_SECRET` trong `apps/api/.env`.

**HTTPS cục bộ** (làm 1 lần, cần mật khẩu máy Mac):
```bash
npm run https:certs     # tạo CA gốc riêng + chứng chỉ localhost trong certs/ (không commit)
npm run https:trust     # cho macOS / Chrome tin CA đó (hộp thoại hỏi mật khẩu máy)
```
Trong `apps/api/.env`: `PUBLIC_VERIFY_URL=https://localhost:5173`, thêm `https://localhost:5173` vào `CORS_ORIGINS`. Thoát hẳn Chrome (Cmd+Q) rồi mở lại.

**MetaMask:**
1. Thêm mạng thủ công:
   - Tên mạng: `Anvil local`
   - RPC: `http://127.0.0.1:8545`
   - Chain ID: `31337`
   - Ký hiệu: `ETH`
2. Nhập tài khoản bằng khóa riêng của **ví test số 1 của Anvil** (khóa công khai trong tài liệu Anvil, có sẵn 10.000 ETH giả):
   ```
   0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
   ```
   Địa chỉ ví: `0x70997970C51812dc3A010C7d01b50e0d17dc79C8`.
3. **Không** dùng ví số 0 (`0xf39F…2266`) làm ví khách. Ví đó là ví cửa hàng: chủ 2 contract và là ví ký báo giá.

## 3. Mỗi lần chạy

Mở Docker Desktop, sau đó:
```bash
npm run db:up
npm run chain:up
npm run dev:api        # Terminal 1
npm run dev:web        # Terminal 2 -> mở https://localhost:5173
npm run https:check    # (tùy chọn) kiểm tra TLS, header bảo mật, cookie Secure
```

**Tài khoản demo:**

| Vai trò | Email | Mật khẩu | Đăng nhập tại |
|---|---|---|---|
| Khách hàng | `a@gmail.com` | `123456` | `/login` |
| Quản trị | `admin@admin.com` | `12345678` | `/admin/login` |

Khách và quản trị dùng 2 phiên riêng, nên mở 2 tab trong cùng 1 trình duyệt được.

**Xác thực 2 lớp (2FA):**
- Tài khoản **ADMIN bắt buộc** 2FA. Lần đầu đăng nhập `/admin/login`: quét mã QR bằng Google Authenticator trên điện thoại, nhập mã 6 số, lưu 10 mã dự phòng. Các lần sau: mật khẩu + mã 6 số.
- STAFF và khách tự bật / tắt: khách ở trang **Tài khoản**, nhân viên ở **Hệ thống → Bảo mật tài khoản**.
- Mất điện thoại: dùng 1 mã dự phòng ở bước nhập mã. Hết mã dự phòng: `npm run mfa:reset -- admin@admin.com` (gỡ 2FA, lần đăng nhập sau cài lại).

**Lưu ý:** sửa `apps/api/.env` thì phải dừng `dev:api` (Ctrl+C) và chạy lại.

**Sao lưu mã hóa (DB + ảnh upload):**
```bash
npm run backup                                   # nhập mật khẩu (≥ 12 ký tự) 2 lần -> backups/backup-YYYYMMDD-HHMMSS.enc
npm run backup:verify                            # liệt kê các bản sao lưu
npm run backup:verify -- backup-20270102-110000.enc   # kiểm tra mật khẩu + toàn vẹn, không thay đổi gì
npm run backup:restore -- backup-20270102-110000.enc  # khôi phục (dừng dev:api trước, phải gõ YES)
```
- File `.enc` mã hóa AES-256-GCM, khóa sinh từ mật khẩu bằng scrypt. Mật khẩu không lưu ở đâu: **mất mật khẩu thì không khôi phục được**.
- Chỉ giữ 7 bản mới nhất (`BACKUP_KEEP`). Trước khi khôi phục, hệ thống tự tạo thêm bản `...-truoc-khoi-phuc.enc` để quay lại được; bản này không tự xóa.
- Thư mục `backups/` không được commit lên GitHub. Muốn an toàn hơn thì chép file `.enc` sang USB / ổ khác.

## 4. Kiểm thử tự động

```bash
npm run test:chain     # 32 passing: InvoiceRegistry 15 + OrderPayment 17 (Hardhat, chain trong bộ nhớ)
npm run test:api       # 113 unit + 112 integration + 60 security (Vitest + Supertest, cần MySQL đang chạy)
npm run test:security  # chỉ bộ test tấn công, xem docs/KIEM-THU-BAO-MAT.md
npm run test:web       # 94 test (Vitest + Testing Library)
```
Test API dùng chain giả lập, không ghi dữ liệu rác lên chain Anvil.

## 5. Kịch bản demo (khoảng 15 phút)

**Chuẩn bị:**
- Tab 1: khách đăng nhập tại `/login`.
- Tab 2: quản trị đăng nhập tại `/admin/login`.
- MetaMask: mạng **Anvil local**, tài khoản ví test số 1.

### Bước 1: Smart contract và kiểm thử
1. Mở `apps/chain/contracts/InvoiceRegistry.sol` và `OrderPayment.sol`, giới thiệu ngắn hai contract.
2. Chạy `npm run test:chain`, chỉ vào các ca kiểm thử bảo mật:
   - chữ ký giả hoặc chữ ký "biến dạng";
   - báo giá quá hạn;
   - trả sai số tiền;
   - người lạ gọi hàm của chủ shop;
   - không rút được tiền đang giữ.

### Bước 2: Thanh toán ETH qua MetaMask (luồng chính của môn Blockchain)
1. **Tab khách:** thêm sách vào giỏ → Đặt hàng → chọn **Ví MetaMask (ETH)**.
2. Ở trang đơn: bấm **Kết nối MetaMask**, chọn ví test số 1. Web hiện số ETH theo tỉ giá demo trong Cài đặt (1 ETH = 1.000.000.000 đ).
   - Giải thích: server **ký báo giá bằng ECDSA (secp256k1, chuẩn EIP-191)**. Báo giá gắn với chain, contract, mã đơn, ví khách, số wei và hạn 15 phút.
3. Bấm **Thanh toán bằng MetaMask**, rồi **Xác nhận** trong MetaMask. Contract tự kiểm chữ ký bằng `ecrecover`, kiểm số tiền và hạn báo giá, rồi giữ tiền.
4. Vài giây sau đơn tự chuyển sang **Đã thanh toán + Đã xác nhận**; khung "Thanh toán ETH" hiện **Contract đang giữ tiền** và mã giao dịch.
   - Giải thích: API **tự đọc trạng thái trên contract**, không tin dữ liệu trình duyệt gửi lên.
5. Xem giao dịch trên chain (copy mã giao dịch từ trang đơn):
   ```bash
   docker exec np-chain cast receipt <mã giao dịch> --rpc-url http://127.0.0.1:8545
   ```

### Bước 3: Hoàn thành đơn → hóa đơn lên blockchain + giải ngân
1. **Tab quản trị:** Đơn hàng → mở đơn vừa trả → **Đang giao** → **Hoàn thành**.
2. Khi đơn chuyển sang Hoàn thành, hệ thống:
   - tạo **PDF hóa đơn bản chốt** (có mã QR xác thực);
   - ghi **SHA-256 của PDF** lên `InvoiceRegistry`, xem ở khung Blockchain trong chi tiết đơn;
   - gọi `releasePayment` để giải ngân tiền ETH cho shop. Khung Thanh toán ETH chuyển sang "Đã giải ngân cho shop".
3. Đọc trực tiếp trên contract (thay `DH-XXXXXXXX` bằng mã đơn, `<PAYMENT_CONTRACT_ADDRESS>` lấy trong `apps/api/.env`):
   ```bash
   KEY=$(docker exec np-chain cast keccak "DH-XXXXXXXX")
   docker exec np-chain cast call <PAYMENT_CONTRACT_ADDRESS> "getPayment(bytes32)(uint8,address,uint256,uint64)" $KEY --rpc-url http://127.0.0.1:8545
   ```
   Số đầu tiên là trạng thái: 1 = đang giữ, 2 = đã giải ngân, 3 = đã hoàn tiền.

### Bước 4: Xác thực hóa đơn công khai (blockchain + AI)
1. **Tab khách:** mở đơn → **Tải hóa đơn PDF**.
2. Mở `/verify` (không cần đăng nhập), kéo file PDF vào:
   - File gốc → **Hóa đơn hợp lệ**. Trình duyệt tự tính SHA-256 rồi so với mã băm trên chain.
   - Sửa bất kỳ chữ nào trong PDF rồi kiểm lại → **File không khớp với bản gốc**.
   - Chụp ảnh hóa đơn rồi tải ảnh lên → **AI OCR** (Tesseract, chạy ngay trong trình duyệt) đọc **mã đơn + tổng tiền** trên ảnh và đối chiếu với dữ liệu trên blockchain.
   - Quét mã QR trên hóa đơn bằng điện thoại → mở đúng trang xác thực của đơn. Điện thoại phải truy cập được web.

### Bước 5: Hủy đơn / thu hồi → hoàn tiền on-chain
1. Đặt 1 đơn ETH mới và trả tiền như bước 2. Ở tab khách bấm **Hủy đơn hàng**. Contract gọi `refundPayment`, ETH về đúng ví khách; đơn chuyển "Đã hoàn tiền", có mã giao dịch hoàn tiền.
2. (Chỉ ADMIN) Mở đơn đã Hoàn thành ở bước 3 → **Thu hồi hóa đơn** kèm lý do:
   - InvoiceRegistry ghi thêm giao dịch thu hồi (dữ liệu cũ không bị xóa);
   - kiểm lại PDF ở `/verify` → **Đúng file gốc nhưng hóa đơn đã bị thu hồi**;
   - tiền ETH được hoàn từ số dư đã giải ngân của shop.

### Bước 6 (tùy chọn): Chuyển khoản VietQR tự xác nhận (giả lập)
1. Đặt đơn **Chuyển khoản**, ghi lại mã đơn và tổng tiền.
2. Chạy:
   ```bash
   npm run sepay:simulate -- DH-XXXXXXXX <tổng tiền>
   ```
   Script ký HMAC-SHA256 giống hệt webhook của SePay. Kết quả `MATCHED`: đơn tự chuyển Đã thanh toán + Đã xác nhận.
3. Thử sai số tiền → `AMOUNT_MISMATCH`, đơn giữ nguyên. Xem ở **Quản trị → Giao dịch ngân hàng**.

## 6. Xử lý sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Hardhat báo `You are currently using Node.js v20` | `nvm use 22` (hoặc `nvm alias default 22`) |
| Sửa `.env` mà không thấy tác dụng | Dừng `npm run dev:api` (Ctrl+C) rồi chạy lại |
| Lỗi 1501 "Blockchain is not configured" | Thiếu `INVOICE_CONTRACT_ADDRESS` / `CHAIN_PRIVATE_KEY` trong `apps/api/.env` |
| Lỗi 1701 "ETH payment is not configured" | Thiếu `PAYMENT_CONTRACT_ADDRESS`, hoặc chưa khởi động lại API |
| `sepay:simulate` trả HTTP 503 | API chưa có `SEPAY_WEBHOOK_SECRET`: điền vào `.env` rồi khởi động lại API |
| MetaMask hiện 0,00 US$ | Bình thường: ETH trên chain cục bộ không có giá. Xem số ETH ở mục Token |
| Mở `http://127.0.0.1:8545` thấy "Connection header did not include 'upgrade'" | Bình thường: Anvil chỉ nhận JSON-RPC (POST), chain vẫn chạy tốt |
| Đã xóa chain (`docker compose down -v`) | Deploy lại 2 contract, cập nhật 2 địa chỉ trong `.env`. Hóa đơn và thanh toán cũ trên chain không còn. Trong MetaMask: Cài đặt → Nâng cao → Xóa dữ liệu hoạt động |
| Mã 2FA đúng trên điện thoại mà vẫn báo sai (1801) | Đồng hồ điện thoại hoặc máy tính bị lệch: bật "Đặt giờ tự động" trên cả 2 máy. Mỗi mã chỉ dùng 1 lần, đợi mã mới |
| Báo "nhập sai mã quá 5 lần" (1803) | Đợi 15 phút rồi thử lại |
| ADMIN mất điện thoại và hết mã dự phòng | `npm run mfa:reset -- <email>`, đăng nhập lại và cài 2FA mới |
| Chrome báo "Kết nối của bạn không phải là kết nối riêng tư" | Chưa chạy `npm run https:trust`, hoặc chưa thoát hẳn Chrome (Cmd+Q) sau khi trust |
| Mở `http://localhost:5173` báo lỗi / trang trắng | Web đã chuyển sang HTTPS: mở `https://localhost:5173` |
| `npm run tunnel:api` (VietQR) không tới được API | API chỉ nghe 127.0.0.1. Tạm đặt `HOST=0.0.0.0` trong `apps/api/.env` khi demo webhook, xong đổi lại |
| Muốn chạy web bằng http như cũ | `HTTPS=0 npm run dev:web` |
| `npm run backup` báo "Container np-mysql chưa chạy" | `npm run db:up` rồi chạy lại |
| `backup:verify` / `backup:restore` báo "Sai mật khẩu hoặc file sao lưu đã bị sửa / hỏng" | Nhập đúng mật khẩu lúc tạo bản đó; nếu vẫn lỗi thì file đã hỏng, dùng bản khác |
| Giải ngân / hoàn tiền ETH báo lỗi trong chi tiết đơn | Bật lại chain (`npm run chain:up`), rồi bấm **Đồng bộ với contract** trong chi tiết đơn |

## 7. Ghi chú trung thực cho báo cáo

- Blockchain là **chain Anvil chạy trên máy (chainId 31337)**. ETH là tiền test, không có giá trị. Ví test số 0 và số 1 dùng khóa công khai trong tài liệu Anvil/Hardhat.
- **Tỉ giá 1 ETH = 1.000.000.000 đ là tỉ giá demo** (sửa được ở trang Cài đặt), không phải tỉ giá thị trường.
- Thanh toán VietQR **được giả lập** bằng script ký đúng chuẩn webhook của SePay. Code nhận webhook SePay thật đã có, nhưng chưa nối với tài khoản ngân hàng thật.
- Hardhat đã có cấu hình sẵn cho mạng thử nghiệm Sepolia, nhưng đồ án không deploy lên Sepolia (cần ETH testnet).
