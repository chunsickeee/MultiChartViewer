import { ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import { CandleBar } from '../../types/chart';
import {
  AdxPoint,
  BollingerPoint,
  IchimokuData,
  MaPoint,
  calculateADX,
  calculateBollingerBands,
  calculateIchimoku,
  calculateRSI,
} from '../../utils/indicators';

export interface IndicatorFlags {
  showBB: boolean;
  showIchimoku: boolean;
  showRSI: boolean;
  showADX: boolean;
}

export interface IndicatorSeriesSet {
  bb: { upper: ISeriesApi<'Line'>; middle: ISeriesApi<'Line'>; lower: ISeriesApi<'Line'> } | null;
  ichimoku: {
    tenkan: ISeriesApi<'Line'>;
    kijun: ISeriesApi<'Line'>;
    spanA: ISeriesApi<'Line'>;
    spanB: ISeriesApi<'Line'>;
    chikou: ISeriesApi<'Line'>;
  } | null;
  rsi: ISeriesApi<'Line'> | null;
  adx: { adx: ISeriesApi<'Line'>; plusDI: ISeriesApi<'Line'>; minusDI: ISeriesApi<'Line'> } | null;
}

export interface IndicatorData {
  bb: BollingerPoint[];
  ichimoku: IchimokuData;
  rsi: MaPoint[];
  adx: AdxPoint[];
}

export const emptyIchimoku = (): IchimokuData => ({
  tenkan: [],
  kijun: [],
  spanA: [],
  spanB: [],
  chikou: [],
});

export const emptyIndicatorData = (): IndicatorData => ({
  bb: [],
  ichimoku: emptyIchimoku(),
  rsi: [],
  adx: [],
});

/** Bars recomputed on every real-time tick. */
export const INCREMENTAL_TAIL_BARS = 1000;
/**
 * Leading part of the tail treated as warm-up and discarded when splicing.
 * BB/Ichimoku are windowed (exact after ≤52 bars); RSI/ADX use Wilder smoothing whose
 * start-up error decays as (13/14)^n ≈ 1e-13 after 400 bars, i.e. below float precision.
 */
export const INCREMENTAL_WARMUP_BARS = 400;

export function computeIndicators(
  bars: CandleBar[],
  flags: IndicatorFlags,
  stepSec: number
): IndicatorData {
  const has = bars.length > 0;
  return {
    bb: flags.showBB && has ? calculateBollingerBands(bars, 20, 2) : [],
    ichimoku: flags.showIchimoku && has ? calculateIchimoku(bars, stepSec) : emptyIchimoku(),
    rsi: flags.showRSI && has ? calculateRSI(bars, 14) : [],
    adx: flags.showADX && has ? calculateADX(bars, 14) : [],
  };
}

function lowerBoundByTime<P extends { time: number }>(arr: P[], time: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function splice<P extends { time: number }>(prev: P[], tail: P[], cutTime: number): P[] {
  return prev.slice(0, lowerBoundByTime(prev, cutTime)).concat(tail.slice(lowerBoundByTime(tail, cutTime)));
}

/**
 * Recomputes indicators for a real-time update without touching (or truncating) older history:
 * only the last INCREMENTAL_TAIL_BARS bars are recomputed and spliced onto the previous full
 * result. Falls back to a full computation when there is no previous data for an enabled
 * indicator (e.g. it was just switched on) or the series is short.
 */
export function computeIndicatorsIncremental(
  bars: CandleBar[],
  flags: IndicatorFlags,
  stepSec: number,
  prev: IndicatorData
): IndicatorData {
  const missingPrev =
    (flags.showBB && prev.bb.length === 0) ||
    (flags.showIchimoku && prev.ichimoku.tenkan.length === 0) ||
    (flags.showRSI && prev.rsi.length === 0) ||
    (flags.showADX && prev.adx.length === 0);
  if (bars.length <= INCREMENTAL_TAIL_BARS || missingPrev) {
    return computeIndicators(bars, flags, stepSec);
  }

  const tailBars = bars.slice(-INCREMENTAL_TAIL_BARS);
  const cutTime = tailBars[INCREMENTAL_WARMUP_BARS].time;
  const tail = computeIndicators(tailBars, flags, stepSec);
  return {
    bb: flags.showBB ? splice(prev.bb, tail.bb, cutTime) : [],
    ichimoku: flags.showIchimoku
      ? {
          tenkan: splice(prev.ichimoku.tenkan, tail.ichimoku.tenkan, cutTime),
          kijun: splice(prev.ichimoku.kijun, tail.ichimoku.kijun, cutTime),
          spanA: splice(prev.ichimoku.spanA, tail.ichimoku.spanA, cutTime),
          spanB: splice(prev.ichimoku.spanB, tail.ichimoku.spanB, cutTime),
          chikou: splice(prev.ichimoku.chikou, tail.ichimoku.chikou, cutTime),
        }
      : emptyIchimoku(),
    rsi: flags.showRSI ? splice(prev.rsi, tail.rsi, cutTime) : [],
    adx: flags.showADX ? splice(prev.adx, tail.adx, cutTime) : [],
  };
}

type LinePoint = { time: UTCTimestamp; value: number };

function toLine<P extends { time: number }>(arr: P[], value: (p: P) => number): LinePoint[] {
  return arr.map((p) => ({ time: p.time as UTCTimestamp, value: value(p) }));
}

/**
 * Pushes `next` into a line series. When only the last point changed and/or points were
 * appended, uses `series.update()` (O(1)); otherwise (older points changed, points removed,
 * shifted series like Ichimoku spans/chikou) falls back to `setData`.
 * Exported for tests.
 */
export function applyLine<P extends { time: number }>(
  series: Pick<ISeriesApi<'Line'>, 'update' | 'setData'>,
  prev: P[],
  next: P[],
  value: (p: P) => number,
  mode: 'full' | 'diff'
): 'none' | 'update' | 'setData' {
  if (mode === 'full' || prev.length === 0 || next.length < prev.length) {
    series.setData(toLine(next, value));
    return 'setData';
  }
  const n = prev.length;
  const full = () => {
    series.setData(toLine(next, value));
    return 'setData' as const;
  };
  // Any change before the last existing point requires setData. Points before the splice cut
  // are the same objects in prev and next, so the backward scan stops at the first shared one.
  for (let i = n - 2; i >= 0; i--) {
    const a = prev[i];
    const b = next[i];
    if (a === b) break;
    if (a.time !== b.time || value(a) !== value(b)) return full();
  }
  const lastPrev = prev[n - 1];
  const lastNext = next[n - 1];
  if (lastPrev.time !== lastNext.time) return full();
  const lastChanged = value(lastPrev) !== value(lastNext);
  if (!lastChanged && next.length === n) return 'none';
  try {
    for (let k = lastChanged ? n - 1 : n; k < next.length; k++) {
      series.update({ time: next[k].time as UTCTimestamp, value: value(next[k]) });
    }
    return 'update';
  } catch {
    return full();
  }
}

export function applyIndicatorVisibility(series: IndicatorSeriesSet, flags: IndicatorFlags): void {
  if (series.bb) {
    series.bb.upper.applyOptions({ visible: flags.showBB });
    series.bb.middle.applyOptions({ visible: flags.showBB });
    series.bb.lower.applyOptions({ visible: flags.showBB });
  }
  if (series.ichimoku) {
    for (const s of Object.values(series.ichimoku)) s.applyOptions({ visible: flags.showIchimoku });
  }
  series.rsi?.applyOptions({ visible: flags.showRSI });
  if (series.adx) {
    for (const s of Object.values(series.adx)) s.applyOptions({ visible: flags.showADX });
  }
}

export function applyIndicatorData(
  series: IndicatorSeriesSet,
  prev: IndicatorData,
  next: IndicatorData,
  mode: 'full' | 'diff'
): void {
  if (series.bb) {
    applyLine(series.bb.upper, prev.bb, next.bb, (p) => p.upper, mode);
    applyLine(series.bb.middle, prev.bb, next.bb, (p) => p.middle, mode);
    applyLine(series.bb.lower, prev.bb, next.bb, (p) => p.lower, mode);
  }
  if (series.ichimoku) {
    const keys = ['tenkan', 'kijun', 'spanA', 'spanB', 'chikou'] as const;
    for (const key of keys) {
      applyLine(series.ichimoku[key], prev.ichimoku[key], next.ichimoku[key], (p) => p.value, mode);
    }
  }
  if (series.rsi) {
    applyLine(series.rsi, prev.rsi, next.rsi, (p) => p.value, mode);
  }
  if (series.adx) {
    applyLine(series.adx.adx, prev.adx, next.adx, (p) => p.adx, mode);
    applyLine(series.adx.plusDI, prev.adx, next.adx, (p) => p.plusDI, mode);
    applyLine(series.adx.minusDI, prev.adx, next.adx, (p) => p.minusDI, mode);
  }
}
