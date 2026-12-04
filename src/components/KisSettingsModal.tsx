import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, KeyRound, RefreshCw, RotateCcw, X } from 'lucide-react';
import { getKisStatus, saveKisConfig } from '../services/kisApi';
import { ElectronUpdaterState } from '../types/electron';

export type SettingsTab = 'KIS' | 'TRAY' | 'UPDATE';

interface KisSettingsModalProps {
  initialTab?: SettingsTab;
  updaterState?: ElectronUpdaterState | null;
  onClose: () => void;
  onSaved: () => void;
}

const KIS_TEMPORARILY_DISABLED = true;

function formatBytesMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const KisSettingsModal: React.FC<KisSettingsModalProps> = ({
  initialTab = 'KIS',
  updaterState: parentUpdaterState,
  onClose,
  onSaved,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // KIS state
  const [appKey, setAppKey] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [isPaper, setIsPaper] = useState(false);
  const [kisNotice, setKisNotice] = useState<string | null>(null);

  // Tray state
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [closeToTray, setCloseToTray] = useState(true);

  // Updater state
  const [localUpdaterState, setLocalUpdaterState] = useState<ElectronUpdaterState | null>(
    parentUpdaterState ?? null
  );
  const [autoCheckUpdates, setAutoCheckUpdates] = useState(true);
  const [installError, setInstallError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);

  const isElectron = Boolean(window.electronAPI?.isElectron);
  const updaterState = parentUpdaterState ?? localUpdaterState;
  const hasUpdateHighlight =
    updaterState?.status === 'available' || updaterState?.status === 'ready';

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    getKisStatus(true).then((s) => {
      setIsPaper(s.isPaper);
      if (s.needsReentry) {
        setKisNotice(
          '저장된 KIS 키를 이 PC에서 복호화할 수 없습니다(다른 PC/계정에서 복사된 설정). 키를 다시 입력해 주세요.'
        );
      } else if (s.insecureStorage) {
        setKisNotice('OS 암호화 저장소를 사용할 수 없어 KIS 키가 암호화되지 않은 상태로 저장되어 있습니다.');
      } else {
        setKisNotice(null);
      }
    });
    window.electronAPI?.windowControls?.getTrayPrefs?.().then((prefs) => {
      setMinimizeToTray(prefs.minimizeToTray);
      setCloseToTray(prefs.closeToTray);
    });
    window.electronAPI?.updater?.getPrefs?.().then((prefs) => {
      setAutoCheckUpdates(prefs.autoCheckUpdates);
    });
    if (!parentUpdaterState) {
      window.electronAPI?.updater?.getState?.().then((st) => {
        if (st) setLocalUpdaterState(st);
      });
    }
  }, [parentUpdaterState]);

  const handleSaveKis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (KIS_TEMPORARILY_DISABLED || !isElectron) {
      return;
    }
    setSaving(true);
    try {
      await saveKisConfig({ appKey, appSecret, isPaper });
      onSaved();
      setTimeout(onClose, 600);
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: 4,
    border: '1px solid var(--mcv-border)',
    background: 'var(--mcv-bg-secondary)',
    color: 'var(--mcv-text)',
    outline: 'none',
  };

  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div className="mcv-modal" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="mcv-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={17} color="var(--mcv-accent)" />
            <span>설정 (KIS API / 시스템 트레이 / 업데이트)</span>
          </div>
          <button className="mcv-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="mcv-filter-tabs" style={{ padding: '8px 16px' }}>
          <button
            type="button"
            className={`mcv-filter-tab ${activeTab === 'KIS' ? 'active' : ''}`}
            onClick={() => setActiveTab('KIS')}
          >
            한국투자증권 (KIS)
          </button>
          <button
            type="button"
            className={`mcv-filter-tab ${activeTab === 'TRAY' ? 'active' : ''}`}
            onClick={() => setActiveTab('TRAY')}
          >
            시스템 트레이
          </button>
          <button
            type="button"
            className={`mcv-filter-tab ${activeTab === 'UPDATE' ? 'active' : ''}`}
            onClick={() => setActiveTab('UPDATE')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <span>업데이트</span>
            {hasUpdateHighlight && (
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--mcv-accent)',
                  display: 'inline-block',
                }}
              />
            )}
          </button>
        </div>

        {activeTab === 'KIS' && (
          <form
            onSubmit={handleSaveKis}
            style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div
              style={{
                fontSize: 12,
                padding: '9px 11px',
                borderRadius: 6,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: 'var(--mcv-text)',
                lineHeight: 1.55,
              }}
            >
              <strong>일시 비활성화 · 추후 업데이트 예정</strong>
              <br />
              한국투자증권(KIS) API 키 입력 기능은 현재 일시적으로 비활성화되어 있습니다. 추후 업데이트를 통해 다시 지원될 예정입니다.
              <br />
              <span style={{ color: 'var(--mcv-text-muted)' }}>
                현재 미국주식·국내주식 차트 및 검색은 API 키 없이 Yahoo Finance를 통해 이용하실 수 있습니다.
              </span>
            </div>

            {kisNotice && (
              <div
                style={{
                  fontSize: 12,
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'rgba(242, 54, 69, 0.1)',
                  border: '1px solid rgba(242, 54, 69, 0.35)',
                  color: 'var(--mcv-text)',
                }}
              >
                {kisNotice}
              </div>
            )}

            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 12,
                fontWeight: 600,
                opacity: 0.55,
              }}
            >
              <span>App Key</span>
              <input
                type="text"
                value={appKey}
                onChange={(e) => setAppKey(e.target.value)}
                placeholder="추후 업데이트 예정"
                disabled={KIS_TEMPORARILY_DISABLED || !isElectron}
                style={{ ...inputStyle, cursor: 'not-allowed' }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 12,
                fontWeight: 600,
                opacity: 0.55,
              }}
            >
              <span>App Secret</span>
              <input
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder="추후 업데이트 예정"
                disabled={KIS_TEMPORARILY_DISABLED || !isElectron}
                style={{ ...inputStyle, cursor: 'not-allowed' }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                opacity: 0.55,
                cursor: 'not-allowed',
              }}
            >
              <input
                type="checkbox"
                checked={isPaper}
                onChange={(e) => setIsPaper(e.target.checked)}
                disabled={KIS_TEMPORARILY_DISABLED || !isElectron}
              />
              <span>모의투자 서버 사용 (`openapivts.koreainvestment.com:29443`)</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button
                type="button"
                className="mcv-btn"
                onClick={onClose}
                style={{ border: '1px solid var(--mcv-border)', padding: '0 12px' }}
              >
                닫기
              </button>
              <button
                type="submit"
                disabled={KIS_TEMPORARILY_DISABLED || saving || !isElectron}
                className="mcv-btn"
                style={{
                  background: 'var(--mcv-accent)',
                  color: '#fff',
                  padding: '0 14px',
                  opacity: 0.45,
                  cursor: 'not-allowed',
                }}
              >
                저장 및 적용 (준비 중)
              </button>
            </div>
          </form>
        )}

        {activeTab === 'TRAY' && (
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                fontSize: 12,
                padding: '8px 10px',
                borderRadius: 6,
                background: 'var(--mcv-bg-secondary)',
                border: '1px solid var(--mcv-border)',
                color: 'var(--mcv-text-muted)',
                lineHeight: 1.5,
              }}
            >
              창을 닫거나 최소화할 때 앱을 종료하지 않고 Windows 우측 하단 시스템 트레이에 상주시킵니다. 트레이 아이콘 클릭 시 창이 즉시 복원되며, 완전 종료는 트레이 아이콘 우클릭 메뉴에서 선택할 수 있습니다.
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={minimizeToTray}
                disabled={!isElectron}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setMinimizeToTray(checked);
                  window.electronAPI?.windowControls?.saveTrayPrefs?.({ minimizeToTray: checked });
                }}
              />
              <span>최소화 버튼(—) 클릭 시 트레이로 숨기기</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={closeToTray}
                disabled={!isElectron}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setCloseToTray(checked);
                  window.electronAPI?.windowControls?.saveTrayPrefs?.({ closeToTray: checked });
                }}
              />
              <span>창 닫기 버튼(×) 클릭 시 종료 대신 트레이로 최소화</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <button
                type="button"
                className="mcv-btn"
                disabled={!isElectron}
                onClick={() => {
                  onClose();
                  window.electronAPI?.windowControls?.minimizeToTray?.();
                }}
                style={{
                  border: '1px solid var(--mcv-border)',
                  padding: '0 12px',
                  opacity: !isElectron ? 0.5 : 1,
                }}
              >
                지금 트레이로 숨기기
              </button>

              <button
                type="button"
                className="mcv-btn"
                onClick={onClose}
                style={{ border: '1px solid var(--mcv-border)', padding: '0 14px' }}
              >
                닫기
              </button>
            </div>
          </div>
        )}

        {activeTab === 'UPDATE' && (
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12.5,
                padding: '9px 11px',
                borderRadius: 6,
                background: 'var(--mcv-bg-secondary)',
                border: '1px solid var(--mcv-border)',
              }}
            >
              <div>
                <span style={{ color: 'var(--mcv-text-muted)' }}>현재 버전: </span>
                <strong>v{updaterState?.currentVersion ?? '0.2.0'}</strong>
                {updaterState?.latestVersion && (
                  <span style={{ color: 'var(--mcv-text-muted)', marginLeft: 8 }}>
                    · 최신: <strong style={{ color: 'var(--mcv-text)' }}>v{updaterState.latestVersion}</strong>
                  </span>
                )}
              </div>
              <button
                type="button"
                className="mcv-btn"
                onClick={() => {
                  const targetUrl =
                    updaterState?.releaseUrl ?? 'https://github.com/chunsickeee/MultiChartViewer/releases';
                  if (window.electronAPI?.windowControls?.openExternal) {
                    void window.electronAPI.windowControls.openExternal(targetUrl);
                  } else {
                    window.open(targetUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                style={{
                  fontSize: 11.5,
                  padding: '0 8px',
                  height: 24,
                  border: '1px solid var(--mcv-border)',
                  gap: 4,
                }}
              >
                <ExternalLink size={12} />
                <span>GitHub Releases</span>
              </button>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoCheckUpdates}
                disabled={!isElectron}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoCheckUpdates(checked);
                  window.electronAPI?.updater?.savePrefs?.({ autoCheckUpdates: checked });
                }}
              />
              <span>앱 실행 시 새 버전 자동 확인</span>
            </label>

            <div
              style={{
                fontSize: 12,
                padding: '10px 12px',
                borderRadius: 6,
                background: hasUpdateHighlight
                  ? 'rgba(41, 98, 255, 0.08)'
                  : updaterState?.status === 'error'
                  ? 'rgba(239, 68, 68, 0.1)'
                  : 'var(--mcv-bg-secondary)',
                border: hasUpdateHighlight
                  ? '1px solid rgba(41, 98, 255, 0.35)'
                  : updaterState?.status === 'error'
                  ? '1px solid rgba(239, 68, 68, 0.35)'
                  : '1px solid var(--mcv-border)',
                color: 'var(--mcv-text)',
                lineHeight: 1.5,
              }}
            >
              <div>
                {updaterState?.message ??
                  (isElectron
                    ? '"업데이트 확인"을 눌러 GitHub Releases에서 새 버전을 확인하세요.'
                    : '업데이트 확인·설치는 Electron 데스크톱 앱에서 지원됩니다.')}
              </div>

              {updaterState?.status === 'downloading' && (
                <div style={{ marginTop: 8 }}>
                  <div
                    style={{
                      width: '100%',
                      height: 6,
                      borderRadius: 999,
                      background: 'var(--mcv-border)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${updaterState.downloadPercent ?? 0}%`,
                        height: '100%',
                        background: 'var(--mcv-accent)',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: 11,
                      color: 'var(--mcv-text-muted)',
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>
                      {formatBytesMb(updaterState.downloadedBytes)} / {formatBytesMb(updaterState.totalBytes)}
                    </span>
                    <span>{updaterState.downloadPercent ?? 0}%</span>
                  </div>
                </div>
              )}

              {updaterState?.releaseNotes && (
                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: '1px solid var(--mcv-border)',
                    fontSize: 11.5,
                    color: 'var(--mcv-text-muted)',
                    maxHeight: 100,
                    overflowY: 'auto',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {updaterState.releaseNotes}
                </div>
              )}
            </div>

            {installError && (
              <div
                style={{
                  fontSize: 11.5,
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: 'var(--mcv-text)',
                }}
              >
                {installError}
              </div>
            )}

            <div style={{ fontSize: 11, color: 'var(--mcv-text-muted)', lineHeight: 1.45 }}>
              포터블(.zip) 업데이트 시 <code>MultiChartViewer-Data</code> 폴더(관심종목·차트 설정·드로잉·캐시)는 그대로 유지됩니다.
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 8 }}>
              <button
                type="button"
                className="mcv-btn"
                disabled={
                  !isElectron ||
                  updaterState?.status === 'checking' ||
                  updaterState?.status === 'downloading'
                }
                onClick={() => {
                  setInstallError(null);
                  window.electronAPI?.updater?.check?.().then((st) => setLocalUpdaterState(st));
                }}
                style={{
                  border: '1px solid var(--mcv-border)',
                  padding: '0 12px',
                  gap: 6,
                }}
              >
                <RefreshCw
                  size={13}
                  className={updaterState?.status === 'checking' ? 'mcv-spin' : undefined}
                />
                <span>{updaterState?.status === 'checking' ? '확인 중...' : '업데이트 확인'}</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {updaterState?.status === 'available' && updaterState.assetName && (
                  <button
                    type="button"
                    className="mcv-btn"
                    onClick={() => {
                      setInstallError(null);
                      window.electronAPI?.updater?.download?.().then((st) => setLocalUpdaterState(st));
                    }}
                    style={{
                      background: 'var(--mcv-accent)',
                      color: '#fff',
                      padding: '0 12px',
                      gap: 6,
                    }}
                  >
                    <Download size={13} />
                    <span>업데이트 다운로드</span>
                  </button>
                )}

                {updaterState?.status === 'ready' && (
                  <button
                    type="button"
                    className="mcv-btn"
                    onClick={async () => {
                      setInstallError(null);
                      const res = await window.electronAPI?.updater?.install?.();
                      if (res && !res.ok && res.message) {
                        setInstallError(res.message);
                      }
                    }}
                    style={{
                      background: 'var(--mcv-up)',
                      color: '#fff',
                      padding: '0 12px',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>지금 설치 및 재시작</span>
                  </button>
                )}

                <button
                  type="button"
                  className="mcv-btn"
                  onClick={onClose}
                  style={{ border: '1px solid var(--mcv-border)', padding: '0 14px' }}
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
