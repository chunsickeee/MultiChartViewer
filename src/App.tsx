import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_FAVORITE_TIMEFRAMES, LAYOUT_PRESETS, PRESET_SYMBOLS, TIMEFRAMES } from './data/symbols';
import {
  AlertCondition,
  AlertFrequency,
  AlertLogEntry,
  CandleBar,
  ChartNavCommand,
  ChartPaneConfig,
  ChartType,
  LayoutType,
  MaSettingsConfig,
  PriceAlert,
  SymbolInfo,
  ThemeMode,
  TickerQuote,
  Timeframe,
  WatchlistEntry,
} from './types/chart';
import { fetchBinanceTickers, subscribeBinanceWatchlistTickers } from './services/binanceApi';
import { TIMEFRAME_SECONDS } from './services/candleCache';
import { fetchKisQuote, fetchKisUsQuote } from './services/kisApi';
import { loadSymbolCatalog } from './services/symbolCatalog';
import { fetchYahooQuotes } from './services/yahooApi';
import { TopToolbar } from './components/TopToolbar';
import { LeftDrawingToolbar } from './components/LeftDrawingToolbar';
import { ChartGrid } from './components/ChartGrid';
import { RightPanelMode, WatchlistPanel } from './components/WatchlistPanel';
import { SymbolSearchModal } from './components/SymbolSearchModal';
import { KisSettingsModal, SettingsTab } from './components/KisSettingsModal';
import { DEFAULT_MA_SETTINGS, MaSettingsModal } from './components/MaSettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { BottomBar, ChartRangeKey } from './components/BottomBar';
import { GoToDateModal } from './components/GoToDateModal';
import { CreateAlertModal, formatAlertConditionLabel } from './components/CreateAlertModal';
import { formatPrice } from './utils/indicators';
import { DrawingObject, DrawingToolId, ToolbarControlState } from './types/drawings';
import { ElectronUpdaterState } from './types/electron';

const DRAWINGS_STORAGE_KEY = 'mcv_drawings_v1';
const LEGACY_DRAWINGS_STORAGE_KEY = 'tv_drawings_v1';
const MA_SETTINGS_STORAGE_KEY = 'mcv_ma_settings_v1';
const LEGACY_MA_SETTINGS_STORAGE_KEY = 'tv_ma_settings_v1';
const WATCHLIST_STORAGE_KEY = 'mcv_watchlist_symbols_v2';
const LEGACY_WATCHLIST_V2_STORAGE_KEY = 'tv_watchlist_symbols_v2';
const LEGACY_WATCHLIST_V1_STORAGE_KEY = 'tv_watchlist_symbols_v1';
const LEGACY_DEMO_STOCK_KEYS = new Set([
  'KIS_US:AAPL',
  'KIS_US:TSLA',
  'KIS_US:NVDA',
  'KIS_US:MSFT',
  'KIS_US:AMZN',
  'KIS_US:QQQ',
  'KIS:005930',
  'KIS:000660',
  'KIS:005380',
  'KIS:035420',
  'KIS:035720',
  'KIS:373220',
]);
const FAVORITE_TF_STORAGE_KEY = 'mcv_favorite_timeframes_v1';
const LEGACY_FAVORITE_TF_STORAGE_KEY = 'tv_favorite_timeframes_v1';
const ALERTS_STORAGE_KEY = 'mcv_alerts_v1';
const LEGACY_ALERTS_STORAGE_KEY = 'tv_alerts_v1';
const ALERT_LOGS_STORAGE_KEY = 'mcv_alert_logs_v1';
const LEGACY_ALERT_LOGS_STORAGE_KEY = 'tv_alert_logs_v1';
const WORKSPACE_STORAGE_KEY = 'mcv_workspace_state_v1';
const LEGACY_WORKSPACE_STORAGE_KEY = 'mhd_workspace_state_v1';

function getStorageWithFallback(primaryKey: string, ...legacyKeys: string[]): string | null {
  const current = localStorage.getItem(primaryKey);
  if (current !== null) return current;
  for (const key of legacyKeys) {
    const legacy = localStorage.getItem(key);
    if (legacy !== null) return legacy;
  }
  return null;
}

const VALID_LAYOUTS = new Set<LayoutType>(['1x1', '1x2', '2x1', '2x2', '2x3']);
const VALID_CHART_TYPES = new Set<ChartType>([
  'bars',
  'candles',
  'hollow_candles',
  'line',
  'line_markers',
  'step_line',
  'area',
  'baseline',
  'columns',
  'heikin_ashi',
]);

interface SavedWorkspaceState {
  theme: ThemeMode;
  layout: LayoutType;
  panes: ChartPaneConfig[];
  activePaneId: string;
  syncCrosshair: boolean;
  syncTimeframe: boolean;
  rightPanelMode: RightPanelMode;
  selectedSticker: string;
  cursorMode: ToolbarControlState['cursorMode'];
  longPressTooltip: boolean;
  magnet: boolean;
  stayInDrawingMode: boolean;
  lockAll: boolean;
  hideAll: boolean;
}

function cursorModeToToolId(mode: ToolbarControlState['cursorMode']): DrawingToolId {
  switch (mode) {
    case 'dot':
      return 'cursor_dot';
    case 'arrow':
      return 'cursor_arrow';
    case 'demonstration':
      return 'cursor_demo';
    case 'magic':
      return 'cursor_magic';
    default:
      return 'cursor_cross';
  }
}

function isValidSymbolInfo(raw: unknown): raw is SymbolInfo {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  return (
    typeof s.symbol === 'string' &&
    s.symbol.length > 0 &&
    typeof s.displaySymbol === 'string' &&
    typeof s.name === 'string' &&
    typeof s.source === 'string' &&
    typeof s.exchange === 'string' &&
    typeof s.currency === 'string' &&
    typeof s.precision === 'number'
  );
}

