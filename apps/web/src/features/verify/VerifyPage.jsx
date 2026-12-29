import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import HashValue from '../../components/ui/HashValue.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { sha256OfFile } from './fileHash.js';
import { recognizeInvoiceImage } from './invoiceOcr.js';
import { verifyApi } from './verifyApi.js';

const CODE_PATTERN = /^DH-[0-9A-F]{8}$/;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const normalizeCode = (value) => value.trim().toUpperCase();

const TONES = {
  green: { box: 'bg-emerald-50 ring-emerald-200 text-emerald-900', icon: 'text-emerald-600' },
  red: { box: 'bg-red-50 ring-red-200 text-red-900', icon: 'text-red-600' },
  amber: { box: 'bg-amber-50 ring-amber-200 text-amber-900', icon: 'text-amber-600' },
  slate: { box: 'bg-slate-50 ring-slate-200 text-slate-800', icon: 'text-slate-500' },
};

/** Kết quả tra cứu theo mã đơn (đọc từ blockchain) */
const LOOKUP_VERDICT = {
  ISSUED: { tone: 'green', icon: 'verified', title: 'Hóa đơn đã được ghi trên blockchain', text: 'Tải file PDF hóa đơn lên bên dưới để kiểm tra file có đúng bản gốc hay không.' },
  REVOKED: { tone: 'red', icon: 'block', title: 'Hóa đơn đã bị thu hồi', text: 'Cửa hàng đã ghi giao dịch thu hồi hóa đơn này lên blockchain.' },
  PENDING: { tone: 'amber', icon: 'schedule', title: 'Hóa đơn chưa được ghi lên blockchain', text: 'Cửa hàng đã tạo hóa đơn nhưng chưa ghi lên blockchain. Vui lòng kiểm tra lại sau.' },
  NOT_FOUND: { tone: 'red', icon: 'search_off', title: 'Không tìm thấy hóa đơn trên blockchain', text: 'Không có hóa đơn nào được cửa hàng ghi lên blockchain với mã đơn này.' },
};

/** Kết quả kiểm tra file PDF (so mã băm SHA-256) */
const FILE_VERDICT = {
  VALID: { tone: 'green', icon: 'verified_user', title: 'Hóa đơn hợp lệ', text: 'File trùng khớp từng byte với bản gốc mà cửa hàng đã ghi lên blockchain, chưa bị chỉnh sửa.' },
  HASH_MISMATCH: { tone: 'red', icon: 'gpp_bad', title: 'File không khớp với bản gốc', text: 'File đã bị chỉnh sửa hoặc không phải hóa đơn do cửa hàng phát hành cho mã đơn này.' },
  REVOKED: { tone: 'red', icon: 'block', title: 'Đúng file gốc nhưng hóa đơn đã bị thu hồi', text: 'Hóa đơn này không còn hiệu lực.' },
  PENDING: { tone: 'amber', icon: 'schedule', title: 'Hóa đơn chưa được ghi lên blockchain', text: 'Chưa thể xác thực. Vui lòng kiểm tra lại sau.' },
  NOT_FOUND: { tone: 'red', icon: 'gpp_bad', title: 'Không tìm thấy hóa đơn khớp với file', text: 'Không có hóa đơn nào trên blockchain khớp với file này. File có thể đã bị chỉnh sửa.' },
};

