export type DataSource = 'BINANCE' | 'YAHOO_US' | 'YAHOO_KR' | 'KIS' | 'KIS_US';

export type Timeframe =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '1d'
  | '1w'
  | '1M';

export type LayoutType = '1x1' | '1x2' | '2x1' | '2x2' | '2x3';

export type ThemeMode = 'light' | 'dark';

export interface SymbolInfo {
  symbol: string;
  displaySymbol: string;
  name: string;
  source: DataSource;
  exchange: string;
  exchangeCode?: 'NAS' | 'NYS' | 'AMS';
  currency: string;
  precision: number;
}

export interface CandleBar {
  /** Unix timestamp in seconds (UTC) for lightweight-charts */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MaLineConfig {
  id: string;
  period: number;
  color: string;
  lineWidth: 1 | 2 | 3 | 4;
  visible: boolean;
}

export interface MaSettingsConfig {
  lines: MaLineConfig[];
  labelsOnPriceScale: boolean;
  valuesInStatusLine: boolean;
  inputsInStatusLine: boolean;
}

export type ScaleModeType = 'normal' | 'log' | 'percent';

export type ChartType =
  | 'bars'
  | 'candles'
  | 'hollow_candles'
  | 'line'
  | 'line_markers'
  | 'step_line'
  | 'area'
  | 'baseline'
  | 'columns'
  | 'heikin_ashi';

export type ChartNavCommand =
  | { type: 'auto-price' }
  | { type: 'range'; days: number | 'all' | 'ytd' }
  | { type: 'goto-date'; targetSec: number }
  | { type: 'goto-range'; fromSec: number; toSec: number };

export interface ChartPaneConfig {
  id: string;
  symbolInfo: SymbolInfo;
  timeframe: Timeframe;
  chartType?: ChartType;
  showVolume: boolean;
  showMA: boolean;
  showBB?: boolean;
  showIchimoku?: boolean;
  showRSI?: boolean;
  showADX?: boolean;
  scaleMode?: ScaleModeType;
  invertScale?: boolean;
  autoScale?: boolean;
}

/**
 * Where the bars currently on screen came from.
 * - `live`: fresh data from the provider (real-time updates attached)
 * - `cached`: real historical data from the local cache, but the provider could not be reached
 * - `demo`: simulated data (KIS keys not configured) — never used for alerts
 */
export type MarketDataMode = 'live' | 'cached' | 'demo';

export interface TickerQuote {
  symbol: string;
  last: number;
  change: number;
  changePercent: number;
  volume: number;
  /** True only for real, fresh provider prices. Alerts ignore quotes where this is false. */
  isLive: boolean;
}

export interface LayoutPreset {
  id: LayoutType;
  label: string;
  cols: number;
  rows: number;
  count: number;
}

export type WatchlistEntry =
  | { kind: 'symbol'; symbolInfo: SymbolInfo }
  | { kind: 'section'; id: string; title: string; collapsed?: boolean };

export type AlertCondition = 'crossing' | 'crossing_up' | 'crossing_down';
export type AlertFrequency = 'once' | 'every_time';
export type AlertStatus = 'active' | 'stopped' | 'triggered';

export interface PriceAlert {
  id: string;
  symbolInfo: SymbolInfo;
  condition: AlertCondition;
  targetPrice: number;
  frequency: AlertFrequency;
  status: AlertStatus;
  message?: string;
  createdAt: number;
  lastTriggeredAt?: number;
}

export interface AlertLogEntry {
  id: string;
  alertId: string;
  symbolInfo: SymbolInfo;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
  triggeredAt: number;
  message?: string;
}
