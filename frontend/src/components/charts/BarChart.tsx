import React from 'react';
import type { TrendPoint } from '@/types/reports';

interface BarChartProps {
  data: TrendPoint[];
  height?: number;
}

export function BarChart({ data, height = 180 }: BarChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bar-chart" style={{ height }}>
      {data.map((d, i) => (
        <div className="bar-col" key={i}>
          <div className="bar-value">{d.value || ''}</div>
          <div className="bar" style={{ height: `${(d.value / max) * (height - 50)}px` }} />
          <div className="bar-label">{d.label}</div>
        </div>
      ))}
    </div>
  );
}
