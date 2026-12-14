import React from 'react';
import type { DistributionSlice } from '@/types/reports';
import { toneColor } from './chartColors';

interface DonutChartProps {
  data: DistributionSlice[];
  size?: number;
  centerLabel?: string;
  /** Makes slices and legend rows clickable (e.g. open the matching tickets). */
  onSelect?: (slice: DistributionSlice) => void;
}

export function DonutChart({ data, size = 168, centerLabel = 'TICKETS', onSelect }: DonutChartProps) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2;
  let angle = -90;

  const arcs = data.map((d) => {
    const frac = d.value / total;
    const start = angle;
    const sweep = frac * 360;
    angle += sweep;
    const large = sweep > 180 ? 1 : 0;
    const toXY = (a: number): [number, number] => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
    const [x1, y1] = toXY(start);
    const [x2, y2] = toXY(start + sweep);
    return {
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`,
      color: toneColor(d.tone),
      label: d.label,
      value: d.value,
      slice: d,
    };
  });

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {total === 0 || data.every((d) => d.value === 0) ? (
          <circle cx={cx} cy={cy} r={r} fill="var(--grey-tint)" />
        ) : (
          arcs.map((a, i) => (
            <path
              key={i}
              d={a.d}
              fill={a.color}
              stroke="#fff"
              strokeWidth="1.5"
              className={onSelect ? 'chart-clickable' : undefined}
              onClick={onSelect ? () => onSelect(a.slice) : undefined}
            >
              <title>{`${a.label}: ${a.value}`}</title>
            </path>
          ))
        )}
        <circle cx={cx} cy={cy} r={r * 0.58} fill="var(--surface)" />
        <text x={cx} y={cy - 3} textAnchor="middle" fontSize="18" fontWeight="700" fill="var(--ink)">
          {total}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="9.5" fill="var(--ink-faint)">
          {centerLabel}
        </text>
      </svg>
      <div className="legend" style={{ flexDirection: 'column', gap: 8, marginTop: 0 }}>
        {data.map((d, i) => (
          <div
            className={'legend-item' + (onSelect ? ' legend-link' : '')}
            key={i}
            onClick={onSelect ? () => onSelect(d) : undefined}
            role={onSelect ? 'link' : undefined}
          >
            <span className="legend-swatch" style={{ background: toneColor(d.tone) }} />
            <span>{d.label}</span>
            <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
