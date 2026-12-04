import {
  app,
  BrowserWindow,
  ipcMain,
  IpcMainInvokeEvent,
  Menu,
  nativeImage,
  NativeImage,
  nativeTheme,
  Notification,
  screen,
  shell,
  Tray,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { BinanceClient } from './binanceClient.cjs';
import { CandleCacheKey, CandleCacheStore, CachedCandleBar } from './candleCache.cjs';
import { readJsonFile, writeJsonFileSafe } from './jsonStore.cjs';
import { KisClient, KisConfig } from './kisClient.cjs';
import { StateStore } from './stateStore.cjs';
import { SymbolCatalogStore } from './symbolCatalog.cjs';
import { createAppTrayIcon } from './trayIcon.cjs';
import { PortableUpdater, UpdaterPrefs } from './updater.cjs';
import { YahooClient } from './yahooClient.cjs';

/**
 * Resolves a portable `userData` directory beside the executable (or workspace in dev)
 * so candle caches, KIS config, and workspace state move together.
 * Falls back to Electron's default `userData` if the target folder is read-only.
 */
function configurePortableUserDataPath(): void {
  const portableBase = process.env.PORTABLE_EXECUTABLE_DIR
    ? path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'MultiChartViewer-Data')
    : app.isPackaged
    ? path.join(path.dirname(app.getPath('exe')), 'MultiChartViewer-Data')
    : path.join(app.getAppPath(), 'portable-data');

  try {
    fs.mkdirSync(portableBase, { recursive: true });
    const probeFile = path.join(portableBase, `.write-probe-${process.pid}`);
    fs.writeFileSync(probeFile, '');
    fs.unlinkSync(probeFile);
    app.setPath('userData', portableBase);
  } catch (err) {
    console.warn('[main] Portable data folder is not writable, using default userData:', err);
  }
}

configurePortableUserDataPath();

if (process.platform === 'win32') {
  app.setAppUserModelId('MultiChartViewer');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

interface TrayPrefs {
  minimizeToTray: boolean;
  closeToTray: boolean;
}

const DEFAULT_TRAY_PREFS: TrayPrefs = {
  minimizeToTray: true,
  closeToTray: true,
};

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let splashStartedAt = 0;
let tray: Tray | null = null;
let appIcon: NativeImage | null = null;

function getRendererIndexPath(): string {
  return path.join(__dirname, '../dist/index.html');
}

function loadRenderer(win: BrowserWindow): void {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(getRendererIndexPath());
  }
}

/** Only the app's own page may be loaded in the main window. */
function isAppUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    if (devServerUrl) {
      return url.origin === new URL(devServerUrl).origin;
    }
    const indexUrl = pathToFileURL(getRendererIndexPath());
    const norm = (p: string) => decodeURIComponent(p).replace(/\\/g, '/').toLowerCase();
    return url.protocol === 'file:' && norm(url.pathname) === norm(indexUrl.pathname);
  } catch {
    return false;
  }
}

function openExternalSafe(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    void shell.openExternal(url.toString());
    return true;
  } catch {
    return false;
  }
}

function resolveSplashPaths(): { htmlPath: string; mediaDir: string } {
  const distHtml = path.join(__dirname, '../dist/splash.html');
  const distMedia = path.join(__dirname, '../dist/splash');
  const pubHtml = path.join(app.getAppPath(), 'public', 'splash.html');
  const pubMedia = path.join(app.getAppPath(), 'public', 'splash');

  if (app.isPackaged && fs.existsSync(distHtml) && fs.existsSync(distMedia)) {
    return { htmlPath: distHtml, mediaDir: distMedia };
  }
  if (fs.existsSync(pubHtml) && fs.existsSync(pubMedia)) {
    return { htmlPath: pubHtml, mediaDir: pubMedia };
  }
  return { htmlPath: distHtml, mediaDir: distMedia };
}

