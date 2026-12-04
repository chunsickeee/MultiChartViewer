import { LayoutPreset, SymbolInfo, Timeframe } from '../types/chart';

export const PRESET_SYMBOLS: SymbolInfo[] = [
  // Binance Spot Crypto
  {
    symbol: 'BTCUSDT',
    displaySymbol: 'BTCUSDT',
    name: 'Bitcoin / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 2,
  },
  {
    symbol: 'ETHUSDT',
    displaySymbol: 'ETHUSDT',
    name: 'Ethereum / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 2,
  },
  {
    symbol: 'SOLUSDT',
    displaySymbol: 'SOLUSDT',
    name: 'Solana / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 2,
  },
  {
    symbol: 'XRPUSDT',
    displaySymbol: 'XRPUSDT',
    name: 'XRP / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 4,
  },
  {
    symbol: 'BNBUSDT',
    displaySymbol: 'BNBUSDT',
    name: 'BNB / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 2,
  },
  {
    symbol: 'DOGEUSDT',
    displaySymbol: 'DOGEUSDT',
    name: 'Dogecoin / TetherUS',
    source: 'BINANCE',
    exchange: 'Binance',
    currency: 'USDT',
    precision: 5,
  },
];

export type TimeframeCategory = 'MINUTES' | 'HOURS' | 'DAYS';

export interface TimeframeOption {
  value: Timeframe;
  label: string;
  fullLabel: string;
  category: TimeframeCategory;
}

export const TIMEFRAMES: TimeframeOption[] = [
  { value: '1m', label: '1m', fullLabel: '1 minute', category: 'MINUTES' },
  { value: '3m', label: '3m', fullLabel: '3 minutes', category: 'MINUTES' },
  { value: '5m', label: '5m', fullLabel: '5 minutes', category: 'MINUTES' },
  { value: '15m', label: '15m', fullLabel: '15 minutes', category: 'MINUTES' },
  { value: '30m', label: '30m', fullLabel: '30 minutes', category: 'MINUTES' },
  { value: '1h', label: '1h', fullLabel: '1 hour', category: 'HOURS' },
  { value: '2h', label: '2h', fullLabel: '2 hours', category: 'HOURS' },
  { value: '4h', label: '4h', fullLabel: '4 hours', category: 'HOURS' },
  { value: '6h', label: '6h', fullLabel: '6 hours', category: 'HOURS' },
  { value: '12h', label: '12h', fullLabel: '12 hours', category: 'HOURS' },
  { value: '1d', label: 'D', fullLabel: '1 day', category: 'DAYS' },
  { value: '1w', label: 'W', fullLabel: '1 week', category: 'DAYS' },
  { value: '1M', label: 'M', fullLabel: '1 month', category: 'DAYS' },
];

export const DEFAULT_FAVORITE_TIMEFRAMES: Timeframe[] = [
  '5m',
  '15m',
  '1h',
  '4h',
  '1d',
  '1w',
];

export const LAYOUT_PRESETS: LayoutPreset[] = [
  { id: '1x1', label: '단일 차트 (1×1)', cols: 1, rows: 1, count: 1 },
  { id: '1x2', label: '좌우 분할 (1×2)', cols: 2, rows: 1, count: 2 },
  { id: '2x1', label: '상하 분할 (2×1)', cols: 1, rows: 2, count: 2 },
  { id: '2x2', label: '4분할 (2×2)', cols: 2, rows: 2, count: 4 },
  { id: '2x3', label: '6분할 (2×3)', cols: 3, rows: 2, count: 6 },
];
