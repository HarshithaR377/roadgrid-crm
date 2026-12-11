import type { BadgeTone } from '@/types/common';

export function toneColor(tone?: BadgeTone): string {
  const map: Record<BadgeTone, string> = {
    blue: '#2563A8',
    purple: '#6B4FA0',
    amber: '#B7791F',
    grey: '#8B9C99',
    red: '#C4302B',
    green: '#12B886',
    darkgrey: '#42504D',
  };
  return tone ? (map[tone] ?? '#25332F') : '#25332F';
}
