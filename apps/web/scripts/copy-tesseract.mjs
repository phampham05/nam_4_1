/**
 * Tự host mã chạy của Tesseract.js (OCR) thay vì tải từ CDN bên ngoài (Giai đoạn 6 - web an toàn).
 * Chép từ node_modules vào public/tesseract/ (thư mục này KHÔNG đưa lên git, tạo lại mỗi lần chạy):
 *   - worker.min.js            : Web Worker chạy OCR
 *   - core/tesseract-core*.js  : lõi Tesseract biên dịch sang WebAssembly
 * Chỉ "mô hình ngôn ngữ" tiếng Việt (dữ liệu, không phải mã chạy) vẫn tải từ cdn.jsdelivr.net.
 * Tự chạy trước `npm run dev` / `npm run build` và sau `npm install`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'tesseract');

const findPackage = (name) =>
  [path.join(root, 'node_modules', name), path.join(root, 'node_modules', 'tesseract.js', 'node_modules', name), path.join(root, '..', '..', 'node_modules', name)].find(
    (dir) => fs.existsSync(path.join(dir, 'package.json')),
  );

const tesseractDir = findPackage('tesseract.js');
const coreDir = findPackage('tesseract.js-core');
if (!tesseractDir || !coreDir) {
  console.warn('[copy-tesseract] Chưa cài tesseract.js (chạy npm install) -> bỏ qua, OCR sẽ không chạy được.');
  process.exit(0);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'core'), { recursive: true });
fs.copyFileSync(path.join(tesseractDir, 'dist', 'worker.min.js'), path.join(outDir, 'worker.min.js'));

const coreFiles = fs.readdirSync(coreDir).filter((file) => /^tesseract-core.*\.(wasm\.js|wasm|js)$/.test(file));
for (const file of coreFiles) fs.copyFileSync(path.join(coreDir, file), path.join(outDir, 'core', file));

const version = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
console.log(`[copy-tesseract] tesseract.js ${version(tesseractDir)} + core ${version(coreDir)}: ${coreFiles.length + 1} file -> public/tesseract/`);
