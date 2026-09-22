import React from 'react';
import type { TrendPoint } from '@/types/reports';

interface LineSparkProps {
  data: TrendPoint[];
  height?: number;
}

export function LineSpark({ data, height = 180 }: LineSparkProps) {
  if (data.length === 0) {
    return <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-faint)', fontSize: 12.5 }}>Loading trend…</div>;
  }
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 560;
  const stepX = w / (data.length - 1 || 1);
  const pts: [number, number][] = data.map((d, i) => [i * stepX, height - 24 - (d.value / max) * (height - 50)]);
  const path = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = path + ` L ${pts[pts.length - 1][0]} ${height - 24} L 0 ${height - 24} Z`;

  return (
    <svg width="100%" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ overflow: 'visible' }}>
      <path d={area} fill="var(--accent-tint)" />
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.2" />
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="2.6" fill="var(--brand)" />
      ))}
      {data.map((d, i) => (
        <text key={i} x={i * stepX} y={height - 6} fontSize="9" fill="var(--ink-faint)" textAnchor="middle">
          {i % 2 === 0 ? d.label : ''}
        </text>
      ))}
    </svg>
  );
}