function pickRandomSplashMedia(mediaDir: string): string | null {
  try {
    if (!fs.existsSync(mediaDir)) return null;
    const files = fs
      .readdirSync(mediaDir)
      .filter((name) => /\.(gif|webp|png|apng|jpg|jpeg)$/i.test(name));
    if (files.length === 0) return null;
    const idx = Math.floor(Math.random() * files.length);
    return files[idx];
  } catch {
    return null;
  }
}

function createSplashWindow(): void {
  const { htmlPath, mediaDir } = resolveSplashPaths();
  const picked = pickRandomSplashMedia(mediaDir);
  if (!picked || !fs.existsSync(htmlPath)) return;

  if (!appIcon) {
    appIcon = resolveAppIcon();
  }
  splashStartedAt = Date.now();
  splashWindow = new BrowserWindow({
    width: 280,
    height: 315,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    center: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: true,
    icon: appIcon,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  splashWindow.loadFile(htmlPath, { query: { img: picked } });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function closeSplashAndShowMain(): void {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    if (shouldRestoreMaximized) {
      shouldRestoreMaximized = false;
      mainWindow.maximize();
    }
    mainWindow.focus();
  }
}

/**
 * Asks the renderer to persist pending state (debounced workspace writes, dirty real-time candles)
 * and waits for the acknowledgement, bounded by a timeout so quit/reload never hangs.
 */
let flushRequestSeq = 0;
const pendingFlushAcks = new Map<number, () => void>();

function requestRendererFlush(timeoutMs = 2000): Promise<void> {
  const win = mainWindow;
  if (!win || win.isDestroyed() || win.webContents.isCrashed()) return Promise.resolve();
  const id = ++flushRequestSeq;
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      pendingFlushAcks.delete(id);
      resolve();
    }, timeoutMs);
    pendingFlushAcks.set(id, () => {
      clearTimeout(timer);
      pendingFlushAcks.delete(id);
      resolve();
    });
    win.webContents.send('app:flush-request', id);
  });
}

async function reloadMainWindow(): Promise<void> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.webContents.isCrashed()) {
    loadRenderer(mainWindow);
    return;
  }
  await requestRendererFlush();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reloadIgnoringCache();
  }
}

function resolveAppIcon(): NativeImage {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(app.getAppPath(), 'public', 'icon.png'),
    path.join(__dirname, '../dist/icon.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const img = nativeImage.createFromPath(candidate);
        if (!img.isEmpty()) return img;
      }
    } catch {
      // Fallback to generated tray icon
    }
  }
  return createAppTrayIcon();
}

interface WindowStatePrefs {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
  /** Mirrors the renderer theme so the window background matches before the UI loads. */
  theme?: 'light' | 'dark';
}

const DEFAULT_WINDOW_STATE: WindowStatePrefs = {
  width: 1480,
  height: 920,
  isMaximized: false,
  theme: 'light',
};

let windowState: WindowStatePrefs = { ...DEFAULT_WINDOW_STATE };
let windowStatePath = '';
let saveWindowStateTimer: NodeJS.Timeout | null = null;
let shouldRestoreMaximized = false;

function loadWindowState(userDataDir: string): void {
  windowStatePath = path.join(userDataDir, 'window-state.json');
  const parsed = readJsonFile<Partial<WindowStatePrefs>>(windowStatePath);
  if (!parsed) {
    windowState = { ...DEFAULT_WINDOW_STATE };
    nativeTheme.themeSource = 'light';
    return;
  }
  const width =
    typeof parsed.width === 'number' && parsed.width >= 1024 ? Math.round(parsed.width) : 1480;
  const height =
    typeof parsed.height === 'number' && parsed.height >= 680 ? Math.round(parsed.height) : 920;
  let x = typeof parsed.x === 'number' ? Math.round(parsed.x) : undefined;
  let y = typeof parsed.y === 'number' ? Math.round(parsed.y) : undefined;

  if (x !== undefined && y !== undefined) {
    const displays = screen.getAllDisplays();
    const visibleOnAnyDisplay = displays.some((d) => {
      const b = d.workArea;
      return x! + width > b.x + 80 && x! < b.x + b.width - 80 && y! + 60 > b.y && y! < b.y + b.height - 40;
    });
    if (!visibleOnAnyDisplay) {
      x = undefined;
      y = undefined;
    }
  }

  const savedTheme: 'light' | 'dark' = parsed.theme === 'dark' ? 'dark' : 'light';
  windowState = {
    x,
    y,
    width,
    height,
    isMaximized: Boolean(parsed.isMaximized),
    theme: savedTheme,
  };
  nativeTheme.themeSource = savedTheme;
}

function flushWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !windowStatePath) return;
  const isMaximized = mainWindow.isMaximized();
  const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  windowState = {
    ...windowState,
    x: bounds.x,
    y: bounds.y,
    width: Math.max(1024, bounds.width),
    height: Math.max(680, bounds.height),
    isMaximized,
  };
  writeJsonFileSafe(windowStatePath, windowState);
}

function scheduleSaveWindowState(): void {
  if (saveWindowStateTimer) {
    clearTimeout(saveWindowStateTimer);
  }
  saveWindowStateTimer = setTimeout(() => {
    saveWindowStateTimer = null;
    flushWindowState();
  }, 250);
}

let isQuitting = false;
let hasShownTrayBalloon = false;
let trayPrefs: TrayPrefs = { ...DEFAULT_TRAY_PREFS };
let trayPrefsPath = '';

let kisClient: KisClient | null = null;
let binanceClient: BinanceClient | null = null;
let candleCache: CandleCacheStore | null = null;
let stateStore: StateStore | null = null;
let symbolCatalog: SymbolCatalogStore | null = null;
let yahooClient: YahooClient | null = null;
let portableUpdater: PortableUpdater | null = null;

function loadTrayPrefs(userDataDir: string): void {
  trayPrefsPath = path.join(userDataDir, 'tray-prefs.json');
  const parsed = readJsonFile<Partial<TrayPrefs>>(trayPrefsPath);
  trayPrefs = parsed
    ? {
        minimizeToTray: parsed.minimizeToTray !== false,
        closeToTray: parsed.closeToTray !== false,
      }
    : { ...DEFAULT_TRAY_PREFS };
}

