#!/usr/bin/env bash
# HTTPS cục bộ (Giai đoạn 6D): tự làm 1 "CA gốc" riêng cho máy mình rồi ký chứng chỉ cho localhost.
#   npm run https:certs            # tạo CA (nếu chưa có) + chứng chỉ localhost (cấp lại mỗi lần chạy)
#   npm run https:certs -- --new-ca # bỏ CA cũ, tạo CA mới (nhớ chạy lại npm run https:trust)
#
# An toàn:
# - CA có nameConstraints: CHỈ ký được cho localhost / 127.0.0.0/8 / ::1. Lỡ lộ ca.key cũng
#   không giả mạo được google.com hay ngân hàng trên máy này.
# - Khóa riêng (ca.key, localhost.key) quyền 600, thư mục certs/ quyền 700, không đưa lên GitHub.
# - Chứng chỉ localhost 397 ngày (giới hạn của Apple/Chrome là 398), khóa EC P-256, chỉ dùng cho serverAuth.
# Chạy được với cả LibreSSL có sẵn trên macOS và OpenSSL 3.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$ROOT/certs"
CA_KEY="$DIR/ca.key"
CA_CRT="$DIR/ca.crt"
KEY="$DIR/localhost.key"
CRT="$DIR/localhost.crt"

command -v openssl >/dev/null || { echo "❌ Không tìm thấy openssl"; exit 1; }
umask 077
mkdir -p "$DIR"
chmod 700 "$DIR"

if [ "${1:-}" = "--new-ca" ]; then
  rm -f "$CA_KEY" "$CA_CRT" "$DIR/ca.srl"
fi

if [ ! -f "$CA_KEY" ] || [ ! -f "$CA_CRT" ]; then
  echo "🔐 Tạo CA gốc: PP Bookstore Local CA (10 năm)"
  cat > "$DIR/ca.cnf" <<'CNF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = v3_ca

[dn]
CN = PP Bookstore Local CA
O = PP Bookstore (dev)

[v3_ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;DNS:localhost, permitted;IP:127.0.0.0/255.0.0.0, permitted;IP:0:0:0:0:0:0:0:1/FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF
CNF
  openssl ecparam -name prime256v1 -genkey -noout -out "$CA_KEY"
  openssl req -x509 -new -key "$CA_KEY" -sha256 -days 3650 -config "$DIR/ca.cnf" -out "$CA_CRT"
  rm -f "$DIR/ca.srl"
fi

echo "📜 Cấp chứng chỉ cho localhost, 127.0.0.1, ::1 (397 ngày)"
cat > "$DIR/localhost.cnf" <<'CNF'
[req]
distinguished_name = dn
prompt = no

[dn]
CN = localhost
O = PP Bookstore (dev)

[v3_leaf]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1, IP:0:0:0:0:0:0:0:1
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid, issuer
CNF
openssl ecparam -name prime256v1 -genkey -noout -out "$KEY"
openssl req -new -key "$KEY" -config "$DIR/localhost.cnf" -out "$DIR/localhost.csr"
openssl x509 -req -in "$DIR/localhost.csr" -CA "$CA_CRT" -CAkey "$CA_KEY" -CAserial "$DIR/ca.srl" -CAcreateserial \
  -sha256 -days 397 -extfile "$DIR/localhost.cnf" -extensions v3_leaf -out "$CRT" 2>/dev/null
rm -f "$DIR/localhost.csr"
chmod 600 "$CA_KEY" "$KEY"
chmod 644 "$CA_CRT" "$CRT"

openssl verify -CAfile "$CA_CRT" "$CRT" >/dev/null
echo "✅ Xong. Các file trong certs/:"
echo "   ca.crt         CA gốc (đưa vào Keychain: npm run https:trust)"
echo "   ca.key         khóa CA - GIỮ BÍ MẬT"
echo "   localhost.crt  chứng chỉ của web https://localhost:5173"
echo "   localhost.key  khóa của chứng chỉ - GIỮ BÍ MẬT"
openssl x509 -in "$CRT" -noout -subject -issuer -enddate
