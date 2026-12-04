import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineType,
  PriceScaleMode,
  SeriesType,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import {
  AlarmPlus,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  Settings,
  StepForward,
  Trash2,
  X,
} from 'lucide-react';
import {
  CandleBar,
  ChartNavCommand,
  ChartPaneConfig,
  ChartType,
  DataSource,
  MaSettingsConfig,
  PriceAlert,
  SymbolInfo,
  ThemeMode,
  Timeframe,
} from '../types/chart';
import { DrawingObject, ToolbarControlState } from '../types/drawings';
import { loadCandles, loadOlderCandles, subscribeRealtimeBars } from '../services/marketData';
import { TIMEFRAME_SECONDS, mergeCandleBars, upsertCachedCandles } from '../services/candleCache';
import {
  AdxPoint,
  BollingerPoint,
  IchimokuData,
  MaPoint,
  calculateADX,
  calculateBollingerBands,
  calculateHeikinAshiBars,
  calculateIchimoku,
  calculateRSI,
  calculateSMA,
  formatKstTime,
  formatPrice,
  formatVolume,
  resolvePrecision,
} from '../utils/indicators';
import { DrawingOverlay } from './DrawingOverlay';
import { SymbolIcon } from './SymbolIcon';

interface ChartPaneProps {
  pane: ChartPaneConfig;
  isActive: boolean;
  isCompact: boolean;
  theme: ThemeMode;
  syncCrosshair: boolean;
  syncedTime: number | null;
  syncedSourceId: string | null;
  reloadNonce?: number;
  replaySignal?: number;
  drawings: DrawingObject[];
  copiedDrawing: DrawingObject | null;
  toolbarState: ToolbarControlState;
  selectedSticker: string;
  maSettings: MaSettingsConfig;
  activeAlerts?: PriceAlert[];
  onChangeDrawings: (next: DrawingObject[], recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onCopyDrawing: (drawing: DrawingObject) => void;
  onResetToCursor: () => void;
  onToggleMA: (paneId: string) => void;
  onOpenMaSettings: (tab?: 'inputs' | 'style') => void;
  onRequestCreateAlert?: (symbolInfo: SymbolInfo, price: number) => void;
  onResetScale: (paneId: string) => void;
  onReplayActiveChange: (paneId: string, active: boolean) => void;
  onSelectPane: (id: string) => void;
  onOpenSymbolSearch: (id: string) => void;
  onCrosshairTimeChange: (paneId: string, time: number | null) => void;
  onLatestPrice?: (symbol: string, lastBar: CandleBar, prevClose: number) => void;
  onInitialBarsLoaded?: (paneId: string) => void;
  registerRangeHandler?: (
    paneId: string,
    handler: (cmd: ChartNavCommand) => void
  ) => void;
}

export const ChartPane: React.FC<ChartPaneProps> = ({
  pane,
  isActive,
  isCompact,
  theme,
  syncCrosshair,
  syncedTime,
  syncedSourceId,
  reloadNonce = 0,
  replaySignal = 0,
  drawings,
  copiedDrawing,
  toolbarState,
  selectedSticker,
  maSettings,
  activeAlerts = [],
  onChangeDrawings,
  onCommitHistory,
  onCopyDrawing,
  onResetToCursor,
  onToggleMA,
  onOpenMaSettings,
  onRequestCreateAlert,
  onResetScale,
  onReplayActiveChange,
  onSelectPane,
  onOpenSymbolSearch,
  onCrosshairTimeChange,
  onLatestPrice,
  onInitialBarsLoaded,
  registerRangeHandler,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cloudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const priceScaleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const crosshairHoverYRef = useRef<number | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const mainSeriesTypeRef = useRef<ChartType>(pane.chartType ?? 'candles');
  const haBarsRef = useRef<CandleBar[]>([]);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const maSeriesRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const bbSeriesRef = useRef<{
    upper: ISeriesApi<'Line'>;
    middle: ISeriesApi<'Line'>;
    lower: ISeriesApi<'Line'>;
  } | null>(null);
  const ichimokuSeriesRef = useRef<{
    tenkan: ISeriesApi<'Line'>;
    kijun: ISeriesApi<'Line'>;
    spanA: ISeriesApi<'Line'>;
    spanB: ISeriesApi<'Line'>;
    chikou: ISeriesApi<'Line'>;
  } | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const adxSeriesRef = useRef<{
    adx: ISeriesApi<'Line'>;
    plusDI: ISeriesApi<'Line'>;
    minusDI: ISeriesApi<'Line'>;
  } | null>(null);
  const bbDataRef = useRef<BollingerPoint[]>([]);
  const ichimokuDataRef = useRef<IchimokuData>({
    tenkan: [],
    kijun: [],
    spanA: [],
    spanB: [],
    chikou: [],
  });
  const rsiDataRef = useRef<MaPoint[]>([]);
  const adxDataRef = useRef<AdxPoint[]>([]);
  const cloudRafRef = useRef<number | null>(null);
  const barsRef = useRef<CandleBar[]>([]);
  const fullBarsRef = useRef<CandleBar[]>([]);
  const isSyncingRef = useRef(false);
  const alertPriceLinesRef = useRef<IPriceLine[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [displayBar, setDisplayBar] = useState<CandleBar | null>(null);
  const [prevClose, setPrevClose] = useState<number | null>(null);
  const [effectivePrecision, setEffectivePrecision] = useState<number>(pane.symbolInfo.precision);
  const effectivePrecisionRef = useRef(effectivePrecision);
  effectivePrecisionRef.current = effectivePrecision;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const isCompactRef = useRef(isCompact);
  isCompactRef.current = isCompact;
  const [maMuted, setMaMuted] = useState(false);
  const maMutedRef = useRef(maMuted);
  maMutedRef.current = maMuted;
  const [chartApi, setChartApi] = useState<IChartApi | null>(null);
  const [candleSeriesApi, setCandleSeriesApi] = useState<ISeriesApi<SeriesType> | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    price: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Bar Replay 상태 (바이낸스 / 미국주식 전용)
  const [replayPhase, setReplayPhase] = useState<'idle' | 'selecting' | 'paused' | 'playing'>('idle');
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replaySpeedMs, setReplaySpeedMs] = useState<number>(500);
  const [replayHoverX, setReplayHoverX] = useState<number | null>(null);
  const replayPhaseRef = useRef(replayPhase);
  replayPhaseRef.current = replayPhase;
  const replayIndexRef = useRef(replayIndex);
  replayIndexRef.current = replayIndex;
  const prevReplaySignalRef = useRef(replaySignal);

  const maSettingsRef = useRef(maSettings);
  maSettingsRef.current = maSettings;

  const { symbolInfo, timeframe, showMA, showVolume } = pane;
  const chartType: ChartType = pane.chartType ?? 'candles';
  const chartTypeRef = useRef<ChartType>(chartType);
  chartTypeRef.current = chartType;
  const showBB = Boolean(pane.showBB);
  const showIchimoku = Boolean(pane.showIchimoku);
  const showRSI = Boolean(pane.showRSI);
  const showADX = Boolean(pane.showADX);

  const indicatorFlagsRef = useRef({
    showVolume,
    showMA,
    showBB,
    showIchimoku,
    showRSI,
    showADX,
  });
  indicatorFlagsRef.current = {
    showVolume,
    showMA,
    showBB,
    showIchimoku,
    showRSI,
    showADX,
  };

  const symbolInfoRef = useRef(symbolInfo);
  symbolInfoRef.current = symbolInfo;
  const timeframeRef = useRef(timeframe);
  timeframeRef.current = timeframe;
  const isLiveRef = useRef(isLive);
  isLiveRef.current = isLive;
  const isLoadingOlderRef = useRef(false);
  const noMoreOlderRef = useRef(false);
  const lastOlderAttemptRef = useRef(0);
  const dirtyRealtimeBarsRef = useRef<Map<number, CandleBar>>(new Map());
  const [indicatorTick, setIndicatorTick] = useState(0);

  const drawIndicatorClouds = () => {
    const canvas = cloudCanvasRef.current;
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !container || !chart || !series) return;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const { showBB: bbOn, showIchimoku: ichiOn } = indicatorFlagsRef.current;
    if (!bbOn && !ichiOn) return;

    const timeScale = chart.timeScale();
    const rightAxisW = chart.priceScale('right').width();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, Math.max(0, w - rightAxisW), Math.max(0, h - 26));
    ctx.clip();

    if (bbOn && bbDataRef.current.length > 1) {
      const upperPts: { x: number; y: number }[] = [];
      const lowerPts: { x: number; y: number }[] = [];
      for (const pt of bbDataRef.current) {
        const x = timeScale.timeToCoordinate(pt.time as UTCTimestamp);
        const yU = series.priceToCoordinate(pt.upper);
        const yL = series.priceToCoordinate(pt.lower);
        if (x === null || yU === null || yL === null) continue;
        upperPts.push({ x, y: yU });
        lowerPts.push({ x, y: yL });
      }
      if (upperPts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(upperPts[0].x, upperPts[0].y);
        for (let i = 1; i < upperPts.length; i++) {
          ctx.lineTo(upperPts[i].x, upperPts[i].y);
        }
        for (let i = lowerPts.length - 1; i >= 0; i--) {
          ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(41, 98, 255, 0.06)';
        ctx.fill();
      }
    }

    if (ichiOn && ichimokuDataRef.current.spanA.length > 1) {
      const mapB = new Map<number, number>();
      for (const b of ichimokuDataRef.current.spanB) {
        mapB.set(b.time, b.value);
      }
      const pairs: { x: number; yA: number; yB: number; bullish: boolean }[] = [];
      for (const a of ichimokuDataRef.current.spanA) {
        const vB = mapB.get(a.time);
        if (vB === undefined) continue;
        const x = timeScale.timeToCoordinate(a.time as UTCTimestamp);
        const yA = series.priceToCoordinate(a.value);
        const yB = series.priceToCoordinate(vB);
        if (x === null || yA === null || yB === null) continue;
        pairs.push({ x, yA, yB, bullish: a.value >= vB });
      }
      const bullFill = 'rgba(8, 153, 129, 0.14)';
      const bearFill = 'rgba(242, 54, 69, 0.14)';

      for (let i = 0; i < pairs.length - 1; i++) {
        const p0 = pairs[i];
        const p1 = pairs[i + 1];
        if (p0.bullish === p1.bullish) {
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.yA);
          ctx.lineTo(p1.x, p1.yA);
          ctx.lineTo(p1.x, p1.yB);
          ctx.lineTo(p0.x, p0.yB);
          ctx.closePath();
          ctx.fillStyle = p0.bullish ? bullFill : bearFill;
          ctx.fill();
        } else {
          const denom = p1.yA - p0.yA - (p1.yB - p0.yB);
          const t = denom === 0 ? 0.5 : (p0.yB - p0.yA) / denom;
          const ix = p0.x + t * (p1.x - p0.x);
          const iy = p0.yA + t * (p1.yA - p0.yA);

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.yA);
          ctx.lineTo(ix, iy);
          ctx.lineTo(p0.x, p0.yB);
          ctx.closePath();
          ctx.fillStyle = p0.bullish ? bullFill : bearFill;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(ix, iy);
          ctx.lineTo(p1.x, p1.yA);
          ctx.lineTo(p1.x, p1.yB);
          ctx.closePath();
          ctx.fillStyle = p1.bullish ? bullFill : bearFill;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  };

  const formatCountdownText = (totalSec: number): string => {
    const s = Math.max(0, Math.floor(totalSec));
    if (s < 3600) {
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return `${mm}:${ss}`;
    }
    if (s < 86400) {
      const hh = String(Math.floor(s / 3600)).padStart(2, '0');
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return `${hh}:${mm}:${ss}`;
    }
    const days = Math.floor(s / 86400);
    const remH = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
    const remM = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    return `${days}D ${remH}:${remM}`;
  };

  const getActiveCandleCountdown = (
    barTimeSec: number,
    tf: Timeframe,
    source: DataSource
  ): string | null => {
    if (!isLiveRef.current || replayPhaseRef.current !== 'idle') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    let closeEpoch: number;
    if (tf === '1M') {
      const d = new Date(barTimeSec * 1000);
      closeEpoch = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0) / 1000);
    } else if (source !== 'BINANCE' && tf === '1d') {
      closeEpoch = barTimeSec + 23400;
    } else {
      closeEpoch = barTimeSec + TIMEFRAME_SECONDS[tf];
    }
    const remaining = closeEpoch - nowSec;
    if (source === 'BINANCE') {
      if (remaining < -3) return null;
      return formatCountdownText(Math.max(0, remaining));
    }
    if (remaining > 0) return formatCountdownText(remaining);
    if (remaining >= -3) return '00:00';
    return null;
  };

