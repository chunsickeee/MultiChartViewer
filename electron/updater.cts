import { app, net } from 'electron';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { writeWebStreamToFileWithSha256, sha256OfFile } from './download.cjs';
import { readJsonFile, writeJsonFileSafe } from './jsonStore.cjs';
import { compareVersions, normalizeVersion, parseSha256 } from './version.cjs';

export { compareVersions } from './version.cjs';

export const GITHUB_OWNER = 'chunsickeee';
export const GITHUB_REPO = 'MultiChartViewer';
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

/** Folder (inside the install dir) holding the previous version while an update is applied. */
const BACKUP_DIR_NAME = '.mcv-update-backup';
const PRESERVED_ENTRIES = [
  'MultiChartViewer-Data',
  'MHD-Data',
  'TV-MultiChart-Data',
  'portable-data',
  BACKUP_DIR_NAME,
];

export type UpdaterStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'ready'
  | 'error';

export interface UpdaterState {
  status: UpdaterStatusKind;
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

export interface UpdaterPrefs {
  autoCheckUpdates: boolean;
}

const DEFAULT_UPDATER_PREFS: UpdaterPrefs = {
  autoCheckUpdates: true,
};

interface GitHubAssetRaw {
  name?: string;
  size?: number;
  browser_download_url?: string;
  digest?: string | null;
}

interface GitHubReleaseRaw {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAssetRaw[];
}

function escapePsSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

function isAllowedDownloadUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && ALLOWED_DOWNLOAD_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function execPowerShellExtract(zipPath: string, extractDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const command =
      'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
      '[System.IO.Compression.ZipFile]::ExtractToDirectory($env:MCV_ZIP_PATH, $env:MCV_EXTRACT_DIR)';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      {
        env: {
          ...process.env,
          MCV_ZIP_PATH: zipPath,
          MCV_EXTRACT_DIR: extractDir,
        },
        windowsHide: true,
      },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
          return;
        }
        resolve();
      }
    );
  });
}

function findExtractedAppRoot(extractDir: string, expectedExeName: string): string | null {
  const directExe = path.join(extractDir, expectedExeName);
  if (fs.existsSync(directExe)) {
    return extractDir;
  }

  const entries = fs.readdirSync(extractDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidateDir = path.join(extractDir, entry.name);
    if (fs.existsSync(path.join(candidateDir, expectedExeName))) {
      return candidateDir;
    }
  }
  return null;
}

function safeRemoveDir(dirPath: string): boolean {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch {
    return false;
  }
}

function prepareStagingDir(tempBase: string): string {
  const defaultDir = path.join(tempBase, 'MultiChartViewer-Update');
  if (safeRemoveDir(defaultDir)) {
    fs.mkdirSync(defaultDir, { recursive: true });
    return defaultDir;
  }
  const fallbackDir = path.join(tempBase, `MultiChartViewer-Update-${Date.now()}`);
  fs.mkdirSync(fallbackDir, { recursive: true });
  return fallbackDir;
}

/**
 * Builds the PowerShell script that swaps the install directory contents:
 *  1. waits for this process to exit,
 *  2. moves current app files into `.mcv-update-backup`,
 *  3. copies the new version in,
 *  4. on any failure removes the partial copy and restores the backup (rollback),
 *  5. relaunches whichever version is now in place.
 * The backup folder is deleted by the new version once it starts successfully.
 */