function saveTrayPrefs(next: Partial<TrayPrefs>): TrayPrefs {
  trayPrefs = {
    minimizeToTray:
      next?.minimizeToTray !== undefined ? Boolean(next.minimizeToTray) : trayPrefs.minimizeToTray,
    closeToTray: next?.closeToTray !== undefined ? Boolean(next.closeToTray) : trayPrefs.closeToTray,
  };
  if (trayPrefsPath) {
    writeJsonFileSafe(trayPrefsPath, trayPrefs);
  }
  refreshTrayMenu();
  return trayPrefs;
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function showSystemNotification(title: string, body: string): boolean {
  const iconImg = appIcon ?? resolveAppIcon();
  if (Notification.isSupported()) {
    const notif = new Notification({
      title,
      body,
      icon: iconImg,
    });
    notif.on('click', () => {
      showMainWindow();
    });
    notif.show();
    return true;
  }
  if (tray && process.platform === 'win32') {
    tray.displayBalloon({
      iconType: 'custom',
      icon: iconImg,
      title,
      content: body,
    });
    return true;
  }
  return false;
}

function hideMainWindowToTray(): void {
  if (!mainWindow) return;
  mainWindow.hide();
  if (!hasShownTrayBalloon && tray && process.platform === 'win32') {
    hasShownTrayBalloon = true;
    showSystemNotification(
      'MultiChartViewer',
      '트레이로 최소화되었습니다. 트레이 아이콘을 클릭하면 창을 다시 열 수 있습니다.'
    );
  }
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const visible = Boolean(mainWindow?.isVisible());
  const contextMenu = Menu.buildFromTemplate([
    {
      label: visible ? '트레이로 숨기기' : '창 열기 (Show)',
      click: () => {
        if (mainWindow?.isVisible()) {
          hideMainWindowToTray();
        } else {
          showMainWindow();
        }
      },
    },
    {
      label: '화면 새로고침 (F5)',
      click: () => {
        showMainWindow();
        void reloadMainWindow();
      },
    },
    { type: 'separator' },
    {
      label: '최소화(—) 시 트레이로 숨기기',
      type: 'checkbox',
      checked: trayPrefs.minimizeToTray,
      click: (item) => {
        saveTrayPrefs({ minimizeToTray: item.checked });
      },
    },
    {
      label: '닫기(×) 시 트레이로 최소화',
      type: 'checkbox',
      checked: trayPrefs.closeToTray,
      click: (item) => {
        saveTrayPrefs({ closeToTray: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: '완전 종료 (Quit)',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createSystemTray(): void {
  if (tray) return;
  if (!appIcon) {
    appIcon = resolveAppIcon();
  }
  const trayImg = appIcon.resize({ width: 32, height: 32 });
  tray = new Tray(trayImg);
  tray.setToolTip('MultiChartViewer');
  refreshTrayMenu();

  tray.on('click', () => {
    if (mainWindow?.isVisible()) {
      hideMainWindowToTray();
    } else {
      showMainWindow();
    }
  });
  tray.on('double-click', () => {
    showMainWindow();
  });
}

function createWindow() {
  if (!appIcon) {
    appIcon = resolveAppIcon();
  }
  shouldRestoreMaximized = Boolean(windowState.isMaximized);
  mainWindow = new BrowserWindow({
    x: windowState.x,
    y: windowState.y,
    width: windowState.width,
    height: windowState.height,
    minWidth: 1024,
    minHeight: 680,
    title: 'MultiChartViewer',
    icon: appIcon,
    backgroundColor: windowState.theme === 'dark' ? '#000000' : '#ffffff',
    autoHideMenuBar: true,
    show: !splashWindow,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  if (!splashWindow && shouldRestoreMaximized) {
    shouldRestoreMaximized = false;
    mainWindow.maximize();
  }

  if (splashWindow) {
    let revealed = false;
    const MIN_SPLASH_MS = 1600;
    const triggerReveal = () => {
      if (revealed) return;
      revealed = true;
      const elapsed = Date.now() - splashStartedAt;
      const waitMs = Math.max(0, MIN_SPLASH_MS - elapsed);
      setTimeout(() => closeSplashAndShowMain(), waitMs);
    };
    mainWindow.once('ready-to-show', triggerReveal);
    setTimeout(triggerReveal, 7000);
  }

  // window.open / target=_blank → system browser, http(s) only. Never open new Electron windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });

  // Block in-window navigation away from the app page (e.g. a dropped file or a link click).
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      input.key === 'F5' &&
      !input.alt &&
      !input.control &&
      !input.meta &&
      !input.shift
    ) {
      event.preventDefault();
      void reloadMainWindow();
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') {
      setTimeout(() => {
        if (!isQuitting) {
          void reloadMainWindow();
        }
      }, 400);
    }
  });

  loadRenderer(mainWindow);

  mainWindow.on('minimize', () => {
    if (!isQuitting && trayPrefs.minimizeToTray && tray) {
      setImmediate(() => hideMainWindowToTray());
    }
  });

  mainWindow.on('resize', () => scheduleSaveWindowState());
  mainWindow.on('move', () => scheduleSaveWindowState());
  mainWindow.on('maximize', () => scheduleSaveWindowState());
  mainWindow.on('unmaximize', () => scheduleSaveWindowState());

  mainWindow.on('close', (event) => {
    flushWindowState();
    if (!isQuitting && trayPrefs.closeToTray && tray) {
      event.preventDefault();
      hideMainWindowToTray();
    }
  });

  mainWindow.on('show', () => refreshTrayMenu());
  mainWindow.on('hide', () => refreshTrayMenu());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ---------------------------------------------------------------------------
// IPC input validation
// ---------------------------------------------------------------------------

const KIS_SYMBOL = /^[A-Za-z0-9.-]{1,16}$/;
const YAHOO_SYMBOL = /^[A-Za-z0-9.^=-]{1,24}$/;
const YMD = /^\d{8}$/;
const HMS = /^\d{6}$/;
const EXCD = new Set(['NAS', 'NYS', 'AMS']);

function requireMatch(value: unknown, pattern: RegExp, name: string): string {
  const str = typeof value === 'string' ? value : '';
  if (!pattern.test(str)) throw new Error(`Invalid ${name}`);
  return str;
}

function optionalMatch(value: unknown, pattern: RegExp, name: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return requireMatch(value, pattern, name);
}

function requireExcd(value: unknown): 'NAS' | 'NYS' | 'AMS' {
  if (typeof value !== 'string' || !EXCD.has(value)) throw new Error('Invalid exchange code');
  return value as 'NAS' | 'NYS' | 'AMS';
}

function requireCacheKey(raw: unknown): CandleCacheKey {
  const key = raw as Partial<CandleCacheKey> | null;
  if (
    !key ||
    typeof key.source !== 'string' ||
    typeof key.symbol !== 'string' ||
    typeof key.timeframe !== 'string' ||
    key.source.length > 32 ||
    key.symbol.length > 40 ||
    key.timeframe.length > 8
  ) {
    throw new Error('Invalid candle cache key');
  }
  return { source: key.source, symbol: key.symbol, timeframe: key.timeframe };
}

/** Rejects IPC from anything other than our own main window page. */
function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const frameUrl = event.senderFrame?.url ?? '';
  if (!mainWindow || event.sender !== mainWindow.webContents || !isAppUrl(frameUrl)) {
    throw new Error('Untrusted IPC sender');
  }
}

function handle<Args extends unknown[], R>(
  channel: string,
  fn: (...args: Args) => R
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event);
    return fn(...(args as Args));
  });
}

function requireService<T>(service: T | null, name: string): T {
  if (!service) throw new Error(`${name} not initialized`);
  return service;
}

function registerIpcHandlers() {
  handle('window:reload', async () => {
    await reloadMainWindow();
    return true;
  });

  handle('window:set-theme', (theme: unknown) => {
    const nextTheme: 'light' | 'dark' = theme === 'dark' ? 'dark' : 'light';
    nativeTheme.themeSource = nextTheme;
    windowState.theme = nextTheme;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(nextTheme === 'dark' ? '#000000' : '#ffffff');
    }
    scheduleSaveWindowState();
    return nextTheme;
  });

  handle('shell:open-external', (rawUrl: unknown) => {
    return typeof rawUrl === 'string' ? openExternalSafe(rawUrl) : false;
  });

  ipcMain.on('app:flush-complete', (_event, id: unknown) => {
    if (typeof id === 'number') pendingFlushAcks.get(id)?.();
  });

  // --- Workspace state (replaces localStorage) ---
  handle('state:get-all', () => requireService(stateStore, 'State store').getAll());
  handle('state:set', (key: unknown, rawJson: unknown) =>
    requireService(stateStore, 'State store').set(String(key), rawJson as string)
  );

  // --- KIS ---
  handle('kis:status', () => {
    return kisClient?.getStatus() ?? { configured: false, isPaper: false };
  });

  handle('kis:save-config', (config: KisConfig) => {
    return requireService(kisClient, 'KIS client').saveConfig(config ?? ({} as KisConfig));
  });

  handle('kis:daily-chart', (symbol: unknown, period: unknown, startDate?: unknown, endDate?: unknown) => {
    const p = typeof period === 'string' && ['D', 'W', 'M', 'Y'].includes(period) ? period : 'D';
    return requireService(kisClient, 'KIS client').getDailyChart(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      p as 'D' | 'W' | 'M' | 'Y',
      optionalMatch(startDate, YMD, 'startDate'),
      optionalMatch(endDate, YMD, 'endDate')
    );
  });

  handle('kis:minute-chart', (symbol: unknown, hour: unknown) => {
    return requireService(kisClient, 'KIS client').getMinuteChart(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      requireMatch(hour, HMS, 'hour')
    );
  });

  handle('kis:daily-minute-chart', (symbol: unknown, dateYmd: unknown, hour: unknown) => {
    return requireService(kisClient, 'KIS client').getDailyMinuteChart(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      requireMatch(dateYmd, YMD, 'date'),
      requireMatch(hour, HMS, 'hour')
    );
  });

  handle('kis:quote', (symbol: unknown) => {
    return requireService(kisClient, 'KIS client').getQuote(requireMatch(symbol, KIS_SYMBOL, 'symbol'));
  });

  handle('kis:us-daily-chart', (symbol: unknown, excd: unknown, gubn: unknown, bymd: unknown) => {
    const g = typeof gubn === 'string' && ['0', '1', '2'].includes(gubn) ? gubn : '0';
    return requireService(kisClient, 'KIS client').getUsDailyChart(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      requireExcd(excd),
      g as '0' | '1' | '2',
      optionalMatch(bymd, YMD, 'bymd') ?? ''
    );
  });

  handle('kis:us-minute-chart', (symbol: unknown, excd: unknown, nmin: unknown, keyb: unknown) => {
    return requireService(kisClient, 'KIS client').getUsMinuteChart(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      requireExcd(excd),
      requireMatch(nmin, /^\d{1,3}$/, 'nmin'),
      optionalMatch(keyb, /^\d{8,14}$/, 'keyb') ?? ''
    );
  });

  handle('kis:us-quote', (symbol: unknown, excd: unknown) => {
    return requireService(kisClient, 'KIS client').getUsQuote(
      requireMatch(symbol, KIS_SYMBOL, 'symbol'),
      requireExcd(excd)
    );
  });

  // --- Window / tray / notifications ---
  handle('window:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  handle('window:minimize-to-tray', () => {
    hideMainWindowToTray();
    return true;
  });

  handle('tray:get-prefs', () => trayPrefs);
  handle('tray:save-prefs', (next: Partial<TrayPrefs>) => saveTrayPrefs(next ?? {}));

  handle('notify:alert', (payload: { title?: unknown; body?: unknown }) => {
    const title = String(payload?.title ?? '').slice(0, 200);
    const body = String(payload?.body ?? '').slice(0, 1000);
    return showSystemNotification(title, body);
  });

  // --- Candle cache ---
  handle('cache:get-candles', (key: unknown) => {
    return candleCache ? candleCache.get(requireCacheKey(key)) : null;
  });

  handle('cache:upsert-candles', (key: unknown, bars: CachedCandleBar[]) => {
    return candleCache ? candleCache.upsert(requireCacheKey(key), bars) : 0;
  });

  handle('cache:replace-candles', (key: unknown, bars: CachedCandleBar[]) => {
    return candleCache ? candleCache.replace(requireCacheKey(key), bars) : 0;
  });

  handle('cache:clear-candles', (key?: unknown) => {
    if (!candleCache) return;
    return candleCache.clear(key === undefined || key === null ? undefined : requireCacheKey(key));
  });

  // --- Binance (public market data) ---
  handle(
    'binance:klines',
    (symbol: unknown, interval: unknown, limit: unknown, range: { startTime?: number; endTime?: number }) =>
      requireService(binanceClient, 'Binance client').fetchKlines(
        String(symbol),
        String(interval),
        typeof limit === 'number' ? limit : 1000,
        range ?? undefined
      )
  );

  handle('binance:tickers', (symbols: unknown) =>
    requireService(binanceClient, 'Binance client').fetchTickers(
      Array.isArray(symbols) ? symbols.map(String) : []
    )
  );

  handle('catalog:binance', (forceRefresh: unknown = false) => {
    return requireService(symbolCatalog, 'Symbol catalog').getBinanceCatalog(Boolean(forceRefresh));
  });

  // --- Yahoo ---
  handle('yahoo:search', (query: unknown, market: unknown = 'ALL') => {
    const m = market === 'YAHOO_US' || market === 'YAHOO_KR' ? market : 'ALL';
    return requireService(yahooClient, 'Yahoo client').searchSymbols(String(query ?? '').slice(0, 80), m);
  });

  handle(
    'yahoo:chart',
    (symbol: unknown, interval: unknown, params: { range?: string; period1?: number; period2?: number }) => {
      return requireService(yahooClient, 'Yahoo client').fetchChart(
        requireMatch(symbol, YAHOO_SYMBOL, 'symbol'),
        requireMatch(interval, /^\d{1,2}(m|h|d|wk|mo)$/, 'interval'),
        {
          range: optionalMatch(params?.range, /^(\d{1,4}(d|mo|y)|max|ytd)$/, 'range'),
          period1: Number.isFinite(params?.period1) ? params.period1 : undefined,
          period2: Number.isFinite(params?.period2) ? params.period2 : undefined,
        }
      );
    }
  );

  handle('yahoo:quotes', (symbols: unknown) => {
    const list = Array.isArray(symbols)
      ? symbols.filter((s): s is string => typeof s === 'string' && YAHOO_SYMBOL.test(s))
      : [];
    return requireService(yahooClient, 'Yahoo client').fetchQuotes(list);
  });

  // --- Updater ---
  handle('updater:get-state', () => portableUpdater?.getState() ?? null);
  handle('updater:get-prefs', () => portableUpdater?.getPrefs() ?? { autoCheckUpdates: true });
  handle('updater:save-prefs', (next: Partial<UpdaterPrefs>) =>
    requireService(portableUpdater, 'Updater').savePrefs(next ?? {})
  );
  handle('updater:check', () => requireService(portableUpdater, 'Updater').checkForUpdates());
  handle('updater:download', () => requireService(portableUpdater, 'Updater').downloadUpdate());
  handle('updater:install', async () => {
    const updater = requireService(portableUpdater, 'Updater');
    await requireRendererAndStoreFlush();
    return updater.installAndRestart();
  });
}

async function requireRendererAndStoreFlush(): Promise<void> {
  await requireTimeout(requestRendererFlush(), 2500);
  await requireTimeout(
    Promise.allSettled([stateStore?.flush(), candleCache?.flush()]).then(() => undefined),
    3000
  );
}

function requireTimeout(p: Promise<void>, ms: number): Promise<void> {
  return Promise.race([p, new Promise<void>((resolve) => setTimeout(resolve, ms))]);
}

app.on('second-instance', () => {
  showMainWindow();
});

let finalFlushDone = false;
app.on('before-quit', (event) => {
  isQuitting = true;
  if (finalFlushDone) return;
  // Persist renderer state + pending cache writes before the process exits.
  event.preventDefault();
  void requireRendererAndStoreFlush().finally(() => {
    finalFlushDone = true;
    app.quit();
  });
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  const userDataDir = app.getPath('userData');
  loadTrayPrefs(userDataDir);
  loadWindowState(userDataDir);
  const envDirs = app.isPackaged
    ? [process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'))]
    : [app.getAppPath()];
  kisClient = new KisClient(userDataDir, envDirs);
  binanceClient = new BinanceClient(userDataDir);
  candleCache = new CandleCacheStore(userDataDir);
  stateStore = new StateStore(userDataDir);
  symbolCatalog = new SymbolCatalogStore(userDataDir);
  yahooClient = new YahooClient();
  portableUpdater = new PortableUpdater(
    userDataDir,
    (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:status', state);
      }
    },
    () => {
      isQuitting = true;
    }
  );
  registerIpcHandlers();
  createSystemTray();
  createSplashWindow();
  createWindow();

  if (portableUpdater.getPrefs().autoCheckUpdates) {
    setTimeout(() => {
      portableUpdater?.checkForUpdates().catch(() => {});
    }, 4000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      showMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (isQuitting || !trayPrefs.closeToTray)) {
    app.quit();
  }
});
