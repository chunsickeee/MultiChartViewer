import { CandleBar } from '../types/chart';

export interface MaPoint {
  time: number;
  value: number;
}

/**
 * 단순이동평균(SMA) 계산
 */
export function calculateSMA(bars: CandleBar[], period: number): MaPoint[] {
  if (bars.length < period) return [];
  const result: MaPoint[] = [];
  let sum = 0;

  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) {
      sum -= bars[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: bars[i].time,
        value: Number((sum / period).toFixed(8)),
      });
    }
  }
  return result;
}

export interface BollingerPoint {
  time: number;
  middle: number;
  upper: number;
  lower: number;
}

/**
 * 볼린저 밴드(SMA + k * 표준편차) 계산
 */
export function calculateBollingerBands(
  bars: CandleBar[],
  period = 20,
  mult = 2
): BollingerPoint[] {
  if (bars.length < period) return [];
  const result: BollingerPoint[] = [];

  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += bars[j].close;
    }
    const mean = sum / period;
    let sqDiff = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = bars[j].close - mean;
      sqDiff += diff * diff;
    }
    const std = Math.sqrt(sqDiff / period);
    result.push({
      time: bars[i].time,
      middle: Number(mean.toFixed(8)),
      upper: Number((mean + mult * std).toFixed(8)),
      lower: Number((mean - mult * std).toFixed(8)),
    });
  }
  return result;
}

/**
 * RSI (Wilder's Smoothing) 계산
 */
export function calculateRSI(bars: CandleBar[], period = 14): MaPoint[] {
  if (bars.length <= period) return [];
  const result: MaPoint[] = [];

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const change = bars[i].close - bars[i - 1].close;
    if (change >= 0) gainSum += change;
    else lossSum -= change;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const pushRsi = (idx: number) => {
    const rsi =
      avgLoss === 0
        ? avgGain === 0
          ? 50
          : 100
        : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: bars[idx].time, value: Number(rsi.toFixed(2)) });
  };

  pushRsi(period);

  for (let i = period + 1; i < bars.length; i++) {
    const change = bars[i].close - bars[i - 1].close;
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    pushRsi(i);
  }

  return result;
}

export interface AdxPoint {
  time: number;
  adx: number;
  plusDI: number;
  minusDI: number;
}

/**
 * ADX / +DI / -DI (Wilder's DMI) 계산
 */
export function calculateADX(bars: CandleBar[], period = 14): AdxPoint[] {
  if (bars.length < period * 2 + 1) return [];

  const trList: number[] = [];
  const plusDmList: number[] = [];
  const minusDmList: number[] = [];

  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;

    const plusDm = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDm = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );

    trList.push(tr);
    plusDmList.push(plusDm);
    minusDmList.push(minusDm);
  }

  let smTr = 0;
  let smPlusDm = 0;
  let smMinusDm = 0;
  for (let i = 0; i < period; i++) {
    smTr += trList[i];
    smPlusDm += plusDmList[i];
    smMinusDm += minusDmList[i];
  }

  const dxEntries: { time: number; dx: number; plusDI: number; minusDI: number }[] = [];

  const recordDx = (barIdx: number) => {
    const plusDI = smTr === 0 ? 0 : (100 * smPlusDm) / smTr;
    const minusDI = smTr === 0 ? 0 : (100 * smMinusDm) / smTr;
    const diSum = plusDI + minusDI;
    const dx = diSum === 0 ? 0 : (100 * Math.abs(plusDI - minusDI)) / diSum;
    dxEntries.push({ time: bars[barIdx].time, dx, plusDI, minusDI });
  };

  recordDx(period);

  for (let i = period; i < trList.length; i++) {
    smTr = smTr - smTr / period + trList[i];
    smPlusDm = smPlusDm - smPlusDm / period + plusDmList[i];
    smMinusDm = smMinusDm - smMinusDm / period + minusDmList[i];
    recordDx(i + 1);
  }

  if (dxEntries.length < period) return [];

  let adx = 0;
  for (let i = 0; i < period; i++) {
    adx += dxEntries[i].dx;
  }
  adx /= period;

  const result: AdxPoint[] = [
    {
      time: dxEntries[period - 1].time,
      adx: Number(adx.toFixed(2)),
      plusDI: Number(dxEntries[period - 1].plusDI.toFixed(2)),
      minusDI: Number(dxEntries[period - 1].minusDI.toFixed(2)),
    },
  ];

  for (let i = period; i < dxEntries.length; i++) {
    adx = (adx * (period - 1) + dxEntries[i].dx) / period;
    result.push({
      time: dxEntries[i].time,
      adx: Number(adx.toFixed(2)),
      plusDI: Number(dxEntries[i].plusDI.toFixed(2)),
      minusDI: Number(dxEntries[i].minusDI.toFixed(2)),
    });
  }

  return result;
}

export interface IchimokuData {
  tenkan: MaPoint[];
  kijun: MaPoint[];
  spanA: MaPoint[];
  spanB: MaPoint[];
  chikou: MaPoint[];
}

function midpointHighLow(bars: CandleBar[], endIdx: number, length: number): number {
  let highest = -Infinity;
  let lowest = Infinity;
  const start = endIdx - length + 1;
  for (let i = start; i <= endIdx; i++) {
    if (bars[i].high > highest) highest = bars[i].high;
    if (bars[i].low < lowest) lowest = bars[i].low;
  }
  return (highest + lowest) / 2;
}

