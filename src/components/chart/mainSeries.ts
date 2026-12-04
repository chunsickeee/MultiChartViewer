import {
  ColorType,
  IChartApi,
  ISeriesApi,
  LineType,
  SeriesType,
  UTCTimestamp,
} from 'lightweight-charts';
import { CandleBar, ChartType, ThemeMode } from '../../types/chart';
import { calculateHeikinAshiBars } from '../../utils/indicators';

/**
 * Main price series (candles/bars/line/area/...) creation and data push helpers,
 * extracted from ChartPane so they are independent of React state.
 */
export interface MainSeriesContext {
  /** Heikin-Ashi bars mirrored for incremental updates. */
  haBars: { current: CandleBar[] };
  /** Bars currently shown (used by the 'columns' autoscale provider). */
  getBars: () => CandleBar[];
  getChart: () => IChartApi | null;
}

export function createMainSeries(
  chart: IChartApi,
  type: ChartType,
  precision: number,
  ctx: MainSeriesContext
): ISeriesApi<SeriesType> {
  const priceFormat = {
    type: 'price' as const,
    precision,
    minMove: 1 / Math.pow(10, precision),
  };
  switch (type) {
    case 'bars':
      return chart.addBarSeries({
        upColor: '#089981',
        downColor: '#f23645',
        openVisible: true,
        thinBars: true,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'hollow_candles':
      return chart.addCandlestickSeries({
        upColor: 'transparent',
        downColor: '#f23645',
        borderVisible: true,
        borderUpColor: '#089981',
        borderDownColor: '#f23645',
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'heikin_ashi':
    case 'candles':
      return chart.addCandlestickSeries({
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'line':
      return chart.addLineSeries({
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.Simple,
        pointMarkersVisible: false,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'line_markers':
      return chart.addLineSeries({
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.Simple,
        pointMarkersVisible: true,
        pointMarkersRadius: 3,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'step_line':
      return chart.addLineSeries({
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.WithSteps,
        pointMarkersVisible: false,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'area':
      return chart.addAreaSeries({
        lineColor: '#2962ff',
        topColor: 'rgba(41, 98, 255, 0.28)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'baseline':
      return chart.addBaselineSeries({
        baseValue: { type: 'price', price: 0 },
        topLineColor: '#089981',
        topFillColor1: 'rgba(8, 153, 129, 0.28)',
        topFillColor2: 'rgba(8, 153, 129, 0.04)',
        bottomLineColor: '#f23645',
        bottomFillColor1: 'rgba(242, 54, 69, 0.04)',
        bottomFillColor2: 'rgba(242, 54, 69, 0.28)',
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
      });
    case 'columns':
      return chart.addHistogramSeries({
        color: '#2962ff',
        base: 0,
        lastValueVisible: false,
        priceLineVisible: true,
        priceFormat,
        autoscaleInfoProvider: () => {
          const bars = ctx.getBars();
          const c = ctx.getChart();
          if (!bars.length || !c) return null;
          const range = c.timeScale().getVisibleLogicalRange();
          const from = range ? Math.max(0, Math.floor(range.from)) : 0;
          const to = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
          let min = Infinity;
          let max = -Infinity;
          for (let i = from; i <= to; i++) {
            const val = bars[i]?.close;
            if (val !== undefined) {
              if (val < min) min = val;
              if (val > max) max = val;
            }
          }
          if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
          const pad = (max - min) * 0.05 || max * 0.01;
          return { priceRange: { minValue: min - pad, maxValue: max } };
        },
      });
  }
}

export function pushBarsToMainSeries(
  series: ISeriesApi<SeriesType>,
  type: ChartType,
  bars: CandleBar[],
  ctx: MainSeriesContext
): void {
  switch (type) {
    case 'bars':
      (series as ISeriesApi<'Bar'>).setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
      return;
    case 'hollow_candles':
      (series as ISeriesApi<'Candlestick'>).setData(
        bars.map((b, idx) => {
          const prevClose = idx > 0 ? bars[idx - 1].close : b.open;
          const dirColor = b.close >= prevClose ? '#089981' : '#f23645';
          const isHollow = b.close >= b.open;
          return {
            time: b.time as UTCTimestamp,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            color: isHollow ? 'transparent' : dirColor,
            borderColor: dirColor,
            wickColor: dirColor,
          };
        })
      );
      return;
    case 'heikin_ashi': {
      const haBars = calculateHeikinAshiBars(bars);
      ctx.haBars.current = haBars;
      (series as ISeriesApi<'Candlestick'>).setData(
        haBars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
      return;
    }
    case 'candles':
      (series as ISeriesApi<'Candlestick'>).setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
      return;
    case 'line':
    case 'line_markers':
    case 'step_line':
      (series as ISeriesApi<'Line'>).setData(
        bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      );
      return;
    case 'area':
      (series as ISeriesApi<'Area'>).setData(
        bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      );
      return;
    case 'baseline': {
      if (bars.length > 0) {
        const sample = bars.slice(-Math.min(120, bars.length));
        let min = Infinity;
        let max = -Infinity;
        for (const b of sample) {
          if (b.close < min) min = b.close;
          if (b.close > max) max = b.close;
        }
        const mid = Number.isFinite(min) && Number.isFinite(max) ? (min + max) / 2 : bars[0].close;
        (series as ISeriesApi<'Baseline'>).applyOptions({
          baseValue: { type: 'price', price: mid },
        });
      }
      (series as ISeriesApi<'Baseline'>).setData(
        bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      );
      return;
    }
    case 'columns':
      (series as ISeriesApi<'Histogram'>).setData(
        bars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.close,
          color: b.close >= b.open ? '#089981' : '#f23645',
        }))
      );
      return;
  }
}

export function pushSingleBarToMainSeries(
  series: ISeriesApi<SeriesType>,
  type: ChartType,
  bar: CandleBar,
  currentBars: CandleBar[],
  ctx: MainSeriesContext
): void {
  switch (type) {
    case 'bars':
      (series as ISeriesApi<'Bar'>).update({
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      });
      return;
    case 'hollow_candles': {
      const prevBar =
        currentBars.length >= 2 && currentBars[currentBars.length - 1].time === bar.time
          ? currentBars[currentBars.length - 2]
          : currentBars[currentBars.length - 1];
      const prevCloseVal = prevBar ? prevBar.close : bar.open;
      const dirColor = bar.close >= prevCloseVal ? '#089981' : '#f23645';
      const isHollow = bar.close >= bar.open;
      (series as ISeriesApi<'Candlestick'>).update({
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        color: isHollow ? 'transparent' : dirColor,
        borderColor: dirColor,
        wickColor: dirColor,
      });
      return;
    }
    case 'heikin_ashi': {
      const haList = ctx.haBars.current;
      const haClose = (bar.open + bar.high + bar.low + bar.close) / 4;
      let haOpen: number;
      const lastHa = haList[haList.length - 1];
      if (!lastHa) {
        haOpen = (bar.open + bar.close) / 2;
      } else if (lastHa.time === bar.time) {
        const prevHa = haList[haList.length - 2];
        haOpen = prevHa ? (prevHa.open + prevHa.close) / 2 : (bar.open + bar.close) / 2;
      } else {
        haOpen = (lastHa.open + lastHa.close) / 2;
      }
      const nextHa: CandleBar = {
        time: bar.time,
        open: haOpen,
        high: Math.max(bar.high, haOpen, haClose),
        low: Math.min(bar.low, haOpen, haClose),
        close: haClose,
        volume: bar.volume,
      };
      if (lastHa && lastHa.time === bar.time) {
        haList[haList.length - 1] = nextHa;
      } else {
        haList.push(nextHa);
      }
      (series as ISeriesApi<'Candlestick'>).update({
        time: nextHa.time as UTCTimestamp,
        open: nextHa.open,
        high: nextHa.high,
        low: nextHa.low,
        close: nextHa.close,
      });
      return;
    }
    case 'candles':
      (series as ISeriesApi<'Candlestick'>).update({
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      });
      return;
    case 'line':
    case 'line_markers':
    case 'step_line':
      (series as ISeriesApi<'Line'>).update({
        time: bar.time as UTCTimestamp,
        value: bar.close,
      });
      return;
    case 'area':
      (series as ISeriesApi<'Area'>).update({
        time: bar.time as UTCTimestamp,
        value: bar.close,
      });
      return;
    case 'baseline':
      (series as ISeriesApi<'Baseline'>).update({
        time: bar.time as UTCTimestamp,
        value: bar.close,
      });
      return;
    case 'columns':
      (series as ISeriesApi<'Histogram'>).update({
        time: bar.time as UTCTimestamp,
        value: bar.close,
        color: bar.close >= bar.open ? '#089981' : '#f23645',
      });
      return;
  }
}

export function getThemeChartOptions(theme: ThemeMode) {
  const isDark = theme === 'dark';
  return {
    layout: {
      background: { type: ColorType.Solid, color: isDark ? '#000000' : '#ffffff' },
      textColor: isDark ? '#b2b5be' : '#131722',
    },
    grid: {
      vertLines: { color: isDark ? '#1a1d26' : '#f0f3fa' },
      horzLines: { color: isDark ? '#1a1d26' : '#f0f3fa' },
    },
    crosshair: {
      vertLine: {
        color: isDark ? '#758696' : '#9598a1',
        labelBackgroundColor: isDark ? '#2a2e39' : '#131722',
      },
      horzLine: {
        color: isDark ? '#758696' : '#9598a1',
        labelBackgroundColor: isDark ? '#2a2e39' : '#131722',
      },
    },
    rightPriceScale: {
      borderColor: isDark ? '#2a2e39' : '#e0e3eb',
    },
    timeScale: {
      borderColor: isDark ? '#2a2e39' : '#e0e3eb',
    },
  };
}