  const drawPriceScaleBadges = () => {
    const canvas = priceScaleCanvasRef.current;
    const container = containerRef.current;
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !container || !chart || !series) return;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const priceScaleWidth = chart.priceScale('right').width();
    const bars = barsRef.current;
    if (priceScaleWidth <= 4 || w <= 0 || h <= 0 || bars.length === 0) return;

    const precision = effectivePrecisionRef.current;
    const latest = bars[bars.length - 1];
    const maxPlotY = Math.max(40, h - 26);

    interface BadgeItem {
      kind: 'ma' | 'current';
      rawY: number;
      top: number;
      height: number;
      bg: string;
      text: string;
      subText?: string;
    }

    const items: BadgeItem[] = [];
    const showMaLabels =
      indicatorFlagsRef.current.showMA &&
      !maMutedRef.current &&
      !isCompactRef.current &&
      maSettingsRef.current.labelsOnPriceScale;

    if (showMaLabels) {
      for (const cfg of maSettingsRef.current.lines) {
        if (!cfg.visible || bars.length < cfg.period) continue;
        let sum = 0;
        for (let i = bars.length - cfg.period; i < bars.length; i++) {
          sum += bars[i].close;
        }
        const maVal = sum / cfg.period;
        const y = series.priceToCoordinate(maVal);
        if (y === null || !Number.isFinite(y) || y < -20 || y > maxPlotY + 20) continue;
        items.push({
          kind: 'ma',
          rawY: y,
          top: y - 9,
          height: 18,
          bg: cfg.color,
          text: formatPrice(maVal, precision),
        });
      }
    }

    const curY = series.priceToCoordinate(latest.close);
    if (curY !== null && Number.isFinite(curY)) {
      const countdown = getActiveCandleCountdown(
        latest.time,
        timeframeRef.current,
        symbolInfoRef.current.source
      );
      const height = countdown ? 31 : 18;
      items.push({
        kind: 'current',
        rawY: curY,
        top: curY - height / 2,
        height,
        bg: latest.close >= latest.open ? '#089981' : '#f23645',
        text: formatPrice(latest.close, precision),
        subText: countdown ?? undefined,
      });
    }

    const fontMain = "600 11px 'Inter', 'Noto Sans KR', 'Segoe UI', sans-serif";
    const fontSub = "600 10.5px 'Inter', 'Noto Sans KR', 'Segoe UI', sans-serif";
    ctx.font = fontMain;

    let neededW = Math.max(46, priceScaleWidth - 2);
    for (const item of items) {
      const textW = ctx.measureText(item.text).width;
      const subW = item.subText ? ctx.measureText(item.subText).width : 0;
      neededW = Math.max(neededW, Math.ceil(Math.max(textW, subW)) + 12);
    }

    const hoverY = crosshairHoverYRef.current;
    let hoverPriceText: string | null = null;
    if (hoverY !== null && hoverY >= 0 && hoverY <= maxPlotY) {
      const hp = series.coordinateToPrice(hoverY);
      if (hp !== null && Number.isFinite(hp)) {
        hoverPriceText = formatPrice(hp, precision);
        neededW = Math.max(neededW, Math.ceil(ctx.measureText(hoverPriceText).width) + 12);
      }
    }

    const boxW = Math.min(neededW, Math.max(priceScaleWidth - 2, 96));
    const boxX = w - boxW - 1;

    // Resolve overlaps keeping current price closest to its true Y coordinate
    const placed: BadgeItem[] = [];
    const ordered = [
      ...items.filter((i) => i.kind === 'current'),
      ...items.filter((i) => i.kind === 'ma').sort((a, b) => a.rawY - b.rawY),
    ];

    const clampTop = (t: number, bh: number) => Math.max(1, Math.min(maxPlotY - bh - 1, t));
    const overlapsAny = (top: number, bh: number) =>
      placed.some((p) => top < p.top + p.height + 1 && top + bh + 1 > p.top);

