import React from 'react';
import type { DistributionSlice } from '@/types/reports';

interface HBarListProps {
  data: DistributionSlice[];
  /** Makes each bar clickable (e.g. open the matching tickets). */
  onSelect?: (slice: DistributionSlice) => void;
}

export function HBarList({ data, onSelect }: HBarListProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div>
      {data.map((d, i) => (
        <div
          className={'hbar-row' + (onSelect ? ' hbar-link' : '')}
          key={i}
          onClick={onSelect ? () => onSelect(d) : undefined}
          role={onSelect ? 'link' : undefined}
          title={onSelect ? `Show ${d.label} tickets` : undefined}
        >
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