function loadSavedAlerts(): PriceAlert[] {
  try {
    const raw = getStorageWithFallback(ALERTS_STORAGE_KEY, LEGACY_ALERTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as PriceAlert[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedAlertLogs(): AlertLogEntry[] {
  try {
    const raw = getStorageWithFallback(ALERT_LOGS_STORAGE_KEY, LEGACY_ALERT_LOGS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as AlertLogEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const VALID_TIMEFRAMES = new Set<Timeframe>(TIMEFRAMES.map((t) => t.value));

function loadSavedFavoriteTimeframes(): Timeframe[] {
  try {
    const raw = getStorageWithFallback(FAVORITE_TF_STORAGE_KEY, LEGACY_FAVORITE_TF_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITE_TIMEFRAMES;
    const parsed = JSON.parse(raw) as unknown[];
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (v): v is Timeframe => typeof v === 'string' && VALID_TIMEFRAMES.has(v as Timeframe)
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_FAVORITE_TIMEFRAMES;
}

function loadSavedWatchlist(): WatchlistEntry[] {
  try {
    const rawPrimary = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    const rawLegacyV2 = rawPrimary ? null : localStorage.getItem(LEGACY_WATCHLIST_V2_STORAGE_KEY);
    const isMigratingFromV1 = !rawPrimary && !rawLegacyV2;
    const raw =
      rawPrimary ?? rawLegacyV2 ?? localStorage.getItem(LEGACY_WATCHLIST_V1_STORAGE_KEY);
    if (!raw) {
      return PRESET_SYMBOLS.map((symbolInfo) => ({ kind: 'symbol', symbolInfo }));
    }
    const parsed = JSON.parse(raw) as unknown[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const normalized: WatchlistEntry[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        if (obj.kind === 'section' && typeof obj.id === 'string') {
          normalized.push({
            kind: 'section',
            id: obj.id,
            title: typeof obj.title === 'string' ? obj.title : 'Section',
            collapsed: Boolean(obj.collapsed),
          });
        } else if (obj.kind === 'symbol' && obj.symbolInfo) {
          const sym = obj.symbolInfo as SymbolInfo;
          if (isMigratingFromV1 && LEGACY_DEMO_STOCK_KEYS.has(`${sym.source}:${sym.symbol}`)) {
            continue;
          }
          normalized.push({
            kind: 'symbol',
            symbolInfo: sym,
          });
        } else if (typeof obj.symbol === 'string' && typeof obj.source === 'string') {
          const sym = item as SymbolInfo;
          if (isMigratingFromV1 && LEGACY_DEMO_STOCK_KEYS.has(`${sym.source}:${sym.symbol}`)) {
            continue;
          }
          normalized.push({
            kind: 'symbol',
            symbolInfo: sym,
          });
        }
      }
      if (normalized.length > 0) return normalized;
    }
  } catch {
    // Fallback to preset symbols
  }
  return PRESET_SYMBOLS.map((symbolInfo) => ({ kind: 'symbol', symbolInfo }));
}

function loadSavedDrawings(): Record<string, DrawingObject[]> {
  try {
    const raw = getStorageWithFallback(DRAWINGS_STORAGE_KEY, LEGACY_DRAWINGS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DrawingObject[]>) : {};
  } catch {
    return {};
  }
}

function loadSavedMaSettings(): MaSettingsConfig {
  try {
    const raw = getStorageWithFallback(MA_SETTINGS_STORAGE_KEY, LEGACY_MA_SETTINGS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MaSettingsConfig) : DEFAULT_MA_SETTINGS;
  } catch {
    return DEFAULT_MA_SETTINGS;
  }
}

function findPreset(symbol: string): SymbolInfo {
  return PRESET_SYMBOLS.find((s) => s.symbol === symbol) ?? PRESET_SYMBOLS[0];
}

const DEFAULT_PANES: ChartPaneConfig[] = [
  { id: 'pane-1', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
  { id: 'pane-2', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
  { id: 'pane-3', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
  { id: 'pane-4', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
  { id: 'pane-5', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
  { id: 'pane-6', symbolInfo: findPreset('BTCUSDT'), timeframe: '5m', showVolume: true, showMA: true },
];

function loadSavedWorkspace(): SavedWorkspaceState {
  const defaults: SavedWorkspaceState = {
    theme: 'light',
    layout: '1x1',
    panes: DEFAULT_PANES,
    activePaneId: 'pane-1',
    syncCrosshair: true,
    syncTimeframe: false,
    rightPanelMode: 'watchlist',
    selectedSticker: '🚀',
    cursorMode: 'cross',
    longPressTooltip: false,
    magnet: false,
    stayInDrawingMode: false,
    lockAll: false,
    hideAll: false,
  };
  try {
    const raw = getStorageWithFallback(WORKSPACE_STORAGE_KEY, LEGACY_WORKSPACE_STORAGE_KEY);
    if (!raw) return defaults;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return defaults;

    const theme: ThemeMode = obj.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);

    const layout: LayoutType =
      typeof obj.layout === 'string' && VALID_LAYOUTS.has(obj.layout as LayoutType)
        ? (obj.layout as LayoutType)
        : '1x1';

    let panes = DEFAULT_PANES;
    if (Array.isArray(obj.panes) && obj.panes.length > 0) {
      const rawPanes = obj.panes as unknown[];
      panes = DEFAULT_PANES.map((fallback, idx) => {
        const candidate = rawPanes[idx] as Record<string, unknown> | undefined;
        if (!candidate || typeof candidate !== 'object') return fallback;
        const symbolInfo = isValidSymbolInfo(candidate.symbolInfo)
          ? candidate.symbolInfo
          : fallback.symbolInfo;
        const timeframe =
          typeof candidate.timeframe === 'string' &&
          VALID_TIMEFRAMES.has(candidate.timeframe as Timeframe)
            ? (candidate.timeframe as Timeframe)
            : fallback.timeframe;
        const chartType =
          typeof candidate.chartType === 'string' &&
          VALID_CHART_TYPES.has(candidate.chartType as ChartType)
            ? (candidate.chartType as ChartType)
            : undefined;
        const scaleMode =
          candidate.scaleMode === 'log' ||
          candidate.scaleMode === 'percent' ||
          candidate.scaleMode === 'normal'
            ? candidate.scaleMode
            : undefined;
        return {
          id: fallback.id,
          symbolInfo,
          timeframe,
          chartType,
          showVolume: candidate.showVolume !== false,
          showMA: candidate.showMA !== false,
          showBB: Boolean(candidate.showBB),
          showIchimoku: Boolean(candidate.showIchimoku),
          showRSI: Boolean(candidate.showRSI),
          showADX: Boolean(candidate.showADX),
          scaleMode,
          invertScale: Boolean(candidate.invertScale),
          autoScale: candidate.autoScale !== false,
        };
      });
    }

    const presetCount = LAYOUT_PRESETS.find((l) => l.id === layout)?.count ?? 1;
    const activePaneIdx = panes.findIndex((p) => p.id === obj.activePaneId);
    const activePaneId =
      activePaneIdx >= 0 && activePaneIdx < presetCount ? panes[activePaneIdx].id : 'pane-1';

    const rightPanelMode: RightPanelMode =
      obj.rightPanelMode === 'alerts' || obj.rightPanelMode === null
        ? obj.rightPanelMode
        : 'watchlist';

    const cursorMode: ToolbarControlState['cursorMode'] =
      obj.cursorMode === 'dot' ||
      obj.cursorMode === 'arrow' ||
      obj.cursorMode === 'demonstration' ||
      obj.cursorMode === 'magic' ||
      obj.cursorMode === 'eraser'
        ? obj.cursorMode
        : 'cross';

    return {
      theme,
      layout,
      panes,
      activePaneId,
      syncCrosshair: obj.syncCrosshair !== false,
      syncTimeframe: Boolean(obj.syncTimeframe),
      rightPanelMode,
      selectedSticker:
        typeof obj.selectedSticker === 'string' && obj.selectedSticker
          ? obj.selectedSticker
          : '🚀',
      cursorMode,
      longPressTooltip: Boolean(obj.longPressTooltip),
      magnet: Boolean(obj.magnet),
      stayInDrawingMode: Boolean(obj.stayInDrawingMode),
      lockAll: Boolean(obj.lockAll),
      hideAll: Boolean(obj.hideAll),
    };
  } catch {
    return defaults;
  }
}

export function App() {
  const [initialWorkspace] = useState<SavedWorkspaceState>(loadSavedWorkspace);
  const [theme, setTheme] = useState<ThemeMode>(initialWorkspace.theme);
  const [layout, setLayout] = useState<LayoutType>(initialWorkspace.layout);
  const [panes, setPanes] = useState<ChartPaneConfig[]>(initialWorkspace.panes);
  const [activePaneId, setActivePaneId] = useState<string>(initialWorkspace.activePaneId);
  const [syncCrosshair, setSyncCrosshair] = useState<boolean>(initialWorkspace.syncCrosshair);
  const [syncTimeframe, setSyncTimeframe] = useState<boolean>(initialWorkspace.syncTimeframe);
  const [syncedCrosshair, setSyncedCrosshair] = useState<{
    sourceId: string | null;
    time: number | null;
  }>({ sourceId: null, time: null });

  const [searchModal, setSearchModal] = useState<
    { mode: 'pane'; paneId: string } | { mode: 'watchlist'; targetSectionId?: string } | null
  >(null);
  const [watchlistEntries, setWatchlistEntries] =
    useState<WatchlistEntry[]>(loadSavedWatchlist);
  const watchlistSymbols = useMemo(
    () =>
      watchlistEntries
        .filter(
          (entry): entry is Extract<WatchlistEntry, { kind: 'symbol' }> =>
            entry.kind === 'symbol'
        )
        .map((entry) => entry.symbolInfo),
    [watchlistEntries]
  );
  const [catalogSymbols, setCatalogSymbols] = useState<SymbolInfo[]>(PRESET_SYMBOLS);
  const [catalogMeta, setCatalogMeta] = useState<{
    binanceCount: number;
    updatedAt: number | null;
    fromCache: boolean;
    loading: boolean;
  }>({
    binanceCount: PRESET_SYMBOLS.filter((s) => s.source === 'BINANCE').length,
    updatedAt: null,
    fromCache: false,
    loading: false,
  });
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);
  const [updaterState, setUpdaterState] = useState<ElectronUpdaterState | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showGoToModal, setShowGoToModal] = useState(false);
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>(
    initialWorkspace.rightPanelMode
  );
  const [alerts, setAlerts] = useState<PriceAlert[]>(loadSavedAlerts);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>(loadSavedAlertLogs);
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const [alertModal, setAlertModal] = useState<{
    initialSymbol: SymbolInfo;
    initialPrice: number;
    editingAlert?: PriceAlert | null;
  } | null>(null);
  const [activeRangeLabel, setActiveRangeLabel] = useState<string | null>(null);
  const [showIndicatorMenu, setShowIndicatorMenu] = useState(false);
  const [maModalTab, setMaModalTab] = useState<'inputs' | 'style' | null>(null);
  const [maSettings, setMaSettings] = useState<MaSettingsConfig>(loadSavedMaSettings);
  const [favoriteTimeframes, setFavoriteTimeframes] = useState<Timeframe[]>(
    loadSavedFavoriteTimeframes
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [replaySignalsByPane, setReplaySignalsByPane] = useState<Record<string, number>>({});
  const [replayActiveByPane, setReplayActiveByPane] = useState<Record<string, boolean>>({});
  const [quotes, setQuotes] = useState<Record<string, TickerQuote>>({});
  const [drawingsByKey, setDrawingsByKey] = useState<Record<string, DrawingObject[]>>(loadSavedDrawings);
  const [undoStack, setUndoStack] = useState<Record<string, DrawingObject[]>[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, DrawingObject[]>[]>([]);
  const [copiedDrawing, setCopiedDrawing] = useState<DrawingObject | null>(null);
  const preDragSnapshotRef = useRef<Record<string, DrawingObject[]> | null>(null);
  const [selectedSticker, setSelectedSticker] = useState(initialWorkspace.selectedSticker);
  const [toolbarState, setToolbarState] = useState<ToolbarControlState>({
    activeTool: cursorModeToToolId(initialWorkspace.cursorMode),
    cursorMode: initialWorkspace.cursorMode,
    longPressTooltip: initialWorkspace.longPressTooltip,
    magnet: initialWorkspace.magnet,
    stayInDrawingMode: initialWorkspace.stayInDrawingMode,
    lockAll: initialWorkspace.lockAll,
    hideAll: initialWorkspace.hideAll,
  });
  const rangeHandlersRef = useRef<Record<string, (cmd: ChartNavCommand) => void>>({});
  const pendingNavByPaneRef = useRef<Record<string, ChartNavCommand>>({});
  const lastEvaluatedPriceRef = useRef<Record<string, number>>({});
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const appRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.electronAPI?.windowControls?.setTheme?.(theme);
  }, [theme]);

  useEffect(() => {
    try {
      const payload: SavedWorkspaceState = {
        theme,
        layout,
        panes,
        activePaneId,
        syncCrosshair,
        syncTimeframe,
        rightPanelMode,
        selectedSticker,
        cursorMode: toolbarState.cursorMode,
        longPressTooltip: toolbarState.longPressTooltip,
        magnet: toolbarState.magnet,
        stayInDrawingMode: toolbarState.stayInDrawingMode,
        lockAll: toolbarState.lockAll,
        hideAll: toolbarState.hideAll,
      };
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    theme,
    layout,
    panes,
    activePaneId,
    syncCrosshair,
    syncTimeframe,
    rightPanelMode,
    selectedSticker,
    toolbarState.cursorMode,
    toolbarState.longPressTooltip,
    toolbarState.magnet,
    toolbarState.stayInDrawingMode,
    toolbarState.lockAll,
    toolbarState.hideAll,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsByKey));
    } catch {
      // Ignore quota errors
    }
  }, [drawingsByKey]);

  useEffect(() => {
    try {
      localStorage.setItem(MA_SETTINGS_STORAGE_KEY, JSON.stringify(maSettings));
    } catch {
      // Ignore quota errors
    }
  }, [maSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistEntries));
    } catch {
      // Ignore quota errors
    }
  }, [watchlistEntries]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITE_TF_STORAGE_KEY, JSON.stringify(favoriteTimeframes));
    } catch {
      // Ignore quota errors
    }
  }, [favoriteTimeframes]);

  useEffect(() => {
    try {
      localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
    } catch {
      // Ignore quota errors
    }
  }, [alerts]);

  useEffect(() => {
    try {
      localStorage.setItem(ALERT_LOGS_STORAGE_KEY, JSON.stringify(alertLogs.slice(0, 100)));
    } catch {
      // Ignore quota errors
    }
  }, [alertLogs]);

  // 실시간 시세 수신 시 활성 알림 조건(Crossing / Up / Down) 평가 및 시스템 알림 발송
  useEffect(() => {
    const activeAlerts = alertsRef.current.filter((a) => a.status === 'active');
    const now = Date.now();
    const triggeredIds = new Set<string>();
    const newLogs: AlertLogEntry[] = [];

    for (const [sym, q] of Object.entries(quotes)) {
      if (!q || !Number.isFinite(q.last)) continue;
      const prev = lastEvaluatedPriceRef.current[sym];
      lastEvaluatedPriceRef.current[sym] = q.last;
      if (prev === undefined || prev === q.last) continue;

      for (const alert of activeAlerts) {
        if (alert.symbolInfo.symbol !== sym) continue;
        if (alert.frequency === 'every_time' && alert.lastTriggeredAt && now - alert.lastTriggeredAt < 10_000) {
          continue;
        }

        const target = alert.targetPrice;
        const crossedUp = prev < target && q.last >= target;
        const crossedDown = prev > target && q.last <= target;
        const hit =
          alert.condition === 'crossing_up'
            ? crossedUp
            : alert.condition === 'crossing_down'
            ? crossedDown
            : crossedUp || crossedDown;

        if (!hit) continue;

        triggeredIds.add(alert.id);
        const condLabel = formatAlertConditionLabel(alert.condition);
        const targetStr = formatPrice(target, alert.symbolInfo.precision);
        const hitStr = formatPrice(q.last, alert.symbolInfo.precision);
        const title = `${alert.symbolInfo.displaySymbol} 알림 도달`;
        const body =
          alert.message ||
          `${alert.symbolInfo.displaySymbol} ${condLabel} ${targetStr} (현재가 ${hitStr})`;

        newLogs.push({
          id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
          alertId: alert.id,
          symbolInfo: alert.symbolInfo,
          condition: alert.condition,
          targetPrice: target,
          triggeredPrice: q.last,
          triggeredAt: now,
          message: alert.message,
        });

        if (window.electronAPI?.notifications?.sendAlert) {
          void window.electronAPI.notifications.sendAlert({ title, body });
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(title, { body });
        }
      }
    }

    if (triggeredIds.size > 0) {
      setAlerts((prev) =>
        prev.map((a) => {
          if (!triggeredIds.has(a.id)) return a;
          return {
            ...a,
            status: a.frequency === 'once' ? 'triggered' : 'active',
            lastTriggeredAt: now,
          };
        })
      );
      setAlertLogs((prev) => [...newLogs, ...prev].slice(0, 100));
      setUnreadAlertCount((c) => c + newLogs.length);
    }
  }, [quotes]);

  const refreshSymbolCatalog = useCallback(async (forceRefresh = false) => {
    setCatalogMeta((prev) => ({ ...prev, loading: true }));
    try {
      const res = await loadSymbolCatalog(forceRefresh);
      setCatalogSymbols(res.symbols);
      setCatalogMeta({
        binanceCount: res.binanceCount,
        updatedAt: res.updatedAt,
        fromCache: res.fromCache,
        loading: false,
      });
    } catch {
      setCatalogMeta((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    refreshSymbolCatalog(false);
  }, [refreshSymbolCatalog, reloadNonce]);

  const handleChangeDrawings = useCallback(
    (key: string, next: DrawingObject[], recordHistory = true) => {
      setDrawingsByKey((prev) => {
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-49), prev]);
          setRedoStack([]);
          preDragSnapshotRef.current = null;
        } else if (!preDragSnapshotRef.current) {
          preDragSnapshotRef.current = prev;
        }
        return { ...prev, [key]: next };
      });
    },
    []
  );

  const handleCommitHistory = useCallback(() => {
    if (preDragSnapshotRef.current) {
      const snap = preDragSnapshotRef.current;
      preDragSnapshotRef.current = null;
      setUndoStack((u) => [...u.slice(-49), snap]);
      setRedoStack([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const last = u[u.length - 1];
      setDrawingsByKey((cur) => {
        setRedoStack((r) => [...r, cur]);
        return last;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setDrawingsByKey((cur) => {
        setUndoStack((u) => [...u.slice(-49), cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const toggleActivePaneScale = useCallback(
    (mode: 'log' | 'percent') => {
      setPanes((prev) =>
        prev.map((p) =>
          p.id === activePaneId
            ? { ...p, scaleMode: p.scaleMode === mode ? 'normal' : mode }
            : p
        )
      );
    },
    [activePaneId]
  );

  const toggleActivePaneInvert = useCallback(() => {
    setPanes((prev) =>
      prev.map((p) =>
        p.id === activePaneId ? { ...p, invertScale: !p.invertScale } : p
      )
    );
  }, [activePaneId]);

  const toggleActivePaneAuto = useCallback(() => {
    setPanes((prev) =>
      prev.map((p) => (p.id === activePaneId ? { ...p, autoScale: true } : p))
    );
    rangeHandlersRef.current[activePaneId]?.({ type: 'auto-price' });
  }, [activePaneId]);

  // 차트 키보드 단축키 핸들러 (현재 구현된 기능에 매핑)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isTyping) return;

      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      // 1) 탐색 / 모달 / 글로벌 단축키
      if (e.key === 'F5' && !ctrlOrMeta && !e.altKey && !e.shiftKey) {
        if (!window.electronAPI?.isElectron) {
          e.preventDefault();
          window.location.reload();
        }
        return;
      }
      if (ctrlOrMeta && !e.altKey && key === 'k') {
        e.preventDefault();
        setSearchModal({ mode: 'pane', paneId: activePaneId });
        return;
      }
      if (ctrlOrMeta && (key === '/' || e.key === '?')) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      if (!ctrlOrMeta && !e.altKey && !e.shiftKey && e.key === '/') {
        e.preventDefault();
        setShowIndicatorMenu((v) => !v);
        return;
      }
      if (e.shiftKey && !ctrlOrMeta && !e.altKey && key === 'f') {
        e.preventDefault();
        if (window.electronAPI?.windowControls) {
          window.electronAPI.windowControls.toggleFullscreen();
        } else if (!document.fullscreenElement) {
          appRef.current?.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
        return;
      }
      if (e.altKey && key === 's') {
        e.preventDefault();
        const activeCanvas = document.querySelector('.mcv-pane.active-pane canvas') as
          | HTMLCanvasElement
          | null;
        if (activeCanvas) {
          const curPane = panes.find((p) => p.id === activePaneId) ?? panes[0];
          const link = document.createElement('a');
          link.download = `${curPane.symbolInfo.displaySymbol}_${curPane.timeframe}.png`;
          link.href = activeCanvas.toDataURL('image/png');
          link.click();
        }
        return;
      }

      // 2) Undo / Redo / Hide All Drawings
      if (ctrlOrMeta && e.altKey && key === 'h') {
        e.preventDefault();
        setToolbarState((prev) => ({ ...prev, hideAll: !prev.hideAll }));
        return;
      }
      if (ctrlOrMeta && !e.altKey && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (ctrlOrMeta && !e.altKey && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // 3) 가격축 스케일 단축키 (Alt+L, Alt+P, Alt+I)
      if (e.altKey && !ctrlOrMeta && !e.shiftKey) {
        if (key === 'l') {
          e.preventDefault();
          toggleActivePaneScale('log');
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          toggleActivePaneScale('percent');
          return;
        }
        if (key === 'i') {
          e.preventDefault();
          toggleActivePaneInvert();
          return;
        }
      }

      // 4) 드로잉 도구 단축키
      if (!e.altKey) return;
      let nextTool: DrawingToolId | null = null;
      if (e.shiftKey && key === 'r') nextTool = 'rectangle';
      else if (key === 't') nextTool = 'trendline';
      else if (key === 'h') nextTool = 'horizontal_line';
      else if (key === 'j') nextTool = 'horizontal_ray';
      else if (key === 'v') nextTool = 'vertical_line';
      else if (key === 'c') nextTool = 'crossline';
      else if (key === 'f') nextTool = 'fib_retracement';

      if (nextTool) {
        e.preventDefault();
        setToolbarState((prev) => ({ ...prev, activeTool: nextTool! }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePaneId,
    panes,
    handleUndo,
    handleRedo,
    toggleActivePaneScale,
    toggleActivePaneInvert,
  ]);

  const activeBinanceAlertSymbols = useMemo(
    () =>
      alerts
        .filter((a) => a.status === 'active' && a.symbolInfo.source === 'BINANCE')
        .map((a) => a.symbolInfo.symbol),
    [alerts]
  );

  const activeYahooAlertSymbols = useMemo(
    () =>
      alerts
        .filter(
          (a) =>
            a.status === 'active' &&
            (a.symbolInfo.source === 'YAHOO_US' || a.symbolInfo.source === 'YAHOO_KR')
        )
        .map((a) => a.symbolInfo),
    [alerts]
  );

  const watchlistSymbolSignature = useMemo(() => {
    const base = watchlistSymbols.map((s) => `${s.source}:${s.symbol}`);
    const alertPart = [
      ...activeBinanceAlertSymbols.map((sym) => `ALERT:${sym}`),
      ...activeYahooAlertSymbols.map((s) => `ALERT_Y:${s.symbol}`),
    ];
    return [...base, ...alertPart].sort().join('|');
  }, [watchlistSymbols, activeBinanceAlertSymbols, activeYahooAlertSymbols]);

  // Watchlist 시세 초기 로드 + 바이낸스 전 종목 & 활성 알림 Combined WebSocket + Yahoo/KIS 주기 갱신
  useEffect(() => {
    let cancelled = false;
    const binanceSymbols = Array.from(
      new Set([
        ...watchlistSymbols.filter((s) => s.source === 'BINANCE').map((s) => s.symbol),
        ...activeBinanceAlertSymbols,
      ])
    );
    const yahooSymbolMap = new Map<string, SymbolInfo>();
    for (const s of [...watchlistSymbols, ...activeYahooAlertSymbols]) {
      if (s.source === 'YAHOO_US' || s.source === 'YAHOO_KR') {
        yahooSymbolMap.set(s.symbol, s);
      }
    }
    const yahooSymbols = Array.from(yahooSymbolMap.values());
    const kisSymbols = watchlistSymbols
      .filter((s) => s.source === 'KIS')
      .map((s) => s.symbol);
    const kisUsSymbols = watchlistSymbols.filter((s) => s.source === 'KIS_US');

    const refreshQuotes = async () => {
      try {
        const [binanceRes, yahooRes, kisList, kisUsList] = await Promise.all([
          fetchBinanceTickers(binanceSymbols).catch(() => ({})),
          fetchYahooQuotes(yahooSymbols).catch(() => ({})),
          Promise.all(kisSymbols.map((sym) => fetchKisQuote(sym))),
          Promise.all(kisUsSymbols.map((s) => fetchKisUsQuote(s.symbol, s.exchangeCode ?? 'NAS'))),
        ]);

        if (cancelled) return;
        const next: Record<string, TickerQuote> = { ...binanceRes, ...yahooRes };
        for (const kq of [...kisList, ...kisUsList]) {
          next[kq.symbol] = kq;
        }
        setQuotes((prev) => ({ ...prev, ...next }));
      } catch {
        // Ignore transient ticker poll errors
      }
    };

    refreshQuotes();
    const timer = setInterval(refreshQuotes, 8000);

    // 바이낸스 Watchlist 전 종목 실시간 WebSocket 구독 (단일 Combined Stream으로 1,024종목까지 동시 수신)
    const pendingTicks = new Map<string, TickerQuote>();
    const unsubWs = subscribeBinanceWatchlistTickers(binanceSymbols, (q) => {
      if (!cancelled) {
        pendingTicks.set(q.symbol, q);
      }
    });
    const flushWsTimer = setInterval(() => {
      if (cancelled || pendingTicks.size === 0) return;
      const batch: Record<string, TickerQuote> = {};
      for (const [sym, q] of pendingTicks.entries()) {
        batch[sym] = q;
      }
      pendingTicks.clear();
      setQuotes((prev) => ({ ...prev, ...batch }));
    }, 150);

    return () => {
      cancelled = true;
      clearInterval(timer);
      clearInterval(flushWsTimer);
      unsubWs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadNonce, watchlistSymbolSignature]);

  const activePane = useMemo(
    () => panes.find((p) => p.id === activePaneId) ?? panes[0],
    [panes, activePaneId]
  );

  const handleOpenCreateAlert = useCallback(
    (sym?: SymbolInfo, price?: number) => {
      const targetSym = sym ?? activePane.symbolInfo;
      const fallbackPrice =
        price !== undefined && price > 0
          ? price
          : quotes[targetSym.symbol]?.last ?? 0;
      setAlertModal({
        initialSymbol: targetSym,
        initialPrice: fallbackPrice,
        editingAlert: null,
      });
    },
    [activePane.symbolInfo, quotes]
  );

  const handleSaveAlert = useCallback(
    (draft: {
      symbolInfo: SymbolInfo;
      condition: AlertCondition;
      targetPrice: number;
      frequency: AlertFrequency;
      message?: string;
    }) => {
      if (alertModal?.editingAlert) {
        const editId = alertModal.editingAlert.id;
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === editId
              ? {
                  ...a,
                  condition: draft.condition,
                  targetPrice: draft.targetPrice,
                  frequency: draft.frequency,
                  message: draft.message,
                  status: 'active',
                }
              : a
          )
        );
      } else {
        const newAlert: PriceAlert = {
          id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbolInfo: draft.symbolInfo,
          condition: draft.condition,
          targetPrice: draft.targetPrice,
          frequency: draft.frequency,
          status: 'active',
          message: draft.message,
          createdAt: Date.now(),
        };
        setAlerts((prev) => [newAlert, ...prev]);
        setRightPanelMode('alerts');
      }
    },
    [alertModal]
  );

  const handleToggleAlertStatus = useCallback((alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId
          ? { ...a, status: a.status === 'active' ? 'stopped' : 'active' }
          : a
      )
    );
  }, []);

  const handleDeleteAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
  }, []);

  const handleBulkAlertAction = useCallback(
    (action: 'stop_all' | 'restart_all' | 'remove_inactive' | 'clear_log') => {
      if (action === 'stop_all') {
        setAlerts((prev) => prev.map((a) => ({ ...a, status: 'stopped' })));
      } else if (action === 'restart_all') {
        setAlerts((prev) => prev.map((a) => ({ ...a, status: 'active' })));
      } else if (action === 'remove_inactive') {
        setAlerts((prev) => prev.filter((a) => a.status === 'active'));
      } else if (action === 'clear_log') {
        setAlertLogs([]);
        setUnreadAlertCount(0);
      }
    },
    []
  );

  const handleChangeTimeframe = (tf: Timeframe) => {
    setPanes((prev) =>
      prev.map((p) => {
        if (syncTimeframe || p.id === activePaneId) {
          return { ...p, timeframe: tf };
        }
        return p;
      })
    );
  };

  const handleChangeChartType = (nextType: ChartType) => {
    setPanes((prev) =>
      prev.map((p) => (p.id === activePaneId ? { ...p, chartType: nextType } : p))
    );
  };

  const handleChangeLayout = (nextLayout: LayoutType) => {
    const prevCount = LAYOUT_PRESETS.find((l) => l.id === layout)?.count ?? 1;
    const nextCount = LAYOUT_PRESETS.find((l) => l.id === nextLayout)?.count ?? 1;
    if (nextCount > prevCount) {
      const sourcePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
      setPanes((prev) =>
        prev.map((p, idx) =>
          idx >= prevCount && idx < nextCount
            ? {
                ...p,
                symbolInfo: sourcePane.symbolInfo,
                timeframe: sourcePane.timeframe,
                chartType: sourcePane.chartType,
              }
            : p
        )
      );
    }
    setLayout(nextLayout);
    if (nextLayout === '1x1') setActivePaneId('pane-1');
  };

  const handleToggleFavoriteTimeframe = useCallback((tf: Timeframe) => {
    setFavoriteTimeframes((prev) => {
      if (prev.includes(tf)) {
        return prev.length <= 1 ? prev : prev.filter((item) => item !== tf);
      }
      return [...prev, tf];
    });
  }, []);

  const watchlistKeySet = useMemo(
    () => new Set(watchlistSymbols.map((s) => `${s.source}:${s.symbol}`)),
    [watchlistSymbols]
  );

  const handleAddToWatchlist = useCallback(
    (sym: SymbolInfo, targetSectionId?: string) => {
      setWatchlistEntries((prev) => {
        const exists = prev.some(
          (e) =>
            e.kind === 'symbol' &&
            e.symbolInfo.source === sym.source &&
            e.symbolInfo.symbol === sym.symbol
        );
        if (exists) return prev;

        const newEntry: WatchlistEntry = { kind: 'symbol', symbolInfo: sym };
        if (!targetSectionId) {
          return [...prev, newEntry];
        }

        const secIdx = prev.findIndex(
          (e) => e.kind === 'section' && e.id === targetSectionId
        );
        if (secIdx === -1) {
          return [...prev, newEntry];
        }

        // Insert at the end of the target section (right before the next section)
        let insertIdx = prev.length;
        for (let i = secIdx + 1; i < prev.length; i++) {
          if (prev[i].kind === 'section') {
            insertIdx = i;
            break;
          }
        }
        return [...prev.slice(0, insertIdx), newEntry, ...prev.slice(insertIdx)];
      });
    },
    []
  );

  const handleRemoveFromWatchlist = useCallback((sym: SymbolInfo) => {
    setWatchlistEntries((prev) => {
      const symbolCount = prev.filter((e) => e.kind === 'symbol').length;
      if (symbolCount <= 1) return prev;
      return prev.filter(
        (e) =>
          !(
            e.kind === 'symbol' &&
            e.symbolInfo.source === sym.source &&
            e.symbolInfo.symbol === sym.symbol
          )
      );
    });
  }, []);

  const handleAddSectionAbove = useCallback((anchorSymbolKey: string): string => {
    const newId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setWatchlistEntries((prev) => {
      const idx = prev.findIndex(
        (e) =>
          e.kind === 'symbol' &&
          `${e.symbolInfo.source}:${e.symbolInfo.symbol}` === anchorSymbolKey
      );
      const sectionEntry: WatchlistEntry = {
        kind: 'section',
        id: newId,
        title: 'Section',
        collapsed: false,
      };
      if (idx === -1) return [sectionEntry, ...prev];
      return [...prev.slice(0, idx), sectionEntry, ...prev.slice(idx)];
    });
    return newId;
  }, []);

  const handleRenameSection = useCallback((sectionId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setWatchlistEntries((prev) =>
      prev.map((e) => (e.kind === 'section' && e.id === sectionId ? { ...e, title: clean } : e))
    );
  }, []);

  const handleRemoveSection = useCallback((sectionId: string) => {
    setWatchlistEntries((prev) =>
      prev.filter((e) => !(e.kind === 'section' && e.id === sectionId))
    );
  }, []);

  const handleToggleSectionCollapse = useCallback((sectionId: string) => {
    setWatchlistEntries((prev) =>
      prev.map((e) =>
        e.kind === 'section' && e.id === sectionId
          ? { ...e, collapsed: !e.collapsed }
          : e
      )
    );
  }, []);

  const handleSelectSymbolForPane = (paneId: string, symbolInfo: SymbolInfo) => {
    setPanes((prev) =>
      prev.map((p) =>
        p.id === paneId ? { ...p, symbolInfo, autoScale: true } : p
      )
    );
  };

  const handleToggleVolume = () => {
    setPanes((prev) =>
      prev.map((p) => (p.id === activePaneId ? { ...p, showVolume: !p.showVolume } : p))
    );
  };

  const handleToggleMA = () => {
    setPanes((prev) =>
      prev.map((p) => (p.id === activePaneId ? { ...p, showMA: !p.showMA } : p))
    );
  };

  const handleTogglePaneFlag = (
    flag: 'showBB' | 'showIchimoku' | 'showRSI' | 'showADX'
  ) => {
    setPanes((prev) =>
      prev.map((p) => (p.id === activePaneId ? { ...p, [flag]: !p[flag] } : p))
    );
  };

  const handleCrosshairTimeChange = useCallback((paneId: string, time: number | null) => {
    setSyncedCrosshair({ sourceId: paneId, time });
  }, []);

  const handleLatestPrice = useCallback(
    (symbol: string, lastBar: CandleBar, prevClose: number) => {
      setQuotes((prev) => {
        const existing = prev[symbol];
        const change = existing ? existing.change : lastBar.close - prevClose;
        const changePercent = existing
          ? existing.changePercent
          : prevClose
          ? ((lastBar.close - prevClose) / prevClose) * 100
          : 0;

        return {
          ...prev,
          [symbol]: {
            symbol,
            last: lastBar.close,
            change,
            changePercent,
            volume: existing?.volume ?? lastBar.volume,
            isLive: existing?.isLive ?? true,
          },
        };
      });
    },
    []
  );

  const registerRangeHandler = useCallback(
    (paneId: string, handler: (cmd: ChartNavCommand) => void) => {
      rangeHandlersRef.current[paneId] = handler;
    },
    []
  );

  const handleInitialBarsLoaded = useCallback((paneId: string) => {
    const pending = pendingNavByPaneRef.current[paneId];
    if (pending) {
      delete pendingNavByPaneRef.current[paneId];
      window.setTimeout(() => {
        rangeHandlersRef.current[paneId]?.(pending);
      }, 20);
    }
  }, []);

  const handleSelectRange = (days: ChartRangeKey, label: string) => {
    setActiveRangeLabel(label);
    const currentTf = activePane.timeframe;
    const stepSec = TIMEFRAME_SECONDS[currentTf];
    let nextTf: Timeframe | null = null;

    if (typeof days === 'number') {
      if (days === 1 && stepSec >= 14400) nextTf = '5m';
      else if (days === 5 && stepSec >= 43200) nextTf = '15m';
      else if (days >= 1825 && stepSec < 86400) nextTf = '1d';
      else if (days >= 365 && stepSec < 3600) nextTf = '4h';
      else if (days >= 180 && stepSec < 900) nextTf = '1h';
    } else if (days === 'ytd' && stepSec < 900) {
      nextTf = '4h';
    }

    const cmd: ChartNavCommand = { type: 'range', days };
    if (nextTf && nextTf !== currentTf) {
      pendingNavByPaneRef.current[activePaneId] = cmd;
      setPanes((prev) =>
        prev.map((p) => (p.id === activePaneId ? { ...p, timeframe: nextTf! } : p))
      );
    } else {
      rangeHandlersRef.current[activePaneId]?.(cmd);
    }
  };

  useEffect(() => {
    const api = window.electronAPI?.updater;
    if (!api) return;
    let active = true;
    api.getState().then((st) => {
      if (active && st) setUpdaterState(st);
    });
    const unsubscribe = api.onStatus((st) => {
      if (active) setUpdaterState(st);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleFullscreen = () => {
    if (window.electronAPI?.windowControls) {
      window.electronAPI.windowControls.toggleFullscreen();
      return;
    }
    if (!document.fullscreenElement) {
      appRef.current?.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleTakeSnapshot = () => {
    const activeCanvas = document.querySelector('.mcv-pane.active-pane canvas') as
      | HTMLCanvasElement
      | null;
    if (!activeCanvas) return;
    const link = document.createElement('a');
    link.download = `${activePane.symbolInfo.displaySymbol}_${activePane.timeframe}.png`;
    link.href = activeCanvas.toDataURL('image/png');
    link.click();
  };

  const handleReloadApp = () => {
    if (window.electronAPI?.windowControls?.reloadApp) {
      void window.electronAPI.windowControls.reloadApp();
      return;
    }
    window.location.reload();
  };

  return (
    <div ref={appRef} className="mcv-app">
      <TopToolbar
        activePane={activePane}
        favoriteTimeframes={favoriteTimeframes}
        layout={layout}
        theme={theme}
        syncCrosshair={syncCrosshair}
        syncTimeframe={syncTimeframe}
        showIndicatorMenu={showIndicatorMenu}
        isReplayActive={Boolean(replayActiveByPane[activePaneId])}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onOpenSymbolSearch={() => setSearchModal({ mode: 'pane', paneId: activePaneId })}
        onChangeTimeframe={handleChangeTimeframe}
        onToggleFavoriteTimeframe={handleToggleFavoriteTimeframe}
        onChangeChartType={handleChangeChartType}
        onChangeLayout={handleChangeLayout}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggleIndicatorMenu={() => setShowIndicatorMenu((v) => !v)}
        onCloseMenus={() => setShowIndicatorMenu(false)}
        onToggleVolume={handleToggleVolume}
        onToggleMA={handleToggleMA}
        onToggleBB={() => handleTogglePaneFlag('showBB')}
        onToggleIchimoku={() => handleTogglePaneFlag('showIchimoku')}
        onToggleRSI={() => handleTogglePaneFlag('showRSI')}
        onToggleADX={() => handleTogglePaneFlag('showADX')}
        onOpenCreateAlert={() => handleOpenCreateAlert()}
        onToggleReplay={() =>
          setReplaySignalsByPane((prev) => ({
            ...prev,
            [activePaneId]: (prev[activePaneId] ?? 0) + 1,
          }))
        }
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleSyncCrosshair={() => setSyncCrosshair((v) => !v)}
        onToggleSyncTimeframe={() => setSyncTimeframe((v) => !v)}
        onOpenSettings={() => setSettingsModalTab('KIS')}
        onOpenUpdateModal={() => setSettingsModalTab('UPDATE')}
        updateBadgeVersion={
          updaterState?.status === 'available' || updaterState?.status === 'ready'
            ? updaterState.latestVersion ?? null
            : null
        }
        onFullscreen={handleFullscreen}
        onTakeSnapshot={handleTakeSnapshot}
        onReloadApp={handleReloadApp}
      />

      <div className="mcv-workspace">
        <LeftDrawingToolbar
          state={toolbarState}
          selectedSticker={selectedSticker}
          onSelectTool={(tool) =>
            setToolbarState((prev) => ({
              ...prev,
              activeTool: tool,
              cursorMode:
                tool === 'cursor_cross'
                  ? 'cross'
                  : tool === 'cursor_dot'
                  ? 'dot'
                  : tool === 'cursor_arrow'
                  ? 'arrow'
                  : tool === 'cursor_demo'
                  ? 'demonstration'
                  : tool === 'cursor_magic'
                  ? 'magic'
                  : tool === 'cursor_eraser'
                  ? 'eraser'
                  : prev.cursorMode,
            }))
          }
          onSelectSticker={setSelectedSticker}
          onToggleLongPressTooltip={() =>
            setToolbarState((prev) => ({ ...prev, longPressTooltip: !prev.longPressTooltip }))
          }
          onToggleMagnet={() =>
            setToolbarState((prev) => ({ ...prev, magnet: !prev.magnet }))
          }
          onToggleStayInDrawingMode={() =>
            setToolbarState((prev) => ({
              ...prev,
              stayInDrawingMode: !prev.stayInDrawingMode,
            }))
          }
          onToggleLockAll={() =>
            setToolbarState((prev) => ({ ...prev, lockAll: !prev.lockAll }))
          }
          onToggleHideAll={() =>
            setToolbarState((prev) => ({ ...prev, hideAll: !prev.hideAll }))
          }
          onClearAllDrawings={() => {
            const key = `${activePane.id}:${activePane.symbolInfo.symbol}`;
            handleChangeDrawings(key, []);
          }}
        />

        <main className="mcv-center-col">
          <ChartGrid
            layout={layout}
            panes={panes}
            activePaneId={activePaneId}
            theme={theme}
            syncCrosshair={syncCrosshair}
            syncedTime={syncedCrosshair.time}
            syncedSourceId={syncedCrosshair.sourceId}
            reloadNonce={reloadNonce}
            replaySignalsByPane={replaySignalsByPane}
            drawingsByKey={drawingsByKey}
            copiedDrawing={copiedDrawing}
            toolbarState={toolbarState}
            selectedSticker={selectedSticker}
            maSettings={maSettings}
            alerts={alerts}
            onChangeDrawings={handleChangeDrawings}
            onCommitHistory={handleCommitHistory}
            onCopyDrawing={setCopiedDrawing}
            onResetToCursor={() =>
              setToolbarState((prev) => ({
                ...prev,
                activeTool:
                  prev.cursorMode === 'dot'
                    ? 'cursor_dot'
                    : prev.cursorMode === 'arrow'
                    ? 'cursor_arrow'
                    : prev.cursorMode === 'demonstration'
                    ? 'cursor_demo'
                    : prev.cursorMode === 'magic'
                    ? 'cursor_magic'
                    : 'cursor_cross',
              }))
            }
            onToggleMA={(paneId) =>
              setPanes((prev) =>
                prev.map((p) => (p.id === paneId ? { ...p, showMA: !p.showMA } : p))
              )
            }
            onOpenMaSettings={(tab = 'style') => setMaModalTab(tab)}
            onRequestCreateAlert={(sym, price) => handleOpenCreateAlert(sym, price)}
            onResetScale={(paneId) =>
              setPanes((prev) =>
                prev.map((p) =>
                  p.id === paneId
                    ? { ...p, scaleMode: 'normal', invertScale: false, autoScale: true }
                    : p
                )
              )
            }
            onReplayActiveChange={(paneId, active) =>
              setReplayActiveByPane((prev) => ({ ...prev, [paneId]: active }))
            }
            onSelectPane={setActivePaneId}
            onOpenSymbolSearch={(id) => setSearchModal({ mode: 'pane', paneId: id })}
            onCrosshairTimeChange={handleCrosshairTimeChange}
            onLatestPrice={handleLatestPrice}
            onInitialBarsLoaded={handleInitialBarsLoaded}
            registerRangeHandler={registerRangeHandler}
          />
          <BottomBar
            scaleMode={activePane.scaleMode ?? 'normal'}
            autoScale={activePane.autoScale !== false}
            invertScale={Boolean(activePane.invertScale)}
            activeRangeLabel={activeRangeLabel}
            onSelectRange={handleSelectRange}
            onOpenGoTo={() => setShowGoToModal(true)}
            onTogglePercent={() => toggleActivePaneScale('percent')}
            onToggleLog={() => toggleActivePaneScale('log')}
            onToggleAuto={toggleActivePaneAuto}
            onToggleInvert={toggleActivePaneInvert}
          />
        </main>

        <WatchlistPanel
          entries={watchlistEntries}
          quotes={quotes}
          activeSymbol={activePane.symbolInfo}
          alerts={alerts}
          alertLogs={alertLogs}
          unreadAlertCount={unreadAlertCount}
          rightPanelMode={rightPanelMode}
          onChangeRightPanelMode={setRightPanelMode}
          onMarkAlertsRead={() => setUnreadAlertCount(0)}
          onOpenCreateAlert={() => handleOpenCreateAlert()}
          onEditAlert={(alert) =>
            setAlertModal({
              initialSymbol: alert.symbolInfo,
              initialPrice: alert.targetPrice,
              editingAlert: alert,
            })
          }
          onToggleAlertStatus={handleToggleAlertStatus}
          onDeleteAlert={handleDeleteAlert}
          onBulkAlertAction={handleBulkAlertAction}
          onSelectSymbol={(sym) => handleSelectSymbolForPane(activePaneId, sym)}
          onRemoveSymbol={handleRemoveFromWatchlist}
          onAddSectionAbove={handleAddSectionAbove}
          onRenameSection={handleRenameSection}
          onRemoveSection={handleRemoveSection}
          onToggleSectionCollapse={handleToggleSectionCollapse}
          onReorderEntries={setWatchlistEntries}
          onOpenSearch={(targetSectionId) =>
            setSearchModal({ mode: 'watchlist', targetSectionId })
          }
        />
      </div>

      {searchModal && (
        <SymbolSearchModal
          symbols={catalogSymbols}
          mode={searchModal.mode}
          watchlistKeys={watchlistKeySet}
          catalogMeta={catalogMeta}
          onRefreshCatalog={() => refreshSymbolCatalog(true)}
          onAddToWatchlist={(sym) =>
            handleAddToWatchlist(
              sym,
              searchModal.mode === 'watchlist' ? searchModal.targetSectionId : undefined
            )
          }
          onRemoveFromWatchlist={handleRemoveFromWatchlist}
          onClose={() => setSearchModal(null)}
          onSelect={(sym) => {
            if (searchModal.mode === 'pane') {
              handleSelectSymbolForPane(searchModal.paneId, sym);
            } else {
              handleAddToWatchlist(sym, searchModal.targetSectionId);
            }
            setSearchModal(null);
          }}
        />
      )}

      {settingsModalTab && (
        <KisSettingsModal
          initialTab={settingsModalTab}
          updaterState={updaterState}
          onClose={() => setSettingsModalTab(null)}
          onSaved={() => setReloadNonce((n) => n + 1)}
        />
      )}

      {maModalTab && (
        <MaSettingsModal
          initialSettings={maSettings}
          initialTab={maModalTab}
          onClose={() => setMaModalTab(null)}
          onSave={setMaSettings}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {showGoToModal && (
        <GoToDateModal
          onClose={() => setShowGoToModal(false)}
          onGoToDate={(targetSec) => {
            setActiveRangeLabel(null);
            rangeHandlersRef.current[activePaneId]?.({ type: 'goto-date', targetSec });
          }}
          onGoToRange={(fromSec, toSec) => {
            setActiveRangeLabel(null);
            rangeHandlersRef.current[activePaneId]?.({
              type: 'goto-range',
              fromSec,
              toSec,
            });
          }}
        />
      )}

      {alertModal && (
        <CreateAlertModal
          initialSymbol={alertModal.initialSymbol}
          initialPrice={alertModal.initialPrice}
          editingAlert={alertModal.editingAlert}
          onClose={() => setAlertModal(null)}
          onSave={handleSaveAlert}
        />
      )}
    </div>
  );
}

export default App;