export function buildApplyUpdateScript(opts: {
  pid: number;
  sourceDir: string;
  installDir: string;
  exeName: string;
  stagingDir: string;
  logPath: string;
}): string {
  const q = (v: string) => `'${escapePsSingleQuoted(v)}'`;
  const preserved = PRESERVED_ENTRIES.map(q).join(', ');
  return [
    '$ErrorActionPreference = "Stop"',
    `$targetPid = ${Math.floor(opts.pid)}`,
    `$sourceDir = ${q(opts.sourceDir)}`,
    `$installDir = ${q(opts.installDir)}`,
    `$exeName = ${q(opts.exeName)}`,
    `$stagingDir = ${q(opts.stagingDir)}`,
    `$logPath = ${q(opts.logPath)}`,
    `$backupDir = Join-Path $installDir ${q(BACKUP_DIR_NAME)}`,
    `$preserved = @(${preserved})`,
    '',
    'function Write-Log([string]$msg) {',
    '  try { Add-Content -LiteralPath $logPath -Value ("{0:u} {1}" -f (Get-Date), $msg) -Encoding UTF8 } catch {}',
    '}',
    '',
    'function Invoke-WithRetry([scriptblock]$action) {',
    '  for ($try = 0; $try -lt 20; $try++) {',
    '    try { & $action; return } catch { if ($try -eq 19) { throw }; Start-Sleep -Milliseconds 500 }',
    '  }',
    '}',
    '',
    '# Only touch app runtime files, never unrelated user files placed in the folder.',
    '$newNames = @(Get-ChildItem -LiteralPath $sourceDir -Force | ForEach-Object { $_.Name })',
    'function Test-AppEntry($item) {',
    '  if ($preserved -contains $item.Name) { return $false }',
    '  if ($newNames -contains $item.Name) { return $true }',
    '  if ($item.Name -eq $exeName) { return $true }',
    "  if ($item.PSIsContainer) { return @('locales', 'resources', 'swiftshader') -contains $item.Name }",
    "  if (@('.dll', '.pak', '.bin', '.dat') -contains $item.Extension) { return $true }",
    "  if ($item.Name -like 'LICENSE*' -or $item.Name -eq 'vk_swiftshader_icd.json') { return $true }",
    '  return $false',
    '}',
    '',
    'Write-Log "Update started: $sourceDir -> $installDir"',
    'for ($i = 0; $i -lt 120; $i++) {',
    '  if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }',
    '  Start-Sleep -Milliseconds 250',
    '}',
    'Start-Sleep -Milliseconds 400',
    '',
    'try {',
    '  if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force }',
    '  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null',
    '  Get-ChildItem -LiteralPath $installDir -Force | Where-Object { Test-AppEntry $_ } | ForEach-Object {',
    '    $item = $_',
    '    Invoke-WithRetry { Move-Item -LiteralPath $item.FullName -Destination $backupDir -Force }',
    '  }',
    '  Get-ChildItem -LiteralPath $sourceDir -Force | Where-Object { $preserved -notcontains $_.Name } | ForEach-Object {',
    '    $item = $_',
    '    Invoke-WithRetry { Copy-Item -LiteralPath $item.FullName -Destination $installDir -Recurse -Force }',
    '  }',
    '  if (-not (Test-Path -LiteralPath (Join-Path $installDir $exeName))) { throw "New executable missing after copy" }',
    '  Write-Log "UPDATE_OK"',
    '} catch {',
    '  Write-Log ("ERROR: " + $_.Exception.Message)',
    '  try {',
    '    Get-ChildItem -LiteralPath $installDir -Force | Where-Object { Test-AppEntry $_ } | ForEach-Object {',
    '      Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue',
    '    }',
    '    Get-ChildItem -LiteralPath $backupDir -Force | ForEach-Object {',
    '      $item = $_',
    '      Invoke-WithRetry { Move-Item -LiteralPath $item.FullName -Destination $installDir -Force }',
    '    }',
    '    Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue',
    '    Write-Log "ROLLBACK_OK"',
    '  } catch {',
    '    Write-Log ("ROLLBACK_FAILED: " + $_.Exception.Message + " (backup kept at " + $backupDir + ")")',
    '  }',
    '}',
    '',
    '$exePath = Join-Path $installDir $exeName',
    'if (Test-Path -LiteralPath $exePath) {',
    '  Start-Process -FilePath $exePath -WorkingDirectory $installDir',
    '}',
    'Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue',
    '',
  ].join('\r\n');
}

export class PortableUpdater {
  private prefsPath: string;
  private logPath: string;
  private prefs: UpdaterPrefs = { ...DEFAULT_UPDATER_PREFS };
  private state: UpdaterState;
  private availableAssetUrl: string | null = null;
  private expectedSha256: string | null = null;
  private checksumAssetUrl: string | null = null;
  private extractedRootDir: string | null = null;
  private stagingBaseDir: string | null = null;
  private onStateChange: (state: UpdaterState) => void;
  private onRequestQuit: () => void;

