import { useState } from 'react';
import { formatCompactCurrency, formatCurrency } from '../../lib/format.js';

/**
 * Biểu đồ cột doanh thu (1 chuỗi số liệu -> 1 màu, không cần chú thích).
 * Vẽ bằng SVG thuần, không cần thư viện. Rê chuột vào cột để xem số liệu chi tiết.
 */
const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 64 };

/** Mốc trục tung "đẹp": 0, 1/4, 1/2, 3/4, max (làm tròn lên) */
function niceMax(value) {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude * 4 >= value) * magnitude;
  return step * 4;
}

export default function RevenueChart({ series }) {
  const [hover, setHover] = useState(null);
  const width = 760;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...series.map((p) => p.revenue), 0));
  const slot = plotW / series.length;
  const barW = Math.max(Math.min(slot - 2, 36), 3); // chừa 2px khoảng trống giữa các cột
  const labelEvery = series.length > 12 ? Math.ceil(series.length / 10) : 1;
  const y = (v) => PAD.top + plotH - (v / max) * plotH;
  const active = hover === null ? null : series[hover];

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} className="w-full" role="img" aria-label="Biểu đồ doanh thu" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(max * t)} y2={y(max * t)} stroke="#e2e8f0" strokeWidth="1" />
            <text x={PAD.left - 8} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#64748b">
              {t === 0 ? '0' : formatCompactCurrency(max * t).replace(' ₫', '')}
            </text>
          </g>
        ))}
        {series.map((p, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const top = y(p.revenue);
          const h = PAD.top + plotH - top;
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={p.period}>
              {/* Vùng bắt chuột cao hết biểu đồ -> dễ rê vào cả cột thấp */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
              {p.revenue > 0 ? (
                <path
                  d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                  fill={hover === i ? '#1d4ed8' : '#2563eb'}
                  pointerEvents="none"
                />
              ) : null}
              {i % labelEvery === 0 || i === series.length - 1 ? (
                <text x={PAD.left + i * slot + slot / 2} y={HEIGHT - 8} textAnchor="middle" fontSize="11" fill="#64748b">
                  {p.label}
                </text>
              ) : null}
            </g>
          );
        })}
        <line x1={PAD.left} x2={width - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="#cbd5e1" strokeWidth="1" />
      </svg>
      {active ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-0 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: `${((PAD.left + hover * slot + slot / 2) / width) * 100}%`, transform: 'translateX(-50%)' }}
        >
          <p className="font-semibold">{active.label}</p>
          <p>{formatCurrency(active.revenue)}</p>
          <p className="text-slate-300">{active.orders} đơn đã thanh toán</p>
        </div>
      ) : null}
    </div>
  );
}
