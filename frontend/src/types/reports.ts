import type { BadgeTone } from './common';

export interface StatCardData {
  label: string;
  value: number;
  icon: string;
}

export interface DistributionSlice {
  label: string;
  value: number;
  tone?: BadgeTone;
}

export interface TrendPoint {
  label: string;
  value: number;
}
