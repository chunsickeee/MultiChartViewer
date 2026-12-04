import { describe, expect, it } from 'vitest';
import { mergeCandleBars } from './candleCache';
import { CandleBar } from '../types/chart';

const bar = (time: number, close: number): CandleBar => ({
  time,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});

describe('mergeCandleBars', () => {
  it('sorts, de-duplicates by time and lets incoming bars win', () => {
    const out = mergeCandleBars([bar(3, 3), bar(1, 1)], [bar(2, 2), bar(3, 30)]);
    expect(out.map((b) => [b.time, b.close])).toEqual([
      [1, 1],
      [2, 2],
      [3, 30],
    ]);
  });

  it('drops bars with non-finite fields', () => {
    const bad = { ...bar(5, 5), close: Number.NaN };
    expect(mergeCandleBars([], [bad, bar(6, 6)]).map((b) => b.time)).toEqual([6]);
  });
});