/**
 * 일목균형표 (전환 9 / 기준 26 / 선행스팬B 52 / 이동 26) 계산
 */
export function calculateIchimoku(
  bars: CandleBar[],
  stepSeconds: number,
  tenkanPeriod = 9,
  kijunPeriod = 26,
  spanBPeriod = 52,
  displacement = 26
): IchimokuData {
  const tenkan: MaPoint[] = [];
  const kijun: MaPoint[] = [];
  const spanA: MaPoint[] = [];
  const spanB: MaPoint[] = [];
  const chikou: MaPoint[] = [];

  if (bars.length === 0) {
    return { tenkan, kijun, spanA, spanB, chikou };
  }

  const lastBarTime = bars[bars.length - 1].time;
  const shiftOffset = displacement - 1;
  const getShiftedTime = (srcIdx: number): number => {
    const targetIdx = srcIdx + shiftOffset;
    if (targetIdx < bars.length) {
      return bars[targetIdx].time;
    }
    const extraBars = targetIdx - (bars.length - 1);
    return lastBarTime + extraBars * stepSeconds;
  };

  for (let i = 0; i < bars.length; i++) {
    let tVal: number | null = null;
    let kVal: number | null = null;

    if (i >= tenkanPeriod - 1) {
      tVal = midpointHighLow(bars, i, tenkanPeriod);
      tenkan.push({ time: bars[i].time, value: Number(tVal.toFixed(8)) });
    }
    if (i >= kijunPeriod - 1) {
      kVal = midpointHighLow(bars, i, kijunPeriod);
      kijun.push({ time: bars[i].time, value: Number(kVal.toFixed(8)) });
    }
    if (tVal !== null && kVal !== null) {
      spanA.push({
        time: getShiftedTime(i),
        value: Number(((tVal + kVal) / 2).toFixed(8)),
      });
    }
    if (i >= spanBPeriod - 1) {
      const bVal = midpointHighLow(bars, i, spanBPeriod);
      spanB.push({
        time: getShiftedTime(i),
        value: Number(bVal.toFixed(8)),
      });
    }
    if (i >= shiftOffset) {
      chikou.push({
        time: bars[i - shiftOffset].time,
        value: bars[i].close,
      });
    }
  }

  return { tenkan, kijun, spanA, spanB, chikou };
}

/**
 * 캔들 실제 가격대에 맞는 적절한 소수점 자릿수 계산
 * (저가 코인 등 커스텀 심볼 조회 시 세로축 단위가 과도하게 뭉개지는 현상 방지)
 */
export function resolvePrecision(bars: CandleBar[], configuredPrecision: number): number {
  const sample = bars[bars.length - 1]?.close;
  if (!sample || !Number.isFinite(sample) || sample <= 0) return configuredPrecision;
  if (configuredPrecision === 0) return sample < 10 ? 2 : 0;
  if (sample >= 1000) return Math.min(configuredPrecision, 2);
  if (sample >= 10) return Math.max(configuredPrecision, 2);
  if (sample >= 1) return Math.max(configuredPrecision, 3);
  if (sample >= 0.1) return Math.max(configuredPrecision, 4);
  if (sample >= 0.01) return Math.max(configuredPrecision, 5);
  if (sample >= 0.0001) return Math.max(configuredPrecision, 6);
  return 8;
}

export function formatPrice(value: number | undefined, precision = 2): string {
  if (value === undefined || Number.isNaN(value)) return '-';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
}

export function formatVolume(vol: number | undefined): string {
  if (vol === undefined || Number.isNaN(vol)) return '-';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

/**
 * 하이킨 아시 (Heikin Ashi) 캔들 시계열 변환
 */
export function calculateHeikinAshiBars(bars: CandleBar[]): CandleBar[] {
  if (bars.length === 0) return [];
  const result: CandleBar[] = new Array(bars.length);
  let prevHaOpen = (bars[0].open + bars[0].close) / 2;
  let prevHaClose = (bars[0].open + bars[0].high + bars[0].low + bars[0].close) / 4;
  result[0] = {
    time: bars[0].time,
    open: prevHaOpen,
    high: Math.max(bars[0].high, prevHaOpen, prevHaClose),
    low: Math.min(bars[0].low, prevHaOpen, prevHaClose),
    close: prevHaClose,
    volume: bars[0].volume,
  };

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = (prevHaOpen + prevHaClose) / 2;
    result[i] = {
      time: b.time,
      open: haOpen,
      high: Math.max(b.high, haOpen, haClose),
      low: Math.min(b.low, haOpen, haClose),
      close: haClose,
      volume: b.volume,
    };
    prevHaOpen = haOpen;
    prevHaClose = haClose;
  }

  return result;
}

/**
 * lightweight-charts X축 / 크로스헤어용 KST(UTC+9) 시각 포맷터
 */
export function formatKstTime(unixSeconds: number, showDate = true): string {
  const date = new Date(unixSeconds * 1000);
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const min = String(kst.getUTCMinutes()).padStart(2, '0');
  return showDate ? `${mm}-${dd} ${hh}:${min}` : `${hh}:${min}`;
}