function Verdict({ tone, icon, title, children }) {
  const style = TONES[tone];
  return (
    <div role="status" className={`flex gap-3 rounded-xl px-4 py-3.5 ring-1 ${style.box}`}>
      <MaterialIcon className={`mt-0.5 text-[26px] ${style.icon}`}>{icon}</MaterialIcon>
      <div className="min-w-0">
        <p className="text-base font-bold">{title}</p>
        <div className="mt-0.5 text-sm leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium break-words text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

/** Thông tin hóa đơn đọc từ blockchain (không có dữ liệu cá nhân của khách) */
function ChainDetails({ info }) {
  if (!info || info.status === 'NOT_FOUND' || info.status === 'PENDING') return null;
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-8 rounded-xl border border-slate-200 px-4 py-2">
      <div>
        <Field label="Cửa hàng">{info.storeName}</Field>
        <Field label="Mã đơn">{info.orderCode}</Field>
        <Field label="Tổng tiền">{formatCurrency(info.totalAmount)}</Field>
        <Field label="Phát hành lúc">{formatDateTime(info.issuedAt)}</Field>
        {info.revokedAt ? (
          <Field label="Thu hồi lúc">
            {formatDateTime(info.revokedAt)}
            {info.revokeReason ? <span className="block text-xs font-normal text-red-700">Lý do: {info.revokeReason}</span> : null}
          </Field>
        ) : null}
      </div>
      <div>
        <Field label="Mã băm PDF trên chain">
          <HashValue value={info.pdfSha256} label="mã băm" />
        </Field>
        <Field label="Mã giao dịch">
          <HashValue value={info.txHash} label="mã giao dịch" />
        </Field>
        <Field label="Block">{info.blockNumber === null || info.blockNumber === undefined ? null : `#${info.blockNumber}`}</Field>
        <Field label="Smart contract">
          <HashValue value={info.contractAddress} label="địa chỉ contract" />
        </Field>
        <Field label="Chain ID">{info.chainId ? String(info.chainId) : null}</Field>
      </div>
    </dl>
  );
}

/** Kết quả kiểm tra file: PDF (so mã băm) hoặc ảnh (OCR đối chiếu mã đơn + tổng tiền) */
function FileResult({ result, onChangeOcr, onCompareOcr, busy }) {
  if (result.kind === 'pdf') {
    const verdict = FILE_VERDICT[result.data.status] ?? FILE_VERDICT.NOT_FOUND;
    return (
      <div className="mt-4 space-y-3">
        <Verdict tone={verdict.tone} icon={verdict.icon} title={verdict.title}>
          {result.otherOrder ? (
            <>
              File này là hóa đơn của đơn <b>{result.otherOrder}</b>, không phải hóa đơn <b>{result.expectedCode}</b> bạn đang kiểm tra.
            </>
          ) : (
            verdict.text
          )}
        </Verdict>
        <dl className="rounded-xl border border-slate-200 px-4 py-2">
          <Field label="File đã kiểm tra">{result.fileName}</Field>
          <Field label="Mã băm file của bạn">
            <HashValue value={result.data.uploadedSha256} full label="mã băm file" />
          </Field>
          {result.data.pdfSha256 ? (
            <Field label="Mã băm trên blockchain">
              <HashValue value={result.data.pdfSha256} full label="mã băm trên blockchain" />
            </Field>
          ) : null}
        </dl>
        <ChainDetails info={result.data} />
      </div>
    );
  }

  // Ảnh chụp: OCR
  const { ocr, comparison } = result;
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-xl border border-slate-200 p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <MaterialIcon className="text-[18px] text-blue-600">document_scanner</MaterialIcon>
          AI đọc được từ ảnh “{result.fileName}”
          <span className="font-normal text-slate-500">(sửa lại nếu đọc sai)</span>
        </p>
        <div className="flex items-end gap-3">
          <label className="w-56">
            <span className={labelClass}>Mã đơn</span>
            <input className={inputClass} value={ocr.orderCode} placeholder="DH-XXXXXXXX" onChange={(e) => onChangeOcr({ orderCode: e.target.value })} />
          </label>
          <label className="w-56">
            <span className={labelClass}>Tổng tiền (đ)</span>
            <input className={inputClass} inputMode="numeric" value={ocr.total} placeholder="Không đọc được" onChange={(e) => onChangeOcr({ total: e.target.value })} />
          </label>
          <Button variant="primary" icon="fact_check" disabled={busy || !CODE_PATTERN.test(normalizeCode(ocr.orderCode))} onClick={onCompareOcr}>
            Đối chiếu với blockchain
          </Button>
        </div>
      </div>
      {comparison ? (
        <>
          <Verdict tone={comparison.tone} icon={comparison.icon} title={comparison.title}>
            {comparison.text}
          </Verdict>
          <ChainDetails info={comparison.info} />
        </>
      ) : null}
      <p className="flex items-start gap-1.5 text-xs text-slate-500">
        <MaterialIcon className="text-[15px]">info</MaterialIcon>
        Ảnh chụp chỉ đối chiếu được nội dung AI đọc được (mã đơn, tổng tiền). Muốn chắc chắn hóa đơn chưa bị chỉnh sửa, hãy tải lên file PDF gốc.
      </p>
    </div>
  );
}

