import { describe, expect, it } from 'vitest';
import {
  INCREMENTAL_TAIL_BARS,
  IndicatorFlags,
  applyLine,
  computeIndicators,
  computeIndicatorsIncremental,
} from './indicatorSeries';
import { CandleBar } from '../../types/chart';

const ALL: IndicatorFlags = { showBB: true, showIchimoku: true, showRSI: true, showADX: true };
const STEP = 60;

function makeBars(n: number, seed = 1): CandleBar[] {
  let x = seed;
  const rnd = () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
  const bars: CandleBar[] = [];
  let price = 100;
  for (let i = 0; i < n; i++) {
    const open = price;
    price = Math.max(1, price + (rnd() - 0.5) * 2);
    bars.push({
      time: 1_700_000_000 + i * STEP,
      open,
      high: Math.max(open, price) + rnd(),
      low: Math.min(open, price) - rnd(),
      close: price,
      volume: rnd() * 1000,
    });
  }
  return bars;
}

function expectClose<P extends { time: number }>(a: P[], b: P[], fields: (keyof P)[]) {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) {
    expect(a[i].time).toBe(b[i].time);
    for (const f of fields) {
      expect(a[i][f] as number).toBeCloseTo(b[i][f] as number, 8);
    }
  }
}

describe('computeIndicatorsIncremental', () => {
  it('matches a full recompute after a tick on long history (no truncation)', () => {
    const bars = makeBars(INCREMENTAL_TAIL_BARS * 3);
    const prev = computeIndicators(bars, ALL, STEP);

    // last bar updated + one appended
    const last = bars[bars.length - 1];
    const ticked = bars.slice(0, -1).concat(
      { ...last, close: last.close + 3, high: last.high + 3 },
      { ...last, time: last.time + STEP, open: last.close + 3, close: last.close + 1 }
    );
    const inc = computeIndicatorsIncremental(ticked, ALL, STEP, prev);
    const full = computeIndicators(ticked, ALL, STEP);

    expectClose(inc.bb, full.bb, ['upper', 'middle', 'lower']);
    expectClose(inc.rsi, full.rsi, ['value']);
    expectClose(inc.adx, full.adx, ['adx', 'plusDI', 'minusDI']);
    for (const k of ['tenkan', 'kijun', 'spanA', 'spanB', 'chikou'] as const) {
      expectClose(inc.ichimoku[k], full.ichimoku[k], ['value']);
    }
    // history before the recomputed tail is kept by reference
    expect(inc.rsi[0]).toBe(prev.rsi[0]);
  });

  it('falls back to a full computation when an indicator was just enabled', () => {
    const bars = makeBars(INCREMENTAL_TAIL_BARS * 2);
    const prev = computeIndicators(bars, { ...ALL, showRSI: false }, STEP);
    const inc = computeIndicatorsIncremental(bars, ALL, STEP, prev);
    expect(inc.rsi.length).toBe(computeIndicators(bars, ALL, STEP).rsi.length);
  });
});

function mockSeries() {
  const calls = { update: 0, setData: 0 };
  return {
    calls,
    series: {
      update: () => {
        calls.update++;
      },
      setData: () => {
        calls.setData++;
      },
    },
  };
}

type P = { time: number; value: number };
const v = (p: P) => p.value;

describe('applyLine', () => {
  const a: P = { time: 1, value: 1 };
  const b: P = { time: 2, value: 2 };

  it('uses update() when only the last point changed', () => {
    const { series, calls } = mockSeries();
    expect(applyLine(series, [a, b], [a, { time: 2, value: 3 }], v, 'diff')).toBe('update');
    expect(calls).toEqual({ update: 1, setData: 0 });
  });

  it('uses update() for appended points', () => {
    const { series, calls } = mockSeries();
    expect(applyLine(series, [a, b], [a, b, { time: 3, value: 3 }], v, 'diff')).toBe('update');
    expect(calls).toEqual({ update: 1, setData: 0 });
  });

  it('does nothing when nothing changed', () => {
    const { series, calls } = mockSeries();
    expect(applyLine(series, [a, b], [a, { ...b }], v, 'diff')).toBe('none');
    expect(calls).toEqual({ update: 0, setData: 0 });
  });

  it('falls back to setData when an older point changed or the series shrank', () => {
    const m1 = mockSeries();
    expect(applyLine(m1.series, [a, b], [{ time: 1, value: 9 }, b], v, 'diff')).toBe('setData');
    const m2 = mockSeries();
    expect(applyLine(m2.series, [a, b], [a], v, 'diff')).toBe('setData');
    const m3 = mockSeries();
    expect(applyLine(m3.series, [a, b], [a, b], v, 'full')).toBe('setData');
  });

  it('falls back to setData if update() throws', () => {
    const { series, calls } = mockSeries();
    series.update = () => {
      throw new Error('Cannot update oldest data');
    };
    expect(applyLine(series, [a, b], [a, { time: 2, value: 5 }], v, 'diff')).toBe('setData');
    expect(calls.setData).toBe(1);
  });
});
