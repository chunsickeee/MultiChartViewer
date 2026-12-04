import {
  app,
  BrowserWindow,
  ipcMain,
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
import { BinanceClient, BinanceConfig } from './binanceClient.cjs';
import { CandleCacheKey, CandleCacheStore, CachedCandleBar } from './candleCache.cjs';
import { KisClient, KisConfig } from './kisClient.cjs';
import { SymbolCatalogStore } from './symbolCatalog.cjs';
import { createAppTrayIcon } from './trayIcon.cjs';
import { PortableUpdater, UpdaterPrefs } from './updater.cjs';
import { YahooClient } from './yahooClient.cjs';

/**
 * Resolves a portable `userData` directory beside the executable (or workspace in dev)
 * so candle caches, KIS config, and Chromium storage (`localStorage`) move together.
 * Falls back silently to Electron's default `userData` if the target folder is read-only.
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
  } catch {
    // Keep default AppData path if portable directory is not writable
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

function reloadMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (mainWindow.webContents.isCrashed()) {
    if (devServerUrl) {
      void mainWindow.loadURL(devServerUrl);
    } else {
      void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
    return;
  }
  mainWindow.webContents.reloadIgnoringCache();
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
  try {
    if (!fs.existsSync(windowStatePath)) return;
    const parsed = JSON.parse(fs.readFileSync(windowStatePath, 'utf-8')) as Partial<WindowStatePrefs>;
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
  } catch {
    windowState = { ...DEFAULT_WINDOW_STATE };
    nativeTheme.themeSource = 'light';
  }
}

function flushWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !windowStatePath) return;
  try {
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
    fs.mkdirSync(path.dirname(windowStatePath), { recursive: true });
    fs.writeFileSync(windowStatePath, JSON.stringify(windowState, null, 2), 'utf-8');
  } catch {
    // Ignore write failures
  }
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
let symbolCatalog: SymbolCatalogStore | null = null;
let yahooClient: YahooClient | null = null;
let portableUpdater: PortableUpdater | null = null;

function loadTrayPrefs(userDataDir: string): void {
  trayPrefsPath = path.join(userDataDir, 'tray-prefs.json');
  try {
    if (fs.existsSync(trayPrefsPath)) {
      const parsed = JSON.parse(fs.readFileSync(trayPrefsPath, 'utf-8')) as Partial<TrayPrefs>;
      trayPrefs = {
        minimizeToTray: parsed.minimizeToTray !== false,
        closeToTray: parsed.closeToTray !== false,
      };
    }
  } catch {
    trayPrefs = { ...DEFAULT_TRAY_PREFS };
  }
}

function saveTrayPrefs(next: Partial<TrayPrefs>): TrayPrefs {
  trayPrefs = {
    minimizeToTray:
      next.minimizeToTray !== undefined ? Boolean(next.minimizeToTray) : trayPrefs.minimizeToTray,
    closeToTray: next.closeToTray !== undefined ? Boolean(next.closeToTray) : trayPrefs.closeToTray,
  };
  if (trayPrefsPath) {
    try {
      fs.mkdirSync(path.dirname(trayPrefsPath), { recursive: true });
      fs.writeFileSync(trayPrefsPath, JSON.stringify(trayPrefs, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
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
        reloadMainWindow();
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
      sandbox: false,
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

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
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
      reloadMainWindow();
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') {
      setTimeout(() => {
        if (!isQuitting) {
          reloadMainWindow();
        }
      }, 400);
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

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

function registerIpcHandlers() {
  ipcMain.handle('window:reload', () => {
    reloadMainWindow();
    return true;
  });

  ipcMain.handle('window:set-theme', (_event, theme: 'light' | 'dark') => {
    const nextTheme: 'light' | 'dark' = theme === 'dark' ? 'dark' : 'light';
    nativeTheme.themeSource = nextTheme;
    windowState.theme = nextTheme;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(nextTheme === 'dark' ? '#000000' : '#ffffff');
    }
    scheduleSaveWindowState();
    return nextTheme;
  });

  ipcMain.handle('shell:open-external', (_event, rawUrl: string) => {
    if (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl)) {
      return shell.openExternal(rawUrl).then(() => true);
    }
    return false;
  });

  ipcMain.handle('kis:status', () => {
    return kisClient?.getStatus() ?? { configured: false, isPaper: false };
  });

  ipcMain.handle('kis:save-config', (_event, config: KisConfig) => {
    if (!kisClient) throw new Error('KIS client not initialized');
    return kisClient.saveConfig(config);
  });

  ipcMain.handle(
    'kis:daily-chart',
    (_event, symbol: string, period: 'D' | 'W' | 'M' | 'Y', startDate?: string, endDate?: string) => {
      if (!kisClient) throw new Error('KIS client not initialized');
      return kisClient.getDailyChart(symbol, period, startDate, endDate);
    }
  );

  ipcMain.handle('kis:minute-chart', (_event, symbol: string, hour: string) => {
    if (!kisClient) throw new Error('KIS client not initialized');
    return kisClient.getMinuteChart(symbol, hour);
  });

  ipcMain.handle(
    'kis:daily-minute-chart',
    (_event, symbol: string, dateYmd: string, hour: string) => {
      if (!kisClient) throw new Error('KIS client not initialized');
      return kisClient.getDailyMinuteChart(symbol, dateYmd, hour);
    }
  );

  ipcMain.handle('kis:quote', (_event, symbol: string) => {
    if (!kisClient) throw new Error('KIS client not initialized');
    return kisClient.getQuote(symbol);
  });

  ipcMain.handle(
    'kis:us-daily-chart',
    (_event, symbol: string, excd: 'NAS' | 'NYS' | 'AMS', gubn: '0' | '1' | '2', bymd: string) => {
      if (!kisClient) throw new Error('KIS client not initialized');
      return kisClient.getUsDailyChart(symbol, excd, gubn, bymd);
    }
  );

  ipcMain.handle(
    'kis:us-minute-chart',
    (_event, symbol: string, excd: 'NAS' | 'NYS' | 'AMS', nmin: string, keyb: string) => {
      if (!kisClient) throw new Error('KIS client not initialized');
      return kisClient.getUsMinuteChart(symbol, excd, nmin, keyb);
    }
  );

  ipcMain.handle('kis:us-quote', (_event, symbol: string, excd: 'NAS' | 'NYS' | 'AMS') => {
    if (!kisClient) throw new Error('KIS client not initialized');
    return kisClient.getUsQuote(symbol, excd);
  });

  ipcMain.handle('window:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('window:minimize-to-tray', () => {
    hideMainWindowToTray();
    return true;
  });

  ipcMain.handle('tray:get-prefs', () => {
    return trayPrefs;
  });

  ipcMain.handle('tray:save-prefs', (_event, next: Partial<TrayPrefs>) => {
    return saveTrayPrefs(next);
  });

  ipcMain.handle(
    'notify:alert',
    (_event, payload: { title: string; body: string }) => {
      return showSystemNotification(payload.title, payload.body);
    }
  );

  ipcMain.handle('cache:get-candles', (_event, key: CandleCacheKey) => {
    return candleCache ? candleCache.get(key) : null;
  });

  ipcMain.handle(
    'cache:upsert-candles',
    (_event, key: CandleCacheKey, bars: CachedCandleBar[], isLive: boolean) => {
      if (!candleCache) return bars;
      return candleCache.upsert(key, bars, isLive);
    }
  );

  ipcMain.handle('cache:clear-candles', (_event, key?: CandleCacheKey) => {
    if (!candleCache) return;
    return candleCache.clear(key);
  });

  ipcMain.handle('binance:status', () => {
    return binanceClient?.getStatus() ?? { configured: false, useTestnet: false };
  });

  ipcMain.handle('binance:save-config', (_event, config: BinanceConfig) => {
    if (!binanceClient) throw new Error('Binance client not initialized');
    return binanceClient.saveConfig(config);
  });

  ipcMain.handle('catalog:binance', (_event, forceRefresh = false) => {
    if (!symbolCatalog) throw new Error('Symbol catalog not initialized');
    const cfg = binanceClient?.getConfig();
    return symbolCatalog.getBinanceCatalog(
      Boolean(forceRefresh),
      cfg?.apiKey,
      Boolean(cfg?.useTestnet)
    );
  });

  ipcMain.handle(
    'yahoo:search',
    (_event, query: string, market: 'ALL' | 'YAHOO_US' | 'YAHOO_KR' = 'ALL') => {
      if (!yahooClient) throw new Error('Yahoo client not initialized');
      return yahooClient.searchSymbols(query, market);
    }
  );

  ipcMain.handle(
    'yahoo:chart',
    (
      _event,
      symbol: string,
      interval: string,
      params: { range?: string; period1?: number; period2?: number }
    ) => {
      if (!yahooClient) throw new Error('Yahoo client not initialized');
      return yahooClient.fetchChart(symbol, interval, params ?? {});
    }
  );

  ipcMain.handle('yahoo:quotes', (_event, symbols: string[]) => {
    if (!yahooClient) throw new Error('Yahoo client not initialized');
    return yahooClient.fetchQuotes(Array.isArray(symbols) ? symbols : []);
  });

  ipcMain.handle('updater:get-state', () => {
    return portableUpdater?.getState() ?? null;
  });

  ipcMain.handle('updater:get-prefs', () => {
    return portableUpdater?.getPrefs() ?? { autoCheckUpdates: true };
  });

  ipcMain.handle('updater:save-prefs', (_event, next: Partial<UpdaterPrefs>) => {
    if (!portableUpdater) throw new Error('Updater not initialized');
    return portableUpdater.savePrefs(next ?? {});
  });

  ipcMain.handle('updater:check', () => {
    if (!portableUpdater) throw new Error('Updater not initialized');
    return portableUpdater.checkForUpdates();
  });

  ipcMain.handle('updater:download', () => {
    if (!portableUpdater) throw new Error('Updater not initialized');
    return portableUpdater.downloadUpdate();
  });

  ipcMain.handle('updater:install', () => {
    if (!portableUpdater) throw new Error('Updater not initialized');
    return portableUpdater.installAndRestart();
  });
}

app.on('second-instance', () => {
  showMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  const userDataDir = app.getPath('userData');
  loadTrayPrefs(userDataDir);
  loadWindowState(userDataDir);
  kisClient = new KisClient(userDataDir, app.getAppPath());
  binanceClient = new BinanceClient(userDataDir);
  candleCache = new CandleCacheStore(userDataDir);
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