/**
 * So kết quả OCR với dữ liệu trên blockchain.
 * expectedCode: mã đơn người dùng đang kiểm tra (trên link QR / ô tra cứu) - ảnh của đơn KHÁC thì báo không khớp.
 */
export function compareOcrWithChain(ocrTotal, info, expectedCode) {
  if (expectedCode && info.orderCode !== expectedCode) {
    return {
      tone: 'red',
      icon: 'gpp_bad',
      title: 'Ảnh không phải hóa đơn của mã đơn đang kiểm tra',
      text: `Ảnh ghi mã đơn ${info.orderCode}, nhưng bạn đang kiểm tra hóa đơn ${expectedCode}. Nếu AI đọc sai mã đơn, hãy sửa lại rồi bấm đối chiếu.`,
      info: null,
    };
  }
  if (info.status === 'NOT_FOUND' || info.status === 'PENDING') {
    const verdict = LOOKUP_VERDICT[info.status];
    return { ...verdict, info };
  }
  if (info.status === 'REVOKED') return { ...LOOKUP_VERDICT.REVOKED, info };
  const total = Number(String(ocrTotal ?? '').replace(/\D/g, ''));
  if (!total) {
    return { tone: 'amber', icon: 'help', title: 'Mã đơn có trên blockchain, chưa đối chiếu được tổng tiền', text: 'AI không đọc được tổng tiền trên ảnh. Hãy nhập tổng tiền rồi đối chiếu lại.', info };
  }
  if (total === info.totalAmount) {
    return { tone: 'green', icon: 'verified', title: 'Nội dung trên ảnh khớp với blockchain', text: `Mã đơn ${info.orderCode} và tổng tiền ${formatCurrency(total)} trùng với hóa đơn cửa hàng đã ghi lên blockchain.`, info };
  }
  return {
    tone: 'red',
    icon: 'gpp_bad',
    title: 'Tổng tiền trên ảnh KHÔNG khớp với blockchain',
    text: `Ảnh ghi ${formatCurrency(total)}, nhưng hóa đơn trên blockchain là ${formatCurrency(info.totalAmount)}. Ảnh có thể đã bị chỉnh sửa (hoặc AI đọc sai, hãy kiểm tra lại số).`,
    info,
  };
}

/**
 * Trang CÔNG KHAI xác thực hóa đơn điện tử (không cần đăng nhập): /verify và /verify/:code
 * (mã QR in trên hóa đơn PDF trỏ tới /verify/<mã đơn>).
 */
