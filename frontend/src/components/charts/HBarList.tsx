import React from 'react';
import type { DistributionSlice } from '@/types/reports';

interface HBarListProps {
  data: DistributionSlice[];
}

export function HBarList({ data }: HBarListProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div>
      {data.map((d, i) => (
        <div className="hbar-row" key={i}>
          <div className="hbar-label" title={d.label}>
            {d.label}
          </div>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(d.value / max) * 100}%` }} />
          </div>
          <div className="hbar-value">{d.value}</div>
        </div>
      ))}
    </div>
  );
}
