import { app } from 'electron';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

export const GITHUB_OWNER = 'chunsickeee';
export const GITHUB_REPO = 'MultiChartViewer';
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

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

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

function parseSemver(raw: string): ParsedSemver | null {
  const clean = normalizeVersion(raw);
  const match = clean.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    major: Number(match[1] || 0),
    minor: Number(match[2] || 0),
    patch: Number(match[3] || 0),
    prerelease: match[4] ?? '',
  };
}

/**
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    return normalizeVersion(a).localeCompare(normalizeVersion(b));
  }
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease);
}

function escapePsSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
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

export class PortableUpdater {
  private prefsPath: string;
  private prefs: UpdaterPrefs = { ...DEFAULT_UPDATER_PREFS };
  private state: UpdaterState;
  private availableAssetUrl: string | null = null;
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
    this.onStateChange = onStateChange;
    this.onRequestQuit = onRequestQuit;
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      releaseUrl: GITHUB_RELEASES_PAGE,
      isPackaged: app.isPackaged,
    };
    this.loadPrefs();
  }

  private loadPrefs(): void {
    try {
      if (!fs.existsSync(this.prefsPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.prefsPath, 'utf8')) as Partial<UpdaterPrefs>;
      this.prefs = {
        autoCheckUpdates:
          typeof raw.autoCheckUpdates === 'boolean'
            ? raw.autoCheckUpdates
            : DEFAULT_UPDATER_PREFS.autoCheckUpdates,
      };
    } catch {
      this.prefs = { ...DEFAULT_UPDATER_PREFS };
    }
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
    try {
      fs.writeFileSync(this.prefsPath, JSON.stringify(this.prefs, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(GITHUB_LATEST_API, {
        headers: {
          'User-Agent': `MultiChartViewer/${currentVersion}`,
          Accept: 'application/vnd.github+json',
        },
        signal: controller.signal,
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

      this.availableAssetUrl = zipAsset?.browser_download_url ?? null;
      this.extractedRootDir = null;

      return this.setState({
        status: 'available',
        currentVersion,
        latestVersion,
        releaseName: release.name ?? `v${latestVersion}`,
        releaseNotes: (release.body ?? '').trim(),
        releaseUrl: release.html_url ?? GITHUB_RELEASES_PAGE,
        publishedAt: release.published_at,
        assetName: zipAsset?.name,
        assetSize: zipAsset?.size,
        isPackaged: app.isPackaged,
        lastCheckedAt: Date.now(),
        message: zipAsset
          ? `새 버전 v${latestVersion}을(를) 다운로드할 수 있습니다.`
          : `새 버전 v${latestVersion}이(가) 출시되었습니다. (자동 설치용 .zip 파일이 없어 릴리즈 페이지를 확인해 주세요.)`,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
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
    } finally {
      clearTimeout(timer);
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

    const stagingDir = path.join(app.getPath('temp'), 'MultiChartViewer-Update');
    const zipPath = path.join(stagingDir, this.state.assetName);
    const extractDir = path.join(stagingDir, 'extracted');

    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
      fs.mkdirSync(stagingDir, { recursive: true });
    } catch (err) {
      return this.setState({
        ...this.state,
        status: 'error',
        message: `임시 폴더 준비 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      });
    }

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
      const res = await fetch(this.availableAssetUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': `MultiChartViewer/${app.getVersion()}`,
        },
      });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const contentLength = Number(res.headers.get('content-length') ?? 0) || expectedTotal;
      const outStream = fs.createWriteStream(zipPath);
      const nodeStream = Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream);

      let downloaded = 0;
      let lastEmitAt = 0;

      await new Promise<void>((resolve, reject) => {
        nodeStream.on('data', (chunk: Buffer) => {
          downloaded += chunk.length;
          const now = Date.now();
          if (now - lastEmitAt >= 120) {
            lastEmitAt = now;
            const percent =
              contentLength > 0 ? Math.min(99, Math.round((downloaded / contentLength) * 100)) : undefined;
            this.setState({
              ...this.state,
              status: 'downloading',
              downloadPercent: percent,
              downloadedBytes: downloaded,
              totalBytes: contentLength || downloaded,
              message:
                percent !== undefined
                  ? `다운로드 중... (${percent}%)`
                  : `다운로드 중... (${(downloaded / (1024 * 1024)).toFixed(1)} MB)`,
            });
          }
        });
        nodeStream.on('error', (err) => {
          outStream.destroy();
          reject(err);
        });
        outStream.on('error', reject);
        outStream.on('finish', resolve);
        nodeStream.pipe(outStream);
      });

      if (downloaded === 0 || !fs.existsSync(zipPath)) {
        throw new Error('다운로드된 파일이 비어 있습니다.');
      }

      this.setState({
        ...this.state,
        status: 'downloading',
        downloadPercent: 100,
        downloadedBytes: downloaded,
        totalBytes: contentLength || downloaded,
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
    const exeName = path.basename(currentExePath);
    const installDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(currentExePath);
    const targetExePath = path.join(installDir, exeName);
    const scriptPath = path.join(this.stagingBaseDir, 'apply-update.ps1');

    const scriptLines = [
      '$ErrorActionPreference = "Stop"',
      `$targetPid = ${process.pid}`,
      `$sourceDir = '${escapePsSingleQuoted(this.extractedRootDir)}'`,
      `$installDir = '${escapePsSingleQuoted(installDir)}'`,
      `$targetExe = '${escapePsSingleQuoted(targetExePath)}'`,
      `$stagingDir = '${escapePsSingleQuoted(this.stagingBaseDir)}'`,
      '$preserved = @("MultiChartViewer-Data", "MHD-Data", "TV-MultiChart-Data", "portable-data")',
      '',
      'for ($i = 0; $i -lt 120; $i++) {',
      '  if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }',
      '  Start-Sleep -Milliseconds 250',
      '}',
      'Start-Sleep -Milliseconds 400',
      '',
      'Get-ChildItem -LiteralPath $sourceDir -Force | ForEach-Object {',
      '  if ($preserved -contains $_.Name) { return }',
      '  for ($try = 0; $try -lt 6; $try++) {',
      '    try {',
      '      Copy-Item -LiteralPath $_.FullName -Destination $installDir -Recurse -Force',
      '      break',
      '    } catch {',
      '      if ($try -eq 5) { throw }',
      '      Start-Sleep -Milliseconds 400',
      '    }',
      '  }',
      '}',
      '',
      'if (Test-Path -LiteralPath $targetExe) {',
      '  Start-Process -FilePath $targetExe -WorkingDirectory $installDir',
      '}',
      'Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue',
      '',
    ];

    try {
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      const body = Buffer.from(scriptLines.join('\r\n'), 'utf8');
      fs.writeFileSync(scriptPath, Buffer.concat([bom, body]));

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