    for (const item of ordered) {
      const target = clampTop(item.top, item.height);
      let chosen = target;
      if (overlapsAny(chosen, item.height)) {
        let found = false;
        for (let step = 1; step <= 20; step++) {
          const down = clampTop(target + step * 4, item.height);
          if (!overlapsAny(down, item.height)) {
            chosen = down;
            found = true;
            break;
          }
          const up = clampTop(target - step * 4, item.height);
          if (!overlapsAny(up, item.height)) {
            chosen = up;
            found = true;
            break;
          }
        }
        if (!found) chosen = target;
      }
      item.top = chosen;
      placed.push(item);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(Math.max(0, w - Math.max(priceScaleWidth, boxW + 2)), 0, Math.max(priceScaleWidth, boxW + 2), maxPlotY);
    ctx.clip();

    const drawPill = (
      top: number,
      height: number,
      bg: string,
      text: string,
      subText?: string
    ) => {
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(boxX, Math.round(top), boxW, height, 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = fontMain;
      if (subText) {
        ctx.fillText(text, boxX + 6, Math.round(top + 9));
        ctx.font = fontSub;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.fillText(subText, boxX + 6, Math.round(top + 22.5));
      } else {
        ctx.fillText(text, boxX + 6, Math.round(top + height / 2 + 0.5));
      }
    };

    // Draw MA boxes first, then active price+timer box on top
    for (const item of placed) {
      if (item.kind === 'ma') {
        drawPill(item.top, item.height, item.bg, item.text);
      }
    }
    for (const item of placed) {
      if (item.kind === 'current') {
        drawPill(item.top, item.height, item.bg, item.text, item.subText);
      }
    }

    if (hoverPriceText !== null && hoverY !== null) {
      const hoverBg = themeRef.current === 'dark' ? '#2a2e39' : '#131722';
      const hoverTop = clampTop(hoverY - 9, 18);
      drawPill(hoverTop, 18, hoverBg, hoverPriceText);
    }

    ctx.restore();
  };

  const scheduleCloudRedraw = () => {
    if (cloudRafRef.current !== null) return;
    cloudRafRef.current = window.requestAnimationFrame(() => {
      cloudRafRef.current = null;
      drawIndicatorClouds();
      drawPriceScaleBadges();
    });
  };

  const applyScaleLayout = () => {
    const chart = chartRef.current;
    if (!chart) return;
    const { showVolume: volOn, showRSI: rsiOn, showADX: adxOn } = indicatorFlagsRef.current;
    const oscCount = (rsiOn ? 1 : 0) + (adxOn ? 1 : 0);

    if (oscCount === 0) {
      chart.priceScale('right').applyOptions({
        scaleMargins: { top: 0.1, bottom: volOn ? 0.22 : 0.06 },
      });
      volumeSeriesRef.current?.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
    } else if (oscCount === 1) {
      chart.priceScale('right').applyOptions({
        scaleMargins: { top: 0.08, bottom: volOn ? 0.36 : 0.26 },
      });
      volumeSeriesRef.current?.priceScale().applyOptions({
        scaleMargins: { top: 0.65, bottom: 0.23 },
      });
      if (rsiOn) {
        chart.priceScale('rsi').applyOptions({
          visible: true,
          scaleMargins: { top: 0.79, bottom: 0.02 },
        });
      }
      if (adxOn) {
        chart.priceScale('adx').applyOptions({
          visible: true,
          scaleMargins: { top: 0.79, bottom: 0.02 },
        });
      }
    } else {
      chart.priceScale('right').applyOptions({
        scaleMargins: { top: 0.06, bottom: volOn ? 0.48 : 0.4 },
      });
      volumeSeriesRef.current?.priceScale().applyOptions({
        scaleMargins: { top: 0.53, bottom: 0.38 },
      });
      chart.priceScale('rsi').applyOptions({
        visible: true,
        scaleMargins: { top: 0.64, bottom: 0.2 },
      });
      chart.priceScale('adx').applyOptions({
        visible: true,
        scaleMargins: { top: 0.82, bottom: 0.02 },
      });
    }

    if (!rsiOn) {
      chart.priceScale('rsi').applyOptions({ visible: false });
    }
    if (!adxOn) {
      chart.priceScale('adx').applyOptions({ visible: false });
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2000);
  };

  const createMainSeries = (
    chart: IChartApi,
    type: ChartType,
    precision: number
  ): ISeriesApi<SeriesType> => {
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
            const bars = barsRef.current;
            const c = chartRef.current;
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
  };

  const pushBarsToMainSeries = (
    series: ISeriesApi<SeriesType>,
    type: ChartType,
    bars: CandleBar[]
  ) => {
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
        haBarsRef.current = haBars;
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
  };

  const pushSingleBarToMainSeries = (
    series: ISeriesApi<SeriesType>,
    type: ChartType,
    bar: CandleBar,
    currentBars: CandleBar[]
  ) => {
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
        const haList = haBarsRef.current;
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
  };

  const resetChartView = () => {
    if (!chartRef.current) return;
    chartRef.current.priceScale('right').applyOptions({ autoScale: true });
    chartRef.current.timeScale().fitContent();
    onResetScale(pane.id);
  };

function getThemeChartOptions(theme: ThemeMode) {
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

  // 1) 차트 인스턴스 생성 및 리사이즈 관리 (테마/심볼 변경 시 차트를 파괴하지 않음)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const tvFontFamily =
      "-apple-system, BlinkMacSystemFont, 'Inter', 'Noto Sans KR', 'Segoe UI', Roboto, sans-serif";
    const themeOpts = getThemeChartOptions(theme);
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        ...themeOpts.layout,
        fontFamily: tvFontFamily,
        fontSize: 12,
      },
      grid: themeOpts.grid,
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          ...themeOpts.crosshair.vertLine,
          width: 1,
          style: 2,
        },
        horzLine: {
          ...themeOpts.crosshair.horzLine,
          width: 1,
          style: 2,
          labelVisible: false,
        },
      },
      rightPriceScale: {
        ...themeOpts.rightPriceScale,
        scaleMargins: { top: 0.12, bottom: showVolume ? 0.22 : 0.08 },
      },
      timeScale: {
        ...themeOpts.timeScale,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: number) => formatKstTime(time, false),
      },
      localization: {
        timeFormatter: (time: number) => formatKstTime(time, true),
      },
    });

    const initialType = chartTypeRef.current;
    mainSeriesTypeRef.current = initialType;
    const candleSeries = createMainSeries(chart, initialType, symbolInfo.precision);

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const maLines = maSettingsRef.current.lines.map((cfg) =>
      chart.addLineSeries({
        color: cfg.color,
        lineWidth: cfg.lineWidth,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
    );

    // Bollinger Bands (overlay on main 'right' price scale)
    const bbUpper = chart.addLineSeries({
      color: '#2962ff',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showBB,
    });
    const bbMiddle = chart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 1,
      lineStyle: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showBB,
    });
    const bbLower = chart.addLineSeries({
      color: '#2962ff',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showBB,
    });
    bbSeriesRef.current = { upper: bbUpper, middle: bbMiddle, lower: bbLower };

    // Ichimoku Cloud (5 overlay lines on 'right' price scale)
    const ichiTenkan = chart.addLineSeries({
      color: '#2962ff',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showIchimoku,
    });
    const ichiKijun = chart.addLineSeries({
      color: '#ef4444',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showIchimoku,
    });
    const ichiSpanA = chart.addLineSeries({
      color: '#089981',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showIchimoku,
    });
    const ichiSpanB = chart.addLineSeries({
      color: '#f23645',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showIchimoku,
    });
    const ichiChikou = chart.addLineSeries({
      color: '#10b981',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showIchimoku,
    });
    ichimokuSeriesRef.current = {
      tenkan: ichiTenkan,
      kijun: ichiKijun,
      spanA: ichiSpanA,
      spanB: ichiSpanB,
      chikou: ichiChikou,
    };

    // RSI (14) sub-scale
    const rsiLine = chart.addLineSeries({
      priceScaleId: 'rsi',
      color: '#7e57c2',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      visible: indicatorFlagsRef.current.showRSI,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      autoscaleInfoProvider: () => ({
        priceRange: { minValue: 0, maxValue: 100 },
      }),
    });
    rsiLine.createPriceLine({
      price: 70,
      color: 'rgba(120, 123, 134, 0.45)',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: false,
    });
    rsiLine.createPriceLine({
      price: 30,
      color: 'rgba(120, 123, 134, 0.45)',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: false,
    });
    rsiSeriesRef.current = rsiLine;

    // ADX / +DI / -DI (14) sub-scale
    const adxLine = chart.addLineSeries({
      priceScaleId: 'adx',
      color: '#f97316',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      visible: indicatorFlagsRef.current.showADX,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      autoscaleInfoProvider: (baseImpl: () => { priceRange?: { minValue: number; maxValue: number } } | null) => {
        const res = baseImpl();
        if (!res?.priceRange) return { priceRange: { minValue: 0, maxValue: 60 } };
        return {
          priceRange: { minValue: 0, maxValue: Math.max(40, res.priceRange.maxValue) },
        };
      },
    });
    adxLine.createPriceLine({
      price: 25,
      color: 'rgba(120, 123, 134, 0.45)',
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: false,
    });
    const plusDiLine = chart.addLineSeries({
      priceScaleId: 'adx',
      color: '#089981',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showADX,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });
    const minusDiLine = chart.addLineSeries({
      priceScaleId: 'adx',
      color: '#f23645',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      visible: indicatorFlagsRef.current.showADX,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });
    adxSeriesRef.current = { adx: adxLine, plusDI: plusDiLine, minusDI: minusDiLine };

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    maSeriesRefs.current = maLines;
    applyScaleLayout();
    setChartApi(chart);
    setCandleSeriesApi(candleSeries);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
          scheduleCloudRedraw();
        }
      }
    });
    ro.observe(el);

    let isDisposed = false;

    const triggerLoadOlder = (chainDepth = 0) => {
      if (isDisposed) return;
      const activeSymbol = symbolInfoRef.current;
      const activeTf = timeframeRef.current;
      const canLoadSource = activeSymbol.source === 'BINANCE' || isLiveRef.current;
      if (
        !canLoadSource ||
        replayPhaseRef.current !== 'idle' ||
        isLoadingOlderRef.current ||
        noMoreOlderRef.current ||
        barsRef.current.length === 0
      ) {
        return;
      }

      const now = Date.now();
      const cooldownMs = activeSymbol.source === 'BINANCE' ? 80 : 350;
      if (now - lastOlderAttemptRef.current < cooldownMs) return;
      lastOlderAttemptRef.current = now;

      const oldestTime = barsRef.current[0].time;
      const requestKey = `${activeSymbol.source}:${activeSymbol.symbol}:${activeTf}`;
      isLoadingOlderRef.current = true;
      setLoadingOlder(true);

      loadOlderCandles(activeSymbol, activeTf, oldestTime)
        .then((res) => {
          if (isDisposed) return;
          const currentKey = `${symbolInfoRef.current.source}:${symbolInfoRef.current.symbol}:${timeframeRef.current}`;
          if (currentKey !== requestKey || !res) return;

          if (!res.hasMore && res.bars.length === 0) {
            noMoreOlderRef.current = true;
            return;
          }

          const merged = mergeCandleBars(fullBarsRef.current, res.bars);
          const shiftCount = merged.findIndex((b) => b.time === oldestTime);
          if (shiftCount <= 0) {
            if (!res.hasMore || res.bars.length === 0) {
              noMoreOlderRef.current = true;
            }
            return;
          }

          const currentRange = chart.timeScale().getVisibleLogicalRange();
          fullBarsRef.current = merged;
          barsRef.current = [...merged];
          syncAllSeriesToChart(barsRef.current);

          if (currentRange) {
            chart.timeScale().setVisibleLogicalRange({
              from: currentRange.from + shiftCount,
              to: currentRange.to + shiftCount,
            });
          }

          if (!res.hasMore) {
            noMoreOlderRef.current = true;
            return;
          }

          const nextRange = chart.timeScale().getVisibleLogicalRange();
          if (nextRange && nextRange.from < 50 && chainDepth < 2) {
            const delay = activeSymbol.source === 'BINANCE' ? 40 : 380;
            window.setTimeout(() => triggerLoadOlder(chainDepth + 1), delay);
          }
        })
        .catch(() => {
          // Ignore transient network errors when scrolling left
        })
        .finally(() => {
          isLoadingOlderRef.current = false;
          if (!isDisposed) {
            setLoadingOlder(false);
          }
        });
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      scheduleCloudRedraw();
      if (!range || range.from >= 50) return;
      triggerLoadOlder(0);
    });

    chart.subscribeCrosshairMove((param) => {
      crosshairHoverYRef.current =
        param.point && Number.isFinite(param.point.y) ? param.point.y : null;
      scheduleCloudRedraw();
      if (isSyncingRef.current) return;

      if (!param.time || typeof param.time !== 'number') {
        const latest = barsRef.current[barsRef.current.length - 1] ?? null;
        setDisplayBar(latest);
        onCrosshairTimeChange(pane.id, null);
        return;
      }

      const hoveredTime = param.time;
      const bar = barsRef.current.find((b) => b.time === hoveredTime);
      if (bar) {
        setDisplayBar(bar);
      }
      onCrosshairTimeChange(pane.id, hoveredTime);
    });

    const ensureHistoryBackTo = async (targetSec: number, maxBatches: number) => {
      const activeSymbol = symbolInfoRef.current;
      const activeTf = timeframeRef.current;
      if (activeSymbol.source !== 'BINANCE' && !isLiveRef.current) return;
      if (barsRef.current.length === 0 || barsRef.current[0].time <= targetSec) return;
      if (isLoadingOlderRef.current || noMoreOlderRef.current) return;

      const requestKey = `${activeSymbol.source}:${activeSymbol.symbol}:${activeTf}`;
      isLoadingOlderRef.current = true;
      setLoadingOlder(true);
      try {
        for (let batch = 0; batch < maxBatches; batch++) {
          if (isDisposed || barsRef.current[0].time <= targetSec || noMoreOlderRef.current) {
            break;
          }
          const oldestTime = barsRef.current[0].time;
          const res = await loadOlderCandles(activeSymbol, activeTf, oldestTime);
          const currentKey = `${symbolInfoRef.current.source}:${symbolInfoRef.current.symbol}:${timeframeRef.current}`;
          if (isDisposed || currentKey !== requestKey || !res) break;
          if (res.bars.length === 0) {
            noMoreOlderRef.current = true;
            break;
          }
          const merged = mergeCandleBars(fullBarsRef.current, res.bars);
          const addedLeft = merged.findIndex((b) => b.time === oldestTime);
          fullBarsRef.current = merged;
          barsRef.current = [...merged];
          syncAllSeriesToChart(barsRef.current);
          if (!res.hasMore || addedLeft <= 0) {
            noMoreOlderRef.current = true;
            break;
          }
        }
      } catch {
        // Ignore transient network failures during jump
      } finally {
        isLoadingOlderRef.current = false;
        if (!isDisposed) {
          setLoadingOlder(false);
        }
      }
    };

    if (registerRangeHandler) {
      registerRangeHandler(pane.id, (cmd) => {
        if (cmd.type === 'auto-price') {
          chart.priceScale('right').applyOptions({ autoScale: true });
          scheduleCloudRedraw();
          return;
        }
        if (!barsRef.current.length) return;

        void (async () => {
          if (cmd.type === 'range') {
            if (cmd.days === 'all') {
              chart.priceScale('right').applyOptions({ autoScale: true });
              chart.timeScale().fitContent();
              scheduleCloudRedraw();
              return;
            }
            const curBars = barsRef.current;
            const lastTime = curBars[curBars.length - 1].time;
            let fromTime: number;
            if (cmd.days === 'ytd') {
              const kstNow = new Date(Date.now() + 9 * 3600 * 1000);
              fromTime = Math.floor(Date.UTC(kstNow.getUTCFullYear(), 0, 1, -9, 0, 0) / 1000);
            } else {
              fromTime = lastTime - cmd.days * 86400;
            }

            if (curBars[0].time > fromTime) {
              await ensureHistoryBackTo(fromTime, 6);
            }
            if (isDisposed || !barsRef.current.length) return;
            const bars = barsRef.current;
            const foundIdx = bars.findIndex((b) => b.time >= fromTime);
            const fromIdx = foundIdx === -1 ? 0 : Math.max(0, Math.min(foundIdx, bars.length - 3));
            chart.priceScale('right').applyOptions({ autoScale: true });
            chart.timeScale().setVisibleLogicalRange({
              from: fromIdx,
              to: bars.length + 1,
            });
            scheduleCloudRedraw();
            return;
          }

          if (cmd.type === 'goto-date') {
            if (barsRef.current[0].time > cmd.targetSec) {
              await ensureHistoryBackTo(cmd.targetSec, 10);
            }
            if (isDisposed || !barsRef.current.length) return;
            const bars = barsRef.current;
            let bestIdx = 0;
            let bestDiff = Infinity;
            for (let i = 0; i < bars.length; i++) {
              const diff = Math.abs(bars[i].time - cmd.targetSec);
              if (diff < bestDiff) {
                bestDiff = diff;
                bestIdx = i;
              }
            }
            const curRange = chart.timeScale().getVisibleLogicalRange();
            const curSpan = curRange ? Math.max(24, Math.min(180, curRange.to - curRange.from)) : 80;
            const half = Math.floor(curSpan / 2);
            const fromIdx = Math.max(0, bestIdx - half);
            const toIdx = Math.min(bars.length + 5, fromIdx + curSpan);
            chart.priceScale('right').applyOptions({ autoScale: true });
            chart.timeScale().setVisibleLogicalRange({ from: fromIdx, to: toIdx });
            const targetBar = bars[bestIdx];
            if (targetBar) {
              setDisplayBar(targetBar);
            }
            if (cmd.targetSec < bars[0].time) {
              showToast('조회 가능한 가장 과거 시점으로 이동했습니다.');
            }
            scheduleCloudRedraw();
            return;
          }

          if (cmd.type === 'goto-range') {
            if (barsRef.current[0].time > cmd.fromSec) {
              await ensureHistoryBackTo(cmd.fromSec, 10);
            }
            if (isDisposed || !barsRef.current.length) return;
            const bars = barsRef.current;
            const rawFrom = bars.findIndex((b) => b.time >= cmd.fromSec);
            const fromIdx = rawFrom === -1 ? 0 : rawFrom;
            let toIdx = bars.length - 1;
            for (let i = bars.length - 1; i >= 0; i--) {
              if (bars[i].time <= cmd.toSec) {
                toIdx = i;
                break;
              }
            }
            const safeFrom = Math.max(0, Math.min(fromIdx, Math.max(0, toIdx - 2)));
            const safeTo = Math.max(safeFrom + 2, toIdx);
            chart.priceScale('right').applyOptions({ autoScale: true });
            chart.timeScale().setVisibleLogicalRange({ from: safeFrom, to: safeTo + 1 });
            scheduleCloudRedraw();
          }
        })();
      });
    }

    document.fonts?.ready.then(() => {
      if (!isDisposed) {
        chart.applyOptions({
          layout: { fontFamily: tvFontFamily, fontSize: 12 },
        });
      }
    });

    const onPointerRedraw = () => scheduleCloudRedraw();
    const onPointerLeave = () => {
      crosshairHoverYRef.current = null;
      scheduleCloudRedraw();
    };
    el.addEventListener('pointermove', onPointerRedraw);
    el.addEventListener('pointerup', onPointerRedraw);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('wheel', onPointerRedraw, { passive: true });
    const countdownTimer = window.setInterval(scheduleCloudRedraw, 1000);

    return () => {
      isDisposed = true;
      window.clearInterval(countdownTimer);
      el.removeEventListener('pointermove', onPointerRedraw);
      el.removeEventListener('pointerup', onPointerRedraw);
      el.removeEventListener('pointerleave', onPointerLeave);
      el.removeEventListener('wheel', onPointerRedraw);
      if (cloudRafRef.current !== null) {
        window.cancelAnimationFrame(cloudRafRef.current);
        cloudRafRef.current = null;
      }
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      maSeriesRefs.current = [];
      bbSeriesRef.current = null;
      ichimokuSeriesRef.current = null;
      rsiSeriesRef.current = null;
      adxSeriesRef.current = null;
      alertPriceLinesRef.current = [];
      setChartApi(null);
      setCandleSeriesApi(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane.id]);

  // 다크/라이트 테마 전환 시 차트를 재생성하지 않고 옵션만 즉시 갱신 (기존 캔들/줌 유지)
  useEffect(() => {
    chartRef.current?.applyOptions(getThemeChartOptions(theme));
    scheduleCloudRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // 심볼 변경으로 소수점 자릿수(precision)가 바뀔 때 캔들/이평선 모두 priceFormat 갱신
  useEffect(() => {
    setEffectivePrecision(symbolInfo.precision);
  }, [symbolInfo.symbol, symbolInfo.precision]);

  useEffect(() => {
    const priceFormat = {
      type: 'price' as const,
      precision: effectivePrecision,
      minMove: 1 / Math.pow(10, effectivePrecision),
    };
    candleSeriesRef.current?.applyOptions({ priceFormat });
    maSeriesRefs.current.forEach((s) => s.applyOptions({ priceFormat }));
    scheduleCloudRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePrecision]);

  const syncExtraIndicatorsToChart = (bars: CandleBar[]) => {
    const flags = indicatorFlagsRef.current;

    if (bbSeriesRef.current) {
      bbSeriesRef.current.upper.applyOptions({ visible: flags.showBB });
      bbSeriesRef.current.middle.applyOptions({ visible: flags.showBB });
      bbSeriesRef.current.lower.applyOptions({ visible: flags.showBB });
      if (flags.showBB && bars.length > 0) {
        const bb = calculateBollingerBands(bars, 20, 2);
        bbDataRef.current = bb;
        bbSeriesRef.current.upper.setData(
          bb.map((p) => ({ time: p.time as UTCTimestamp, value: p.upper }))
        );
        bbSeriesRef.current.middle.setData(
          bb.map((p) => ({ time: p.time as UTCTimestamp, value: p.middle }))
        );
        bbSeriesRef.current.lower.setData(
          bb.map((p) => ({ time: p.time as UTCTimestamp, value: p.lower }))
        );
      } else {
        bbDataRef.current = [];
        bbSeriesRef.current.upper.setData([]);
        bbSeriesRef.current.middle.setData([]);
        bbSeriesRef.current.lower.setData([]);
      }
    }

    if (ichimokuSeriesRef.current) {
      const ichiRef = ichimokuSeriesRef.current;
      ichiRef.tenkan.applyOptions({ visible: flags.showIchimoku });
      ichiRef.kijun.applyOptions({ visible: flags.showIchimoku });
      ichiRef.spanA.applyOptions({ visible: flags.showIchimoku });
      ichiRef.spanB.applyOptions({ visible: flags.showIchimoku });
      ichiRef.chikou.applyOptions({ visible: flags.showIchimoku });

      if (flags.showIchimoku && bars.length > 0) {
        const stepSec = TIMEFRAME_SECONDS[timeframeRef.current] ?? 3600;
        const ichi = calculateIchimoku(bars, stepSec);
        ichimokuDataRef.current = ichi;
        ichiRef.tenkan.setData(
          ichi.tenkan.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
        ichiRef.kijun.setData(
          ichi.kijun.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
        ichiRef.spanA.setData(
          ichi.spanA.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
        ichiRef.spanB.setData(
          ichi.spanB.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
        ichiRef.chikou.setData(
          ichi.chikou.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
      } else {
        ichimokuDataRef.current = { tenkan: [], kijun: [], spanA: [], spanB: [], chikou: [] };
        ichiRef.tenkan.setData([]);
        ichiRef.kijun.setData([]);
        ichiRef.spanA.setData([]);
        ichiRef.spanB.setData([]);
        ichiRef.chikou.setData([]);
      }
    }

    if (rsiSeriesRef.current) {
      rsiSeriesRef.current.applyOptions({ visible: flags.showRSI });
      if (flags.showRSI && bars.length > 0) {
        const rsi = calculateRSI(bars, 14);
        rsiDataRef.current = rsi;
        rsiSeriesRef.current.setData(
          rsi.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
      } else {
        rsiDataRef.current = [];
        rsiSeriesRef.current.setData([]);
      }
    }

    if (adxSeriesRef.current) {
      adxSeriesRef.current.adx.applyOptions({ visible: flags.showADX });
      adxSeriesRef.current.plusDI.applyOptions({ visible: flags.showADX });
      adxSeriesRef.current.minusDI.applyOptions({ visible: flags.showADX });
      if (flags.showADX && bars.length > 0) {
        const adx = calculateADX(bars, 14);
        adxDataRef.current = adx;
        adxSeriesRef.current.adx.setData(
          adx.map((p) => ({ time: p.time as UTCTimestamp, value: p.adx }))
        );
        adxSeriesRef.current.plusDI.setData(
          adx.map((p) => ({ time: p.time as UTCTimestamp, value: p.plusDI }))
        );
        adxSeriesRef.current.minusDI.setData(
          adx.map((p) => ({ time: p.time as UTCTimestamp, value: p.minusDI }))
        );
      } else {
        adxDataRef.current = [];
        adxSeriesRef.current.adx.setData([]);
        adxSeriesRef.current.plusDI.setData([]);
        adxSeriesRef.current.minusDI.setData([]);
      }
    }

    setIndicatorTick((t) => t + 1);
    scheduleCloudRedraw();
  };

  // 2) 지표(Volume / MA / BB / Ichimoku / RSI / ADX) 및 스타일·레이아웃 동적 반영
  useEffect(() => {
    volumeSeriesRef.current?.applyOptions({ visible: showVolume });
    applyScaleLayout();

    const bars = barsRef.current;
    maSettings.lines.forEach((cfg, idx) => {
      const series = maSeriesRefs.current[idx];
      if (!series) return;
      series.applyOptions({
        color: cfg.color,
        lineWidth: cfg.lineWidth,
        visible: showMA && !maMuted && cfg.visible,
        lastValueVisible: false,
      });
      if (bars.length > 0) {
        const sma = calculateSMA(bars, cfg.period);
        series.setData(
          sma.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        );
      }
    });

    syncExtraIndicatorsToChart(bars);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMA, showVolume, showBB, showIchimoku, showRSI, showADX, maSettings, isCompact, timeframe]);

  // 가격축 모드(% / log / invert / auto) 반영
  useEffect(() => {
    const mode =
      pane.scaleMode === 'log'
        ? PriceScaleMode.Logarithmic
        : pane.scaleMode === 'percent'
        ? PriceScaleMode.Percentage
        : PriceScaleMode.Normal;
    chartRef.current?.priceScale('right').applyOptions({
      mode,
      invertScale: Boolean(pane.invertScale),
      autoScale: pane.autoScale !== false,
    });
    scheduleCloudRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane.scaleMode, pane.invertScale, pane.autoScale]);

  // 우클릭 메뉴 외부 클릭 닫기 및 활성 차트 탐색/리셋/알림 단축키
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu]);

  useEffect(() => {
    const chart = chartRef.current;
    const oldSeries = candleSeriesRef.current;
    if (!chart || !oldSeries || mainSeriesTypeRef.current === chartType) return;

    for (const pl of alertPriceLinesRef.current) {
      try {
        oldSeries.removePriceLine(pl);
      } catch {
        // Ignore
      }
    }
    alertPriceLinesRef.current = [];
    chart.removeSeries(oldSeries);

    const nextSeries = createMainSeries(chart, chartType, effectivePrecision);
    candleSeriesRef.current = nextSeries;
    mainSeriesTypeRef.current = chartType;
    setCandleSeriesApi(nextSeries);
    pushBarsToMainSeries(nextSeries, chartType, barsRef.current);
    scheduleCloudRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartType]);

  const syncAllSeriesToChart = (bars: CandleBar[]) => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;
    pushBarsToMainSeries(candleSeriesRef.current, chartTypeRef.current, bars);
    volumeSeriesRef.current.setData(
      bars.map((b) => ({
        time: b.time as UTCTimestamp,
        value: b.volume,
        color:
          b.close >= b.open
            ? 'rgba(8, 153, 129, 0.38)'
            : 'rgba(242, 54, 69, 0.38)',
      }))
    );
    maSettingsRef.current.lines.forEach((cfg, idx) => {
      const sma = calculateSMA(bars, cfg.period);
      maSeriesRefs.current[idx]?.setData(
        sma.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
    });
    syncExtraIndicatorsToChart(bars);
  };

  const appendSingleBarToChart = (bar: CandleBar, currentBars: CandleBar[]) => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;
    pushSingleBarToMainSeries(candleSeriesRef.current, chartTypeRef.current, bar, currentBars);
    volumeSeriesRef.current.update({
      time: bar.time as UTCTimestamp,
      value: bar.volume,
      color:
        bar.close >= bar.open
          ? 'rgba(8, 153, 129, 0.38)'
          : 'rgba(242, 54, 69, 0.38)',
    });
    maSettingsRef.current.lines.forEach((cfg, idx) => {
      if (currentBars.length >= cfg.period) {
        const slice = currentBars.slice(-cfg.period);
        const avg = slice.reduce((acc, b) => acc + b.close, 0) / cfg.period;
        maSeriesRefs.current[idx]?.update({
          time: bar.time as UTCTimestamp,
          value: Number(avg.toFixed(8)),
        });
      }
    });

    const flags = indicatorFlagsRef.current;
    if (flags.showBB || flags.showIchimoku || flags.showRSI || flags.showADX) {
      const tail = currentBars.length > 1500 ? currentBars.slice(-1500) : currentBars;
      syncExtraIndicatorsToChart(tail);
    } else {
      scheduleCloudRedraw();
    }
  };

  const enterReplaySelect = () => {
    if (symbolInfo.source === 'KIS') {
      showToast('리플레이는 바이낸스 코인과 미국주식에서만 지원됩니다.');
      return;
    }
    if (fullBarsRef.current.length < 3) {
      showToast('리플레이할 캔들 데이터가 아직 충분하지 않습니다.');
      return;
    }
    barsRef.current = [...fullBarsRef.current];
    syncAllSeriesToChart(barsRef.current);
    const last = barsRef.current[barsRef.current.length - 1] ?? null;
    setDisplayBar(last);
    setPrevClose(barsRef.current[barsRef.current.length - 2]?.close ?? last?.open ?? null);
    chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
    setReplayPhase('selecting');
    onReplayActiveChange(pane.id, true);
  };

  const exitReplay = () => {
    setReplayPhase('idle');
    setReplayHoverX(null);
    onReplayActiveChange(pane.id, false);
    if (fullBarsRef.current.length > 0) {
      barsRef.current = [...fullBarsRef.current];
      syncAllSeriesToChart(barsRef.current);
      const last = barsRef.current[barsRef.current.length - 1] ?? null;
      setDisplayBar(last);
      setPrevClose(barsRef.current[barsRef.current.length - 2]?.close ?? last?.open ?? null);
      chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      chartRef.current?.timeScale().fitContent();
    }
  };

  const stepReplayForward = () => {
    const full = fullBarsRef.current;
    const nextIdx = replayIndexRef.current + 1;
    if (nextIdx >= full.length) {
      setReplayPhase('paused');
      showToast('리플레이가 마지막 봉에 도달했습니다.');
      return;
    }
    const nextBar = full[nextIdx];
    barsRef.current = [...barsRef.current, nextBar];
    appendSingleBarToChart(nextBar, barsRef.current);
    setReplayIndex(nextIdx);
    setDisplayBar(nextBar);
    setPrevClose(barsRef.current[barsRef.current.length - 2]?.close ?? nextBar.open);
  };

  useEffect(() => {
    if (replaySignal === prevReplaySignalRef.current) return;
    prevReplaySignalRef.current = replaySignal;
    if (replayPhaseRef.current === 'idle') {
      enterReplaySelect();
    } else {
      exitReplay();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replaySignal]);

  useEffect(() => {
    if (replayPhase !== 'playing') return;
    const id = setInterval(stepReplayForward, replaySpeedMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayPhase, replaySpeedMs]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape' && replayPhaseRef.current === 'selecting') {
        e.preventDefault();
        exitReplay();
        return;
      }
      if (
        e.code === 'Space' &&
        (replayPhaseRef.current === 'paused' || replayPhaseRef.current === 'playing')
      ) {
        e.preventDefault();
        setReplayPhase((p) => (p === 'playing' ? 'paused' : 'playing'));
        return;
      }

      const lower = e.key.toLowerCase();
      if (e.altKey && !e.ctrlKey && lower === 'r') {
        e.preventDefault();
        resetChartView();
      } else if (e.altKey && !e.ctrlKey && lower === 'a') {
        e.preventDefault();
        const price = displayBar?.close ?? 0;
        if (onRequestCreateAlert) {
          onRequestCreateAlert(symbolInfo, price);
        } else {
          showToast(`${symbolInfo.displaySymbol} @ ${formatPrice(price, effectivePrecision)} 알림 추가`);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const ts = chartRef.current?.timeScale();
        const range = ts?.getVisibleLogicalRange();
        if (!ts || !range) return;
        e.preventDefault();
        const step = (e.ctrlKey || e.metaKey ? 15 : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
        ts.setVisibleLogicalRange({
          from: range.from + step,
          to: range.to + step,
        });
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const ts = chartRef.current?.timeScale();
        const range = ts?.getVisibleLogicalRange();
        if (!ts || !range) return;
        e.preventDefault();
        const span = range.to - range.from;
        const delta = span * 0.15 * (e.key === 'ArrowUp' ? 1 : -1);
        if (span - delta * 2 >= 5) {
          ts.setVisibleLogicalRange({
            from: range.from + delta,
            to: range.to - delta,
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, displayBar, symbolInfo, effectivePrecision]);

  // 3) 심볼/타임프레임 변경 시 캐시 즉시 렌더 + 증분 동기화 + 실시간 스트림 연결
  useEffect(() => {
    let cancelled = false;
    let unsubscribe = () => {};
    let liveSessionFlag = false;
    noMoreOlderRef.current = false;
    isLoadingOlderRef.current = false;
    setLoadingOlder(false);
    dirtyRealtimeBarsRef.current.clear();

    const flushDirtyRealtimeBars = () => {
      if (!liveSessionFlag || dirtyRealtimeBarsRef.current.size === 0) return;
      const batch = Array.from(dirtyRealtimeBarsRef.current.values());
      dirtyRealtimeBarsRef.current.clear();
      void upsertCachedCandles(symbolInfo, timeframe, batch, true);
    };

    const flushTimer = window.setInterval(flushDirtyRealtimeBars, 15000);
    window.addEventListener('beforeunload', flushDirtyRealtimeBars);

    const applySeriesBars = (
      rawBars: CandleBar[],
      liveFlag: boolean,
      shouldFit: boolean
    ): CandleBar[] => {
      // lightweight-charts는 엄격한 오름차순(중복 없음) time을 요구하므로 방어적으로 정렬·중복제거
      const dedupMap = new Map<number, CandleBar>();
      for (const b of rawBars) {
        if (Number.isFinite(b.time) && Number.isFinite(b.close)) {
          dedupMap.set(b.time, b);
        }
      }
      const bars = Array.from(dedupMap.values()).sort((a, b) => a.time - b.time);

      fullBarsRef.current = bars;
      barsRef.current = [...bars];
      const nextPrecision = resolvePrecision(bars, symbolInfo.precision);
      setEffectivePrecision(nextPrecision);
      const priceFormat = {
        type: 'price' as const,
        precision: nextPrecision,
        minMove: 1 / Math.pow(10, nextPrecision),
      };
      candleSeriesRef.current?.applyOptions({ priceFormat });
      maSeriesRefs.current.forEach((s) => s.applyOptions({ priceFormat }));

      setIsLive(liveFlag);
      syncAllSeriesToChart(bars);

      const last = bars[bars.length - 1] ?? null;
      const prev = bars[bars.length - 2]?.close ?? last?.open ?? null;
      setDisplayBar(last);
      setPrevClose(prev);
      if (last && prev !== null && onLatestPrice) {
        onLatestPrice(symbolInfo.symbol, last, prev);
      }

      if (shouldFit) {
        // 종목 변경 시 이전 종목의 수동 세로축 범위/배율이 남아있지 않도록 autoScale 및 시간축 즉시 재맞춤
        applyScaleLayout();
        chartRef.current?.priceScale('right').applyOptions({
          autoScale: true,
        });
        chartRef.current?.timeScale().fitContent();
        scheduleCloudRedraw();
      }
      return bars;
    };

    const run = async () => {
      setLoading(true);
      setErrorMsg(null);
      setReplayPhase('idle');
      setReplayHoverX(null);
      onReplayActiveChange(pane.id, false);
      barsRef.current = [];
      fullBarsRef.current = [];
      setDisplayBar(null);
      candleSeriesRef.current?.setData([]);
      volumeSeriesRef.current?.setData([]);
      maSeriesRefs.current.forEach((s) => s.setData([]));

      let renderedFromCache = false;
      try {
        const { bars: rawBars, isLive: liveFlag } = await loadCandles(symbolInfo, timeframe, {
          onCachedBars: (cachedBars) => {
            if (cancelled || cachedBars.length === 0) return;
            renderedFromCache = true;
            applySeriesBars(cachedBars, true, true);
            setLoading(false);
          },
        });
        if (cancelled) return;

        liveSessionFlag = liveFlag;
        const bars = applySeriesBars(rawBars, liveFlag, !renderedFromCache);
        const last = bars[bars.length - 1] ?? null;
        setLoading(false);
        onInitialBarsLoaded?.(pane.id);

        unsubscribe = subscribeRealtimeBars(
          symbolInfo,
          timeframe,
          last ?? undefined,
          liveFlag,
          (incomingBar) => {
            if (cancelled || !candleSeriesRef.current || !volumeSeriesRef.current) return;

            // 리플레이 중일 때도 전체 원본(fullBarsRef)에는 실시간 틱을 조용히 반영해둠
            const fullBars = fullBarsRef.current;
            const lastFull = fullBars[fullBars.length - 1];
            if (lastFull && incomingBar.time === lastFull.time) {
              fullBars[fullBars.length - 1] = incomingBar;
            } else if (!lastFull || incomingBar.time > lastFull.time) {
              fullBars.push(incomingBar);
            } else {
              return;
            }

            if (liveFlag) {
              dirtyRealtimeBarsRef.current.set(incomingBar.time, incomingBar);
            }

            if (replayPhaseRef.current !== 'idle') return;

            barsRef.current = [...fullBars];
            appendSingleBarToChart(incomingBar, barsRef.current);

            setDisplayBar(incomingBar);
            if (onLatestPrice) {
              const basePrev = barsRef.current[barsRef.current.length - 2]?.close ?? incomingBar.open;
              onLatestPrice(symbolInfo.symbol, incomingBar, basePrev);
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setLoading(false);
          setErrorMsg(err instanceof Error ? err.message : '차트 로드 실패');
        }
      }
    };

    run();
    return () => {
      cancelled = true;
      window.clearInterval(flushTimer);
      window.removeEventListener('beforeunload', flushDirtyRealtimeBars);
      flushDirtyRealtimeBars();
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolInfo.symbol, symbolInfo.source, timeframe, reloadNonce]);

  // 4) 다른 차트 패인으로부터의 십자선 동기화 수신
  useEffect(() => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    if (!chart || !series) return;
    if (!syncCrosshair || syncedSourceId === pane.id) return;

    isSyncingRef.current = true;
    try {
      if (syncedTime === null) {
        chart.clearCrosshairPosition();
      } else {
        const match = barsRef.current.find((b) => b.time === syncedTime);
        if (match) {
          chart.setCrosshairPosition(match.close, match.time as UTCTimestamp, series);
          setDisplayBar(match);
        }
      }
    } finally {
      isSyncingRef.current = false;
    }
  }, [syncedTime, syncedSourceId, syncCrosshair, pane.id]);

  // 활성 알림 가격선 표시
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;
    for (const pl of alertPriceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // Ignore if series was reset
      }
    }
    alertPriceLinesRef.current = [];
    for (const alert of activeAlerts) {
      const pl = series.createPriceLine({
        price: alert.targetPrice,
        color: '#f59e0b',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: '🔔',
      });
      alertPriceLinesRef.current.push(pl);
    }
  }, [activeAlerts, candleSeriesApi, symbolInfo.symbol, symbolInfo.source]);

  const maValues = useMemo(() => {
    const bars = barsRef.current;
    if (!bars.length || !displayBar) return [];
    const idx = bars.findIndex((b) => b.time === displayBar.time);
    const endIdx = idx >= 0 ? idx : bars.length - 1;
    return maSettings.lines.map((cfg) => {
      if (!cfg.visible || endIdx + 1 < cfg.period) return { ...cfg, value: undefined };
      let sum = 0;
      for (let i = endIdx - cfg.period + 1; i <= endIdx; i++) {
        sum += bars[i].close;
      }
      return { ...cfg, value: sum / cfg.period };
    });
  }, [displayBar, maSettings]);

  // maMuted 변경 시 실제 차트 라인 가시성 반영
  useEffect(() => {
    maSettings.lines.forEach((cfg, idx) => {
      maSeriesRefs.current[idx]?.applyOptions({
        visible: showMA && !maMuted && cfg.visible,
      });
    });
    scheduleCloudRedraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maMuted, showMA, maSettings]);

  const extraLegendValues = useMemo(() => {
    const t = displayBar?.time;
    const bbPt = t !== undefined ? bbDataRef.current.find((p) => p.time === t) : bbDataRef.current[bbDataRef.current.length - 1];
    const rsiPt = t !== undefined ? rsiDataRef.current.find((p) => p.time === t) : rsiDataRef.current[rsiDataRef.current.length - 1];
    const adxPt = t !== undefined ? adxDataRef.current.find((p) => p.time === t) : adxDataRef.current[adxDataRef.current.length - 1];
    const ichiT = t !== undefined ? ichimokuDataRef.current.tenkan.find((p) => p.time === t) : undefined;
    const ichiK = t !== undefined ? ichimokuDataRef.current.kijun.find((p) => p.time === t) : undefined;
    const ichiA = t !== undefined ? ichimokuDataRef.current.spanA.find((p) => p.time === t) : undefined;
    const ichiB = t !== undefined ? ichimokuDataRef.current.spanB.find((p) => p.time === t) : undefined;
    return { bbPt, rsiPt, adxPt, ichiT, ichiK, ichiA, ichiB };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayBar, indicatorTick, showBB, showRSI, showADX, showIchimoku]);

  const changeInfo = useMemo(() => {
    if (!displayBar) return { diff: 0, pct: 0, isUp: true };
    const base = prevClose ?? displayBar.open;
    const diff = displayBar.close - displayBar.open;
    const pct = base ? (diff / displayBar.open) * 100 : 0;
    return { diff, pct, isUp: displayBar.close >= displayBar.open };
  }, [displayBar, prevClose]);

  const tfLabel =
    timeframe === '1d'
      ? 'D'
      : timeframe === '1w'
      ? 'W'
      : timeframe === '1M'
      ? '1M'
      : timeframe;
  const priceColor = changeInfo.isUp ? 'var(--mcv-up)' : 'var(--mcv-down)';

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    onSelectPane(pane.id);
    const rect = containerRef.current?.getBoundingClientRect();
    let clickedPrice = displayBar?.close ?? 0;
    if (rect && candleSeriesRef.current) {
      const localY = e.clientY - rect.top;
      const p = candleSeriesRef.current.coordinateToPrice(localY);
      if (p !== null) clickedPrice = p;
    }
    const menuW = 280;
    const menuH = 145;
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - menuW - 8),
      y: Math.min(e.clientY, window.innerHeight - menuH - 8),
      price: clickedPrice,
    });
  };

  return (
    <div
      className={`mcv-pane ${isActive ? 'active-pane' : ''}`}
      onMouseDown={() => onSelectPane(pane.id)}
      onContextMenu={handleContextMenu}
    >
      <div ref={containerRef} className="mcv-pane-canvas" />
      <canvas
        ref={cloudCanvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />

      <DrawingOverlay
        chart={chartApi}
        candleSeries={candleSeriesApi}
        containerEl={containerRef.current}
        barsRef={barsRef}
        precision={effectivePrecision}
        isActive={isActive}
        drawings={drawings}
        copiedDrawing={copiedDrawing}
        toolbarState={toolbarState}
        selectedSticker={selectedSticker}
        onChangeDrawings={onChangeDrawings}
        onCommitHistory={onCommitHistory}
        onCopyDrawing={onCopyDrawing}
        onResetToCursor={onResetToCursor}
      />

      <canvas
        ref={priceScaleCanvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 4,
        }}
      />

      {/* 우측 상단 통화 배지 */}
      <div className="mcv-currency-badge">{symbolInfo.currency}</div>

      {/* 좌측 상단 차트 범례 오버레이 */}
      <div className="mcv-pane-overlay">
        <div className="mcv-legend-row">
          <button
            className="mcv-legend-title"
            onClick={(e) => {
              e.stopPropagation();
              onOpenSymbolSearch(pane.id);
            }}
            title="클릭하여 심볼 변경"
          >
            <SymbolIcon symbolInfo={symbolInfo} size={18} />
            <span>
              {symbolInfo.name} · {tfLabel} · {symbolInfo.exchange}
            </span>
          </button>

          <span
            className="mcv-status-pill"
            style={{
              background: isLive ? 'rgba(8, 153, 129, 0.12)' : 'rgba(245, 158, 11, 0.15)',
              color: isLive ? 'var(--mcv-up)' : '#d97706',
            }}
            title={
              isLive
                ? '실시간 시세 연결됨'
                : 'KIS API 키 미설정 - 데모 데이터 표시중 (.env에 키 입력 시 실데이터 전환)'
            }
          >
            <span
              className="mcv-status-dot"
              style={{ background: isLive ? 'var(--mcv-up)' : '#d97706' }}
            />
            {isLive ? 'Open' : 'Demo'}
          </span>

          {loadingOlder && (
            <span
              className="mcv-status-pill"
              style={{
                background: 'rgba(41, 98, 255, 0.12)',
                color: 'var(--mcv-accent)',
              }}
            >
              과거 봉 불러오는 중...
            </span>
          )}

          {displayBar && !isCompact && (
            <div className="mcv-ohlc-row">
              <span>
                <span className="mcv-ohlc-label">O</span>
                <span style={{ color: priceColor }}>
                  {formatPrice(displayBar.open, effectivePrecision)}
                </span>
              </span>
              <span>
                <span className="mcv-ohlc-label">H</span>
                <span style={{ color: priceColor }}>
                  {formatPrice(displayBar.high, effectivePrecision)}
                </span>
              </span>
              <span>
                <span className="mcv-ohlc-label">L</span>
                <span style={{ color: priceColor }}>
                  {formatPrice(displayBar.low, effectivePrecision)}
                </span>
              </span>
              <span>
                <span className="mcv-ohlc-label">C</span>
                <span style={{ color: priceColor }}>
                  {formatPrice(displayBar.close, effectivePrecision)}
                </span>
              </span>
              <span style={{ color: priceColor }}>
                {changeInfo.diff >= 0 ? '+' : ''}
                {formatPrice(changeInfo.diff, effectivePrecision)} ({changeInfo.pct >= 0 ? '+' : ''}
                {changeInfo.pct.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>

        {/* 거래량 & MA 값 표시 */}
        {displayBar && !isCompact && (
          <div className="mcv-ma-row">
            {showVolume && (
              <span>
                <span style={{ color: 'var(--mcv-text-muted)' }}>Vol · {symbolInfo.displaySymbol} </span>
                <span style={{ color: priceColor }}>{formatVolume(displayBar.volume)}</span>
              </span>
            )}
            {showMA && (
              <div
                className="mcv-ma-legend-wrap"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <span
                  style={{
                    color: maMuted ? 'var(--mcv-text-muted)' : 'var(--mcv-text)',
                    fontWeight: 500,
                    opacity: maMuted ? 0.6 : 1,
                  }}
                >
                  MAs
                </span>
                {maSettings.inputsInStatusLine && (
                  <span style={{ color: 'var(--mcv-text-muted)', fontSize: 10.5 }}>
                    ({maSettings.lines.map((l) => l.period).join(', ')})
                  </span>
                )}

                {/* 호버 시 나타나는 MAs 액션 바 */}
                <div className="mcv-ma-hover-bar">
                  <button
                    type="button"
                    className="mcv-ma-hover-btn"
                    onClick={() => setMaMuted((v) => !v)}
                    title={maMuted ? '이평선 표시' : '이평선 숨기기'}
                  >
                    {maMuted ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    className="mcv-ma-hover-btn"
                    onClick={() => onOpenMaSettings('style')}
                    title="이평선 설정 (색상·단위일수)"
                  >
                    <Settings size={13} />
                  </button>
                  <button
                    type="button"
                    className="mcv-ma-hover-btn"
                    onClick={() => onOpenMaSettings('inputs')}
                    title="단위일수 설정 (Inputs)"
                    style={{ fontSize: 11, fontWeight: 700 }}
                  >
                    {'{}'}
                  </button>
                  <button
                    type="button"
                    className="mcv-ma-hover-btn"
                    onClick={() => onToggleMA(pane.id)}
                    title="지표 제거"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {maSettings.valuesInStatusLine && !maMuted && (
                  <span className="mcv-ma-values-inline">
                    {maValues.map(
                      (m) =>
                        m.visible && (
                          <span key={m.id} style={{ color: m.color, marginRight: 6 }}>
                            {m.value !== undefined ? formatPrice(m.value, effectivePrecision) : '-'}
                          </span>
                        )
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {!isCompact && (showBB || showIchimoku || showRSI || showADX) && (
          <div className="mcv-ma-row" style={{ gap: 10 }}>
            {showBB && (
              <span>
                <span style={{ color: 'var(--mcv-text)', fontWeight: 500 }}>BB (20, 2) </span>
                <span style={{ color: '#2962ff' }}>
                  {extraLegendValues.bbPt
                    ? formatPrice(extraLegendValues.bbPt.upper, effectivePrecision)
                    : '-'}
                </span>{' '}
                <span style={{ color: '#f59e0b' }}>
                  {extraLegendValues.bbPt
                    ? formatPrice(extraLegendValues.bbPt.middle, effectivePrecision)
                    : '-'}
                </span>{' '}
                <span style={{ color: '#2962ff' }}>
                  {extraLegendValues.bbPt
                    ? formatPrice(extraLegendValues.bbPt.lower, effectivePrecision)
                    : '-'}
                </span>
              </span>
            )}
            {showIchimoku && (
              <span>
                <span style={{ color: 'var(--mcv-text)', fontWeight: 500 }}>일목균형표 </span>
                <span style={{ color: '#2962ff' }}>
                  {extraLegendValues.ichiT
                    ? formatPrice(extraLegendValues.ichiT.value, effectivePrecision)
                    : '-'}
                </span>{' '}
                <span style={{ color: '#ef4444' }}>
                  {extraLegendValues.ichiK
                    ? formatPrice(extraLegendValues.ichiK.value, effectivePrecision)
                    : '-'}
                </span>{' '}
                <span style={{ color: '#089981' }}>
                  {extraLegendValues.ichiA
                    ? formatPrice(extraLegendValues.ichiA.value, effectivePrecision)
                    : '-'}
                </span>{' '}
                <span style={{ color: '#f23645' }}>
                  {extraLegendValues.ichiB
                    ? formatPrice(extraLegendValues.ichiB.value, effectivePrecision)
                    : '-'}
                </span>
              </span>
            )}
            {showRSI && (
              <span>
                <span style={{ color: 'var(--mcv-text)', fontWeight: 500 }}>RSI (14) </span>
                <span style={{ color: '#7e57c2', fontWeight: 600 }}>
                  {extraLegendValues.rsiPt ? extraLegendValues.rsiPt.value.toFixed(2) : '-'}
                </span>
              </span>
            )}
            {showADX && (
              <span>
                <span style={{ color: 'var(--mcv-text)', fontWeight: 500 }}>ADX (14) </span>
                <span style={{ color: '#f97316', fontWeight: 600 }}>
                  {extraLegendValues.adxPt ? extraLegendValues.adxPt.adx.toFixed(2) : '-'}
                </span>{' '}
                <span style={{ color: '#089981' }}>
                  +DI {extraLegendValues.adxPt ? extraLegendValues.adxPt.plusDI.toFixed(2) : '-'}
                </span>{' '}
                <span style={{ color: '#f23645' }}>
                  -DI {extraLegendValues.adxPt ? extraLegendValues.adxPt.minusDI.toFixed(2) : '-'}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {loading && <div className="mcv-pane-loading">시세 불러오는 중...</div>}
      {errorMsg && (
        <div className="mcv-pane-loading" style={{ color: 'var(--mcv-down)' }}>
          {errorMsg}
        </div>
      )}

      {/* 차트 우클릭 컨텍스트 메뉴 (가격복사 / 리셋 차트 / 알림 추가) */}
      {contextMenu && (
        <div
          className="mcv-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="mcv-context-item"
            onClick={() => {
              resetChartView();
              setContextMenu(null);
            }}
          >
            <span className="mcv-context-item-left">
              <RotateCcw size={15} />
              <span>Reset chart view</span>
            </span>
            <span className="mcv-context-shortcut">Alt + R</span>
          </button>

          <div className="mcv-context-sep" />

          <button
            type="button"
            className="mcv-context-item"
            onClick={async () => {
              const formatted = formatPrice(contextMenu.price, effectivePrecision);
              const raw = contextMenu.price.toFixed(effectivePrecision);
              try {
                await navigator.clipboard.writeText(raw);
              } catch {
                // Fallback ignored
              }
              setContextMenu(null);
              showToast(`가격 복사됨: ${formatted}`);
            }}
          >
            <span className="mcv-context-item-left">
              <Copy size={15} />
              <span>Copy price {formatPrice(contextMenu.price, effectivePrecision)}</span>
            </span>
          </button>

          <div className="mcv-context-sep" />

          <button
            type="button"
            className="mcv-context-item"
            onClick={() => {
              const targetPrice = contextMenu.price;
              setContextMenu(null);
              if (onRequestCreateAlert) {
                onRequestCreateAlert(symbolInfo, targetPrice);
              }
            }}
          >
            <span className="mcv-context-item-left">
              <AlarmPlus size={15} />
              <span>
                Add alert on {symbolInfo.displaySymbol} at{' '}
                {formatPrice(contextMenu.price, effectivePrecision)}...
              </span>
            </span>
            <span className="mcv-context-shortcut">Alt + A</span>
          </button>
        </div>
      )}

      {toastMsg && <div className="mcv-toast">{toastMsg}</div>}

      {/* 바 리플레이 시점 선택 오버레이 */}
      {replayPhase === 'selecting' && (
        <div
          className="mcv-replay-select-layer"
          onMouseDown={(e) => e.stopPropagation()}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setReplayHoverX(e.clientX - rect.left);
          }}
          onMouseLeave={() => setReplayHoverX(null)}
          onClick={(e) => {
            e.stopPropagation();
            const chart = chartRef.current;
            const full = fullBarsRef.current;
            if (!chart || full.length < 3) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const logical = chart.timeScale().coordinateToLogical(x);
            const rawIdx = logical !== null ? Math.round(logical) : Math.floor(full.length / 2);
            const idx = Math.max(1, Math.min(full.length - 2, rawIdx));
            const sliced = full.slice(0, idx + 1);
            barsRef.current = sliced;
            syncAllSeriesToChart(sliced);
            const last = sliced[sliced.length - 1];
            setDisplayBar(last);
            setPrevClose(sliced[sliced.length - 2]?.close ?? last.open);
            setReplayIndex(idx);
            setReplayHoverX(null);
            setReplayPhase('paused');
            chart.priceScale('right').applyOptions({ autoScale: true });
          }}
        >
          <div className="mcv-replay-banner">
            리플레이를 시작할 시점의 캔들을 클릭하세요 (ESC 취소)
          </div>
          {replayHoverX !== null && (
            <>
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: replayHoverX,
                  right: 0,
                  background: 'rgba(41, 98, 255, 0.08)',
                  pointerEvents: 'none',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: replayHoverX,
                  width: 0,
                  borderLeft: '1.5px dashed #2962ff',
                  pointerEvents: 'none',
                }}
              />
            </>
          )}
        </div>
      )}

      {/* 바 리플레이 재생 컨트롤 바 */}
      {(replayPhase === 'paused' || replayPhase === 'playing') && (
        <div
          className="mcv-replay-bar"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="mcv-btn"
            onClick={enterReplaySelect}
            title="시작 시점 다시 선택"
          >
            <Crosshair size={14} />
            <span style={{ fontSize: 12 }}>Jump to</span>
          </button>

          <div className="mcv-sep" />

          <button
            type="button"
            className="mcv-btn"
            onClick={() => setReplayPhase((p) => (p === 'playing' ? 'paused' : 'playing'))}
            title={replayPhase === 'playing' ? '일시정지 (Space)' : '재생 (Space)'}
            style={{ color: 'var(--mcv-accent)' }}
          >
            {replayPhase === 'playing' ? <Pause size={15} /> : <Play size={15} />}
          </button>

          <button
            type="button"
            className="mcv-btn"
            onClick={() => {
              setReplayPhase('paused');
              stepReplayForward();
            }}
            title="1봉 전진"
          >
            <StepForward size={15} />
          </button>

          <select
            value={replaySpeedMs}
            onChange={(e) => setReplaySpeedMs(Number(e.target.value))}
            className="mcv-ma-select"
            style={{ height: 26, fontSize: 11.5 }}
            title="재생 배속"
          >
            <option value={2000}>0.5x</option>
            <option value={1000}>1x</option>
            <option value={500}>2x</option>
            <option value={250}>4x</option>
            <option value={100}>10x</option>
          </select>

          <span className="mcv-replay-meta">
            {replayIndex + 1} / {fullBarsRef.current.length}
            {displayBar ? ` · ${formatKstTime(displayBar.time, true)}` : ''}
          </span>

          <button
            type="button"
            className="mcv-btn"
            onClick={exitReplay}
            title="리플레이 종료 (실시간 차트 복귀)"
            style={{ padding: '0 6px', color: 'var(--mcv-down)' }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
};