export default function VerifyPage() {
  const { code: codeParam } = useParams();
  const navigate = useNavigate();
  const fileInput = useRef(null);

  const [code, setCode] = useState(codeParam ? normalizeCode(codeParam) : '');
  const [lookup, setLookup] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [looking, setLooking] = useState(false);

  const [fileResult, setFileResult] = useState(null);
  const [fileError, setFileError] = useState('');
  const [working, setWorking] = useState(''); // '' | 'hash' | 'ocr' | 'compare'
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);

  const runLookup = useCallback(async (value) => {
    const normalized = normalizeCode(value);
    if (!CODE_PATTERN.test(normalized)) {
      setLookupError('Mã đơn có dạng DH- và 8 ký tự (0-9, A-F), vd: DH-1A2B3C4D');
      setLookup(null);
      return null;
    }
    setLooking(true);
    setLookupError('');
    try {
      const info = await verifyApi.lookup(normalized);
      setLookup(info);
      return info;
    } catch (err) {
      setLookup(null);
      setLookupError(errorMessage(err));
      return null;
    } finally {
      setLooking(false);
    }
  }, []);

  // Mở từ mã QR: /verify/DH-xxxx -> tra cứu ngay
  useEffect(() => {
    if (codeParam) {
      setCode(normalizeCode(codeParam));
      runLookup(codeParam);
    }
  }, [codeParam, runLookup]);

  const submitLookup = (event) => {
    event.preventDefault();
    const normalized = normalizeCode(code);
    if (CODE_PATTERN.test(normalized) && normalized !== codeParam) navigate(`/verify/${normalized}`, { replace: true });
    else runLookup(normalized);
  };

  const checkPdf = async (file) => {
    setWorking('hash');
    const pdfSha256 = await sha256OfFile(file);
    const normalized = normalizeCode(code);
    const expectedCode = CODE_PATTERN.test(normalized) ? normalized : undefined;
    const data = await verifyApi.verifyHash({ orderCode: expectedCode, pdfSha256 });
    let otherOrder = null;
    if (expectedCode && data.status === 'HASH_MISMATCH') {
      // Có thể là hóa đơn THẬT nhưng của đơn khác -> nói rõ để người dùng không nhầm là file bị sửa
      const other = await verifyApi.verifyHash({ pdfSha256 }).catch(() => null);
      if (other?.orderCode && other.orderCode !== expectedCode && ['VALID', 'REVOKED'].includes(other.status)) otherOrder = other.orderCode;
    }
    setFileResult({ kind: 'pdf', fileName: file.name, data, expectedCode, otherOrder });
    if (data.orderCode && !CODE_PATTERN.test(normalized)) setCode(data.orderCode);
  };

  const compareOcr = async (ocr, fileName) => {
    setWorking('compare');
    const info = await verifyApi.lookup(normalizeCode(ocr.orderCode));
    // Đang kiểm tra 1 mã đơn cụ thể (mở từ QR / đã nhập) -> ảnh phải đúng là hóa đơn của mã đó
    const expected = normalizeCode(code);
    const comparison = compareOcrWithChain(ocr.total, info, CODE_PATTERN.test(expected) ? expected : undefined);
    setFileResult({ kind: 'image', fileName, ocr, comparison });
  };

  const checkImage = async (file) => {
    setWorking('ocr');
    setProgress(0);
    const result = await recognizeInvoiceImage(file, setProgress);
    const ocr = { orderCode: result.orderCode ?? (CODE_PATTERN.test(normalizeCode(code)) ? normalizeCode(code) : ''), total: result.total ? String(result.total) : '' };
    setFileResult({ kind: 'image', fileName: file.name, ocr, comparison: null });
    if (CODE_PATTERN.test(ocr.orderCode)) await compareOcr(ocr, file.name);
  };

  const handleFile = async (file) => {
    if (!file) return;
    setFileError('');
    setFileResult(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError('File quá lớn (tối đa 10 MB).');
      return;
    }
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImage = /^image\/(png|jpe?g|webp)$/.test(file.type);
    if (!isPdf && !isImage) {
      setFileError('Chỉ nhận file PDF hoặc ảnh PNG / JPG / WEBP.');
      return;
    }
    try {
      if (isPdf) await checkPdf(file);
      else await checkImage(file);
    } catch (err) {
      setFileError(errorMessage(err));
    } finally {
      setWorking('');
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const verdict = lookup ? LOOKUP_VERDICT[lookup.status] ?? LOOKUP_VERDICT.NOT_FOUND : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <MaterialIcon className="text-[22px]">menu_book</MaterialIcon>
            </span>
            <div>
              <p className="text-base font-bold text-slate-900">PP Bookstore</p>
              <p className="text-xs text-slate-500">Xác thực hóa đơn điện tử trên Blockchain</p>
            </div>
          </div>
          <Link to="/admin/login" className="text-sm font-medium text-slate-500 hover:text-slate-800">
            Đăng nhập quản trị
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kiểm tra hóa đơn</h1>
          <p className="mt-1 text-sm text-slate-600">
            Mỗi hóa đơn hoàn thành được cửa hàng ghi “dấu vân tay” (mã băm SHA-256) lên blockchain. Bất kỳ ai cũng kiểm tra được hóa đơn có thật và có bị sửa hay không.
          </p>
        </div>

        <Card className="p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <MaterialIcon className="text-[20px] text-blue-600">search</MaterialIcon>
            1. Tra cứu theo mã đơn
          </h2>
          <form onSubmit={submitLookup} className="flex items-end gap-3">
            <label className="w-72">
              <span className={labelClass}>Mã đơn (in trên hóa đơn)</span>
              <input
                className={`${inputClass} font-mono uppercase`}
                aria-label="Mã đơn"
                placeholder="DH-1A2B3C4D"
                maxLength={11}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <Button type="submit" variant="primary" icon="travel_explore" disabled={looking}>
              {looking ? 'Đang tra cứu...' : 'Tra cứu'}
            </Button>
          </form>
          {lookupError ? (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {lookupError}
            </p>
          ) : null}
          {verdict ? (
            <div className="mt-4">
              <Verdict tone={verdict.tone} icon={verdict.icon} title={verdict.title}>
                {verdict.text}
                {lookup.status === 'REVOKED' && lookup.revokeReason ? <span className="block">Lý do: {lookup.revokeReason}</span> : null}
              </Verdict>
              <ChainDetails info={lookup} />
            </div>
          ) : null}
        </Card>

        <Card className="p-6">
          <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-slate-900">
            <MaterialIcon className="text-[20px] text-blue-600">upload_file</MaterialIcon>
            2. Kiểm tra file hóa đơn
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            <b>File PDF</b>: so mã băm với blockchain (chính xác tuyệt đối). <b>Ảnh chụp</b>: AI (OCR) đọc mã đơn và tổng tiền để đối chiếu. File được xử lý ngay
            trên trình duyệt, <b>không tải lên server</b>.
          </p>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              handleFile(event.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
              dragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/40'
            } ${working ? 'pointer-events-none opacity-70' : ''}`}
          >
            <MaterialIcon className="text-[36px] text-blue-600">{working ? 'hourglass_top' : 'cloud_upload'}</MaterialIcon>
            <span className="text-sm font-semibold text-slate-800">
              {working === 'hash' && 'Đang tính mã băm SHA-256...'}
              {working === 'ocr' && `AI đang đọc ảnh... ${Math.round(progress * 100)}%`}
              {working === 'compare' && 'Đang đối chiếu với blockchain...'}
              {!working && 'Kéo thả file vào đây hoặc bấm để chọn'}
            </span>
            <span className="text-xs text-slate-500">PDF hóa đơn, hoặc ảnh chụp PNG / JPG / WEBP - tối đa 10 MB</span>
            {working === 'ocr' ? (
              <span className="mt-1 h-1.5 w-64 overflow-hidden rounded-full bg-slate-200">
                <span className="block h-full bg-blue-600 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
              </span>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              aria-label="Chọn file hóa đơn"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(event) => handleFile(event.target.files?.[0])}
            />
          </label>
          {fileError ? (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {fileError}
            </p>
          ) : null}
          {fileResult ? (
            <FileResult
              result={fileResult}
              busy={Boolean(working)}
              onChangeOcr={(patch) => setFileResult((current) => ({ ...current, ocr: { ...current.ocr, ...patch }, comparison: null }))}
              onCompareOcr={() =>
                compareOcr(fileResult.ocr, fileResult.fileName)
                  .catch((err) => setFileError(errorMessage(err)))
                  .finally(() => setWorking(''))
              }
            />
          ) : null}
        </Card>

        <Card className="p-6">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Cách xác thực hoạt động</h2>
          <ol className="grid grid-cols-3 gap-4 text-sm text-slate-600">
            <li className="rounded-xl bg-slate-50 p-4">
              <b className="mb-1 block text-slate-900">① Đơn hoàn thành</b>
              Cửa hàng tạo file PDF hóa đơn bản chốt và tính mã băm SHA-256 của file.
            </li>
            <li className="rounded-xl bg-slate-50 p-4">
              <b className="mb-1 block text-slate-900">② Ghi lên blockchain</b>
              Smart contract lưu mã băm, tổng tiền, thời điểm. Không ai sửa hay xóa được, kể cả cửa hàng.
            </li>
            <li className="rounded-xl bg-slate-50 p-4">
              <b className="mb-1 block text-slate-900">③ Ai cũng kiểm tra được</b>
              Sửa dù chỉ 1 ký tự trong file, mã băm sẽ khác hoàn toàn và trang này báo “không khớp”.
            </li>
          </ol>
        </Card>
      </main>
    </div>
  );
}
