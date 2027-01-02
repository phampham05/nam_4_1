#!/usr/bin/env bash
# Cho macOS (Chrome, Safari) tin CA gốc của dự án - chỉ trong keychain "login" của tài khoản bạn.
#   npm run https:trust      -> macOS hiện hộp thoại hỏi mật khẩu máy để đồng ý
#   npm run https:untrust    -> gỡ ra (nên gỡ khi không làm dự án nữa)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CA_CRT="$ROOT/certs/ca.crt"
KEYCHAIN="$HOME/Library/Keychains/login.keychain-db"

[ "$(uname)" = "Darwin" ] || { echo "❌ Lệnh này chỉ dành cho macOS"; exit 1; }
[ -f "$CA_CRT" ] || { echo "❌ Chưa có certs/ca.crt. Chạy: npm run https:certs"; exit 1; }

if [ "${1:-}" = "--remove" ]; then
  security remove-trusted-cert "$CA_CRT" 2>/dev/null || true
  while security delete-certificate -c "PP Bookstore Local CA" "$KEYCHAIN" >/dev/null 2>&1; do :; done
  echo "✅ Đã gỡ PP Bookstore Local CA khỏi Keychain"
  exit 0
fi

security add-trusted-cert -r trustRoot -p ssl -k "$KEYCHAIN" "$CA_CRT"
echo "✅ macOS đã tin PP Bookstore Local CA (chỉ dùng cho SSL). Khởi động lại Chrome rồi mở https://localhost:5173"
