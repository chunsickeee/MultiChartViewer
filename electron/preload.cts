import { contextBridge, ipcRenderer } from 'electron';

export interface KisConfigInput {
  appKey: string;
  appSecret: string;
  isPaper: boolean;
}

export interface CandleCacheKeyInput {
  source: string;
  symbol: string;
  timeframe: string;
}

export interface CachedCandleBarInput {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BinanceConfigInput {
  apiKey: string;
  apiSecret: string;
  useTestnet?: boolean;
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  kis: {
    getStatus: () => ipcRenderer.invoke('kis:status'),
    saveConfig: (config: KisConfigInput) => ipcRenderer.invoke('kis:save-config', config),
    getDailyChart: (
      symbol: string,
      period: 'D' | 'W' | 'M' | 'Y',
      startDate?: string,
      endDate?: string
    ) => ipcRenderer.invoke('kis:daily-chart', symbol, period, startDate, endDate),
    getMinuteChart: (symbol: string, hour: string) =>
      ipcRenderer.invoke('kis:minute-chart', symbol, hour),
    getDailyMinuteChart: (symbol: string, dateYmd: string, hour: string) =>
      ipcRenderer.invoke('kis:daily-minute-chart', symbol, dateYmd, hour),
    getQuote: (symbol: string) => ipcRenderer.invoke('kis:quote', symbol),
    getUsDailyChart: (
      symbol: string,
      excd: 'NAS' | 'NYS' | 'AMS',
      gubn: '0' | '1' | '2',
      bymd = ''
    ) => ipcRenderer.invoke('kis:us-daily-chart', symbol, excd, gubn, bymd),
    getUsMinuteChart: (
      symbol: string,
      excd: 'NAS' | 'NYS' | 'AMS',
      nmin: string,
      keyb = ''
    ) => ipcRenderer.invoke('kis:us-minute-chart', symbol, excd, nmin, keyb),
    getUsQuote: (symbol: string, excd: 'NAS' | 'NYS' | 'AMS') =>
      ipcRenderer.invoke('kis:us-quote', symbol, excd),
  },
  candleCache: {
    get: (key: CandleCacheKeyInput) => ipcRenderer.invoke('cache:get-candles', key),
    upsert: (key: CandleCacheKeyInput, bars: CachedCandleBarInput[], isLive: boolean) =>
      ipcRenderer.invoke('cache:upsert-candles', key, bars, isLive),
    clear: (key?: CandleCacheKeyInput) => ipcRenderer.invoke('cache:clear-candles', key),
  },
  binance: {
    getStatus: () => ipcRenderer.invoke('binance:status'),
    saveConfig: (config: BinanceConfigInput) => ipcRenderer.invoke('binance:save-config', config),
  },
  symbolCatalog: {
    getBinance: (forceRefresh = false) => ipcRenderer.invoke('catalog:binance', forceRefresh),
  },
  yahoo: {
    searchSymbols: (query: string, market: 'ALL' | 'YAHOO_US' | 'YAHOO_KR' = 'ALL') =>
      ipcRenderer.invoke('yahoo:search', query, market),
    getChart: (
      symbol: string,
      interval: string,
      params: { range?: string; period1?: number; period2?: number }
    ) => ipcRenderer.invoke('yahoo:chart', symbol, interval, params),
    getQuotes: (symbols: string[]) => ipcRenderer.invoke('yahoo:quotes', symbols),
  },
  windowControls: {
    reloadApp: () => ipcRenderer.invoke('window:reload'),
    setTheme: (theme: 'light' | 'dark') => ipcRenderer.invoke('window:set-theme', theme),
    openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
    toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
    minimizeToTray: () => ipcRenderer.invoke('window:minimize-to-tray'),
    getTrayPrefs: () => ipcRenderer.invoke('tray:get-prefs'),
    saveTrayPrefs: (prefs: { minimizeToTray?: boolean; closeToTray?: boolean }) =>
      ipcRenderer.invoke('tray:save-prefs', prefs),
  },
  notifications: {
    sendAlert: (payload: { title: string; body: string }) =>
      ipcRenderer.invoke('notify:alert', payload),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:get-state'),
    getPrefs: () => ipcRenderer.invoke('updater:get-prefs'),
    savePrefs: (prefs: { autoCheckUpdates?: boolean }) =>
      ipcRenderer.invoke('updater:save-prefs', prefs),
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    install: () => ipcRenderer.invoke('updater:install'),
    onStatus: (callback: (state: unknown) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: unknown) => callback(state);
      ipcRenderer.on('updater:status', listener);
      return () => {
        ipcRenderer.removeListener('updater:status', listener);
      };
    },
  },
});
