import React, { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { getKisStatus, saveKisConfig } from '../services/kisApi';

interface KisSettingsModalProps {
  onClose: () => void;
  onSaved: () => void;
}

type SettingsTab = 'KIS' | 'TRAY';
const KIS_TEMPORARILY_DISABLED = true;

export const KisSettingsModal: React.FC<KisSettingsModalProps> = ({ onClose, onSaved }) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('KIS');

  // KIS state
  const [appKey, setAppKey] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [isPaper, setIsPaper] = useState(false);

  // Tray state
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [closeToTray, setCloseToTray] = useState(true);

  const [saving, setSaving] = useState(false);

  const isElectron = Boolean(window.electronAPI?.isElectron);

  useEffect(() => {
    getKisStatus(true).then((s) => {
      setIsPaper(s.isPaper);
    });
    window.electronAPI?.windowControls?.getTrayPrefs?.().then((prefs) => {
      setMinimizeToTray(prefs.minimizeToTray);
      setCloseToTray(prefs.closeToTray);
    });
  }, []);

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
            <span>설정 (KIS API / 시스템 트레이)</span>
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
      </div>
    </div>
  );
};