  constructor(
    userDataDir: string,
    onStateChange: (state: UpdaterState) => void,
    onRequestQuit: () => void
  ) {
    this.prefsPath = path.join(userDataDir, 'updater-prefs.json');
    this.logPath = path.join(userDataDir, 'update.log');
    this.onStateChange = onStateChange;
    this.onRequestQuit = onRequestQuit;
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      releaseUrl: GITHUB_RELEASES_PAGE,
      isPackaged: app.isPackaged,
    };
    this.loadPrefs();
    this.finalizePreviousUpdate();
  }

  private getInstallDir(): string {
    return process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
  }

  /** Removes the previous-version backup after a successful update and reports rollbacks. */
  private finalizePreviousUpdate(): void {
    if (!app.isPackaged) return;
    const backupDir = path.join(this.getInstallDir(), BACKUP_DIR_NAME);
    let log = '';
    try {
      log = fs.existsSync(this.logPath) ? fs.readFileSync(this.logPath, 'utf-8') : '';
    } catch {
      log = '';
    }
    const lastResult = log
      .split(/\r?\n/)
      .reverse()
      .find((line) => /UPDATE_OK|ROLLBACK_OK|ROLLBACK_FAILED/.test(line));

    if (lastResult?.includes('UPDATE_OK') && fs.existsSync(backupDir)) {
      try {
        fs.rmSync(backupDir, { recursive: true, force: true });
      } catch (err) {
        console.warn('[updater] Failed to remove update backup:', err);
      }
    }

    if (lastResult && /ROLLBACK/.test(lastResult)) {
      this.state = {
        ...this.state,
        status: 'error',
        message: lastResult.includes('ROLLBACK_OK')
          ? '이전 업데이트 적용 중 오류가 발생하여 기존 버전으로 복구되었습니다.'
          : `업데이트 복구에 실패했습니다. 설치 폴더의 ${BACKUP_DIR_NAME} 폴더에 이전 버전이 보관되어 있습니다.`,
      };
    }

    if (lastResult) {
      try {
        fs.renameSync(this.logPath, `${this.logPath}.prev`);
      } catch {
        // ignore
      }
    }
  }

  private loadPrefs(): void {
    const raw = readJsonFile<Partial<UpdaterPrefs>>(this.prefsPath);
    this.prefs = {
      autoCheckUpdates:
        typeof raw?.autoCheckUpdates === 'boolean'
          ? raw.autoCheckUpdates
          : DEFAULT_UPDATER_PREFS.autoCheckUpdates,
    };
  }

  getPrefs(): UpdaterPrefs {
    return { ...this.prefs };
  }

  savePrefs(next: Partial<UpdaterPrefs>): UpdaterPrefs {
    this.prefs = {
      autoCheckUpdates:
        typeof next.autoCheckUpdates === 'boolean'
          ? next.autoCheckUpdates
          : this.prefs.autoCheckUpdates,
    };
    writeJsonFileSafe(this.prefsPath, this.prefs);
    return this.getPrefs();
  }

  getState(): UpdaterState {
    return { ...this.state };
  }

  private setState(next: UpdaterState): UpdaterState {
    this.state = { ...next };
    this.onStateChange(this.getState());
    return this.getState();
  }

  async checkForUpdates(): Promise<UpdaterState> {
    if (this.state.status === 'checking' || this.state.status === 'downloading') {
      return this.getState();
    }

    const currentVersion = app.getVersion();
    this.setState({
      ...this.state,
      status: 'checking',
      currentVersion,
      message: 'GitHub Releases에서 최신 버전을 확인하고 있습니다...',
    });

    try {
      const res = await fetch(GITHUB_LATEST_API, {
        headers: {
          'User-Agent': `MultiChartViewer/${currentVersion}`,
          Accept: 'application/vnd.github+json',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 404) {
        this.availableAssetUrl = null;
        return this.setState({
          status: 'up-to-date',
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE,
          isPackaged: app.isPackaged,
          lastCheckedAt: Date.now(),
          message:
            '현재 등록된 공개 릴리즈가 없거나 저장소가 비공개 상태입니다. 첫 릴리즈 게시 및 Public 전환 후 자동 확인됩니다.',
        });
      }

      if (res.status === 403 || res.status === 429) {
        return this.setState({
          ...this.state,
          status: 'error',
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE,
          lastCheckedAt: Date.now(),
          message: 'GitHub API 요청 제한에 도달했습니다. 잠시 후 다시 시도해 주세요.',
        });
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const release = (await res.json()) as GitHubReleaseRaw;
      const latestVersion = normalizeVersion(release.tag_name ?? release.name ?? '');
      if (!latestVersion) {
        return this.setState({
          status: 'up-to-date',
          currentVersion,
          releaseUrl: release.html_url ?? GITHUB_RELEASES_PAGE,
          isPackaged: app.isPackaged,
          lastCheckedAt: Date.now(),
          message: '최신 버전을 사용 중입니다.',
        });
      }

      const assets = Array.isArray(release.assets) ? release.assets : [];
      const zipAsset =
        assets.find((a) => typeof a.name === 'string' && /portable.*\.zip$/i.test(a.name)) ??
        assets.find((a) => typeof a.name === 'string' && /\.zip$/i.test(a.name));
      const checksumAsset = zipAsset?.name
        ? assets.find((a) => a.name === `${zipAsset.name}.sha256`)
        : undefined;

      const hasNewer = compareVersions(latestVersion, currentVersion) > 0;
      if (!hasNewer) {
        this.availableAssetUrl = null;
        return this.setState({
          status: 'up-to-date',
          currentVersion,
          latestVersion,
          releaseName: release.name ?? `v${latestVersion}`,
          releaseUrl: release.html_url ?? GITHUB_RELEASES_PAGE,
          publishedAt: release.published_at,
          isPackaged: app.isPackaged,
          lastCheckedAt: Date.now(),
          message: `현재 최신 버전(v${currentVersion})을 사용 중입니다.`,
        });
      }

      const zipUrl = isAllowedDownloadUrl(zipAsset?.browser_download_url)
        ? zipAsset!.browser_download_url!
        : null;
      this.availableAssetUrl = zipUrl;
      this.expectedSha256 = parseSha256(zipAsset?.digest);
      this.checksumAssetUrl = isAllowedDownloadUrl(checksumAsset?.browser_download_url)
        ? checksumAsset!.browser_download_url!
        : null;
      this.extractedRootDir = null;
      const verifiable = Boolean(this.expectedSha256 || this.checksumAssetUrl);

      return this.setState({
        status: 'available',
        currentVersion,
        latestVersion,
        releaseName: release.name ?? `v${latestVersion}`,
        releaseNotes: (release.body ?? '').trim(),
        releaseUrl: release.html_url ?? GITHUB_RELEASES_PAGE,
        publishedAt: release.published_at,
        assetName: zipUrl ? zipAsset?.name : undefined,
        assetSize: zipUrl ? zipAsset?.size : undefined,
        isPackaged: app.isPackaged,
        lastCheckedAt: Date.now(),
        message: !zipUrl
          ? `새 버전 v${latestVersion}이(가) 출시되었습니다. (자동 설치용 .zip 파일이 없어 릴리즈 페이지를 확인해 주세요.)`
          : !verifiable
          ? `새 버전 v${latestVersion}이(가) 출시되었지만 무결성 체크섬이 없어 자동 설치할 수 없습니다. 릴리즈 페이지에서 직접 받아 주세요.`
          : `새 버전 v${latestVersion}을(를) 다운로드할 수 있습니다.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')
          ? 'GitHub 서버 응답 시간이 초과되었습니다.'
          : err instanceof Error
          ? `업데이트 확인 실패: ${err.message}`
          : '업데이트 확인 중 오류가 발생했습니다.';
      return this.setState({
        ...this.state,
        status: 'error',
        currentVersion,
        releaseUrl: GITHUB_RELEASES_PAGE,
        lastCheckedAt: Date.now(),
        message: msg,
      });
    }
  }

  private async resolveExpectedSha256(): Promise<string> {
    if (this.expectedSha256) return this.expectedSha256;
    if (this.checksumAssetUrl) {
      const res = await fetch(this.checksumAssetUrl, {
        redirect: 'follow',
        headers: { 'User-Agent': `MultiChartViewer/${app.getVersion()}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`체크섬 파일 다운로드 실패 (HTTP ${res.status})`);
      const parsed = parseSha256(await res.text());
      if (parsed) return parsed;
    }
    throw new Error('릴리즈에 무결성 체크섬(SHA-256)이 없어 설치를 중단했습니다.');
  }

  private appendDiagnosticLog(line: string): void {
    try {
      fs.mkdirSync(path.dirname(this.logPath), { recursive: true });
      fs.appendFileSync(this.logPath, `[${new Date().toISOString()}] ${line}\n`, 'utf-8');
    } catch {
      // ignore logging failures
    }
  }

  async downloadUpdate(): Promise<UpdaterState> {
    if (this.state.status === 'downloading') {
      return this.getState();
    }
    if (!this.availableAssetUrl || !this.state.assetName) {
      return this.setState({
        ...this.state,
        status: 'error',
        message: '다운로드할 업데이트 패키지(.zip) URL이 없습니다.',
      });
    }
    if (!this.expectedSha256 && !this.checksumAssetUrl) {
      return this.setState({
        ...this.state,
        status: 'error',
        message: '릴리즈에 무결성 체크섬(SHA-256)이 없어 자동 설치를 진행할 수 없습니다.',
      });
    }

    let stagingDir: string;
    try {
      stagingDir = prepareStagingDir(app.getPath('temp'));
    } catch (err) {
      return this.setState({
        ...this.state,
        status: 'error',
        message: `임시 폴더 준비 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      });
    }

    const zipPath = path.join(stagingDir, path.basename(this.state.assetName));
    const extractDir = path.join(stagingDir, 'extracted');

    const expectedTotal = this.state.assetSize ?? 0;
    this.setState({
      ...this.state,
      status: 'downloading',
      downloadPercent: 0,
      downloadedBytes: 0,
      totalBytes: expectedTotal,
      message: `${this.state.assetName} 다운로드 중...`,
    });

    try {
      const expected = await this.resolveExpectedSha256();
      const maxAttempts = 2;
      let downloaded = 0;
      let contentLength = expectedTotal;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (attempt > 1) {
          try {
            fs.rmSync(zipPath, { force: true, maxRetries: 3, retryDelay: 100 });
          } catch {
            // ignore
          }
          this.setState({
            ...this.state,
            status: 'downloading',
            downloadPercent: 0,
            downloadedBytes: 0,
            totalBytes: expectedTotal,
            message: `무결성 검증에 실패하여 다시 다운로드합니다... (${attempt}/${maxAttempts})`,
          });
        }

        const res = await net.fetch(this.availableAssetUrl, {
          redirect: 'follow',
          headers: {
            'User-Agent': `MultiChartViewer/${app.getVersion()}`,
          },
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }

        const hasEncoding = Boolean(res.headers.get('content-encoding'));
        const headerLength = !hasEncoding ? Number(res.headers.get('content-length') ?? 0) : 0;
        contentLength = headerLength || expectedTotal;
        let lastEmitAt = 0;

        const streamResult = await writeWebStreamToFileWithSha256(
          res.body,
          zipPath,
          (bytes) => {
            const now = Date.now();
            if (now - lastEmitAt >= 120) {
              lastEmitAt = now;
              const percent =
                contentLength > 0 ? Math.min(99, Math.round((bytes / contentLength) * 100)) : undefined;
              this.setState({
                ...this.state,
                status: 'downloading',
                downloadPercent: percent,
                downloadedBytes: bytes,
                totalBytes: contentLength || bytes,
                message:
                  percent !== undefined
                    ? `다운로드 중... (${percent}%)`
                    : `다운로드 중... (${(bytes / (1024 * 1024)).toFixed(1)} MB)`,
              });
            }
          }
        );

        downloaded = streamResult.bytes;
        if (downloaded === 0 || !fs.existsSync(zipPath)) {
          throw new Error('다운로드된 파일이 비어 있습니다.');
        }

        if (headerLength > 0 && downloaded !== headerLength) {
          this.appendDiagnosticLog(
            `DOWNLOAD_TRUNCATED attempt=${attempt} bytes=${downloaded} expectedBytes=${headerLength}`
          );
          if (attempt < maxAttempts) continue;
          safeRemoveDir(stagingDir);
          throw new Error(
            `다운로드가 중간에 중단되었습니다 (${downloaded}/${headerLength} 바이트).`
          );
        }

        this.setState({
          ...this.state,
          status: 'downloading',
          downloadPercent: 100,
          downloadedBytes: downloaded,
          totalBytes: contentLength || downloaded,
          message: '무결성(SHA-256) 검증 중...',
        });

        const actual = streamResult.sha256;
        // Re-hash from disk to make sure what we extract is exactly what was verified.
        const onDisk = await sha256OfFile(zipPath);
        if (actual === expected && onDisk === expected) {
          break;
        }

        this.appendDiagnosticLog(
          `SHA256_MISMATCH attempt=${attempt} bytes=${downloaded} contentLength=${contentLength} expected=${expected} stream=${actual} disk=${onDisk}`
        );

        if (attempt < maxAttempts) continue;

        safeRemoveDir(stagingDir);
        if (actual !== onDisk) {
          throw new Error(
            `무결성 검증 실패: 디스크 저장 중 데이터가 손상되었습니다 (예상 ${expected.slice(0, 8)}, 스트림 ${actual.slice(0, 8)}, 파일 ${onDisk.slice(0, 8)}).`
          );
        }
        throw new Error(
          `무결성 검증 실패: 다운로드한 파일의 SHA-256이 릴리즈와 일치하지 않습니다 (예상 ${expected.slice(0, 8)}, 수신 ${onDisk.slice(0, 8)}).`
        );
      }

      this.setState({
        ...this.state,
        message: '압축 해제 및 설치 준비 중...',
      });

      fs.mkdirSync(extractDir, { recursive: true });
      await execPowerShellExtract(zipPath, extractDir);

      const expectedExeName = app.isPackaged
        ? path.basename(app.getPath('exe'))
        : 'MultiChartViewer.exe';
      const resolvedRoot =
        findExtractedAppRoot(extractDir, expectedExeName) ??
        findExtractedAppRoot(extractDir, 'MultiChartViewer.exe');
      if (!resolvedRoot) {
        throw new Error('압축 파일 내부에서 MultiChartViewer.exe를 찾지 못했습니다.');
      }

      this.stagingBaseDir = stagingDir;
      this.extractedRootDir = resolvedRoot;

      return this.setState({
        ...this.state,
        status: 'ready',
        downloadPercent: 100,
        downloadedBytes: downloaded,
        totalBytes: contentLength || downloaded,
        message: `v${this.state.latestVersion ?? ''} 설치 준비가 완료되었습니다. 재시작 시 업데이트가 적용됩니다.`,
      });
    } catch (err) {
      return this.setState({
        ...this.state,
        status: 'error',
        message: `업데이트 다운로드 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      });
    }
  }

  installAndRestart(): { ok: boolean; message?: string } {
    if (process.platform !== 'win32') {
      return {
        ok: false,
        message: '자동 설치는 Windows 포터블 빌드에서만 지원됩니다.',
      };
    }
    if (!app.isPackaged) {
      return {
        ok: false,
        message:
          '개발 모드(npm run dev:electron)에서는 자동 교체를 실행하지 않습니다. 패키징된 포터블(.exe)에서 동작합니다.',
      };
    }
    if (
      this.state.status !== 'ready' ||
      !this.extractedRootDir ||
      !this.stagingBaseDir ||
      !fs.existsSync(this.extractedRootDir)
    ) {
      return {
        ok: false,
        message: '먼저 업데이트 다운로드를 완료해 주세요.',
      };
    }

    const currentExePath = app.getPath('exe');
    const scriptPath = path.join(this.stagingBaseDir, 'apply-update.ps1');
    const script = buildApplyUpdateScript({
      pid: process.pid,
      sourceDir: this.extractedRootDir,
      installDir: this.getInstallDir(),
      exeName: path.basename(currentExePath),
      stagingDir: this.stagingBaseDir,
      logPath: this.logPath,
    });

    try {
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      fs.writeFileSync(scriptPath, Buffer.concat([bom, Buffer.from(script, 'utf8')]));

      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        }
      );
      child.unref();

      this.onRequestQuit();
      setTimeout(() => {
        app.quit();
      }, 120);

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message: `업데이트 설치 스크립트 실행 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      };
    }
  }
}
