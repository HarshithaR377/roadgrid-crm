import React from 'react';
import type { BadgeTone } from '@/types/common';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
}

export function Badge({ tone = 'grey', dot = false, children }: BadgeProps) {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <span className="badge-dot" style={{ background: 'currentColor' }} />}
      {children}
    </span>
  );
}
