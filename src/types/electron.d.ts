import { CandleBar, SymbolInfo, TickerQuote, Timeframe } from './chart';

export interface ElectronKisStatus {
  configured: boolean;
  isPaper: boolean;
  /** Stored keys could not be decrypted on this PC/user account and must be re-entered. */
  needsReentry?: boolean;
  /** OS-level encryption was unavailable, so keys are stored in plaintext. */
  insecureStorage?: boolean;
}

export interface ElectronKisConfigInput {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}

export interface ElectronBinanceCatalogResponse {
  symbols: SymbolInfo[];
  updatedAt: number;
  fromCache: boolean;
}

export interface ElectronCandleCacheKey {
  source: string;
  symbol: string;
  timeframe: Timeframe;
}

export interface ElectronCandleCacheEntry {
  version: number;
  source: string;
  symbol: string;
  timeframe: string;
  updatedAt: number;
  bars: CandleBar[];
}

export interface ElectronTrayPrefs {
  minimizeToTray: boolean;
  closeToTray: boolean;
}

export type ElectronUpdaterStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'ready'
  | 'error';

export interface ElectronUpdaterState {
  status: ElectronUpdaterStatusKind;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  publishedAt?: string;
  assetName?: string;
  assetSize?: number;
  downloadPercent?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
  isPackaged: boolean;
  lastCheckedAt?: number;
}

export interface ElectronUpdaterPrefs {
  autoCheckUpdates: boolean;
}

export interface ElectronYahooChartResponse {
  bars: CandleBar[];
  meta: {
    symbol: string;
    currency?: string;
    exchangeName?: string;
    shortName?: string;
    regularMarketPrice?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    regularMarketVolume?: number;
  };
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  app: {
    onFlushRequest: (handler: () => Promise<void> | void) => () => void;
  };
  state: {
    getAll: () => Promise<Record<string, string>>;
    set: (key: string, rawJson: string) => Promise<void>;
  };
  kis: {
    getStatus: () => Promise<ElectronKisStatus>;
    saveConfig: (config: ElectronKisConfigInput) => Promise<ElectronKisStatus>;
    getDailyChart: (
      symbol: string,
      period: 'D' | 'W' | 'M' | 'Y',
      startDate?: string,
      endDate?: string
    ) => Promise<unknown>;
    getMinuteChart: (symbol: string, hour: string) => Promise<unknown>;
    getDailyMinuteChart: (symbol: string, dateYmd: string, hour: string) => Promise<unknown>;
    getQuote: (symbol: string) => Promise<unknown>;
    getUsDailyChart: (
      symbol: string,
      excd: 'NAS' | 'NYS' | 'AMS',
      gubn: '0' | '1' | '2',
      bymd?: string
    ) => Promise<unknown>;
    getUsMinuteChart: (
      symbol: string,
      excd: 'NAS' | 'NYS' | 'AMS',
      nmin: string,
      keyb?: string
    ) => Promise<unknown>;
    getUsQuote: (symbol: string, excd: 'NAS' | 'NYS' | 'AMS') => Promise<unknown>;
  };
  candleCache: {
    get: (key: ElectronCandleCacheKey) => Promise<ElectronCandleCacheEntry | null>;
    upsert: (key: ElectronCandleCacheKey, bars: CandleBar[]) => Promise<number>;
    replace: (key: ElectronCandleCacheKey, bars: CandleBar[]) => Promise<number>;
    clear: (key?: ElectronCandleCacheKey) => Promise<void>;
  };
  binance: {
    getKlines: (
      symbol: string,
      interval: string,
      limit: number,
      range?: { startTime?: number; endTime?: number }
    ) => Promise<CandleBar[]>;
    getTickers: (symbols: string[]) => Promise<Record<string, TickerQuote>>;
  };
  symbolCatalog: {
    getBinance: (forceRefresh?: boolean) => Promise<ElectronBinanceCatalogResponse>;
  };
  yahoo: {
    searchSymbols: (
      query: string,
      market?: 'ALL' | 'YAHOO_US' | 'YAHOO_KR'
    ) => Promise<SymbolInfo[]>;
    getChart: (
      symbol: string,
      interval: string,
      params: { range?: string; period1?: number; period2?: number }
    ) => Promise<ElectronYahooChartResponse>;
    getQuotes: (symbols: string[]) => Promise<Record<string, TickerQuote>>;
  };
  windowControls: {
    reloadApp: () => Promise<boolean>;
    setTheme: (theme: 'light' | 'dark') => Promise<'light' | 'dark'>;
    openExternal: (url: string) => Promise<boolean>;
    toggleFullscreen: () => Promise<boolean>;
    minimizeToTray: () => Promise<boolean>;
    getTrayPrefs: () => Promise<ElectronTrayPrefs>;
    saveTrayPrefs: (prefs: Partial<ElectronTrayPrefs>) => Promise<ElectronTrayPrefs>;
  };
  notifications: {
    sendAlert: (payload: { title: string; body: string }) => Promise<boolean>;
  };
  updater: {
    getState: () => Promise<ElectronUpdaterState | null>;
    getPrefs: () => Promise<ElectronUpdaterPrefs>;
    savePrefs: (prefs: Partial<ElectronUpdaterPrefs>) => Promise<ElectronUpdaterPrefs>;
    check: () => Promise<ElectronUpdaterState>;
    download: () => Promise<ElectronUpdaterState>;
    install: () => Promise<{ ok: boolean; message?: string }>;
    onStatus: (callback: (state: ElectronUpdaterState) => void) => () => void;
  };
}

declare global {
  interface Window {
    /** Always present at runtime: the app refuses to start outside Electron (see main.tsx). */
    electronAPI: ElectronAPI;
  }
}

export {};
