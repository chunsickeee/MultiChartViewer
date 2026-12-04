import React, { useState } from 'react';
import { X } from 'lucide-react';
import { MaLineConfig, MaSettingsConfig } from '../types/chart';

export const DEFAULT_MA_SETTINGS: MaSettingsConfig = {
  lines: [
    { id: 'ma-1', period: 5, color: '#ff9800', lineWidth: 1, visible: true },
    { id: 'ma-2', period: 20, color: '#e040fb', lineWidth: 1, visible: true },
    { id: 'ma-3', period: 60, color: '#7e57c2', lineWidth: 1, visible: true },
    { id: 'ma-4', period: 120, color: '#546e7a', lineWidth: 1, visible: true },
  ],
  labelsOnPriceScale: true,
  valuesInStatusLine: true,
  inputsInStatusLine: true,
};

const QUICK_COLORS = [
  '#ff9800',
  '#e040fb',
  '#7e57c2',
  '#546e7a',
  '#2962ff',
  '#089981',
  '#f23645',
  '#131722',
];

interface MaSettingsModalProps {
  initialSettings: MaSettingsConfig;
  initialTab?: 'inputs' | 'style';
  onClose: () => void;
  onSave: (next: MaSettingsConfig) => void;
}

export const MaSettingsModal: React.FC<MaSettingsModalProps> = ({
  initialSettings,
  initialTab = 'style',
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<'inputs' | 'style'>(initialTab);
  const [draft, setDraft] = useState<MaSettingsConfig>(() => ({
    ...initialSettings,
    lines: initialSettings.lines.map((l) => ({ ...l })),
  }));

  const updateLine = (idx: number, patch: Partial<MaLineConfig>) => {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));
  };

  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div
        className="mcv-modal"
        style={{ width: 410 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mcv-modal-header">
          <span>MAs</span>
          <button className="mcv-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Inputs / Style 탭 */}
        <div className="mcv-ma-modal-tabs">
          <button
            type="button"
            className={`mcv-ma-modal-tab ${tab === 'inputs' ? 'active' : ''}`}
            onClick={() => setTab('inputs')}
          >
            Inputs
          </button>
          <button
            type="button"
            className={`mcv-ma-modal-tab ${tab === 'style' ? 'active' : ''}`}
            onClick={() => setTab('style')}
          >
            Style
          </button>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tab === 'inputs' ? (
            <>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--mcv-text-muted)' }}>
                MOVING AVERAGE LENGTHS (단위일수)
              </div>
              {draft.lines.map((line, idx) => (
                <div
                  key={line.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: line.color,
                        display: 'inline-block',
                      }}
                    />
                    <span style={{ fontWeight: 500 }}>MA #{idx + 1} Length</span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={line.period}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(500, Number(e.target.value) || 1));
                      updateLine(idx, { period: val });
                    }}
                    className="mcv-ma-num-input"
                  />
                </div>
              ))}
            </>
          ) : (
            <>
              {draft.lines.map((line, idx) => (
                <div
                  key={line.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      minWidth: 105,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={line.visible}
                      onChange={(e) => updateLine(idx, { visible: e.target.checked })}
                    />
                    <span style={{ fontWeight: 500 }}>MA{line.period}</span>
                  </label>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {/* 색상 스와치 박스 */}
                    <label
                      className="mcv-ma-color-box"
                      title="이평선 색상 변경"
                    >
                      <span
                        className="mcv-ma-color-swatch"
                        style={{ background: line.color }}
                      />
                      <span
                        className="mcv-ma-color-line"
                        style={{
                          background: line.color,
                          height: line.lineWidth,
                        }}
                      />
                      <input
                        type="color"
                        value={line.color}
                        onChange={(e) => updateLine(idx, { color: e.target.value })}
                        style={{
                          position: 'absolute',
                          opacity: 0,
                          width: 0,
                          height: 0,
                          pointerEvents: 'none',
                        }}
                      />
                    </label>

                    {/* 빠른 색상 프리셋 */}
                    <select
                      value={QUICK_COLORS.includes(line.color) ? line.color : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          updateLine(idx, { color: e.target.value });
                        }
                      }}
                      className="mcv-ma-select"
                      title="빠른 색상 선택"
                    >
                      <option value="#ff9800">주황</option>
                      <option value="#e040fb">분홍</option>
                      <option value="#7e57c2">보라</option>
                      <option value="#546e7a">회색</option>
                      <option value="#2962ff">파랑</option>
                      <option value="#089981">초록</option>
                      <option value="#f23645">빨강</option>
                      <option value="#131722">검정</option>
                      {!QUICK_COLORS.includes(line.color) && (
                        <option value="custom">커스텀</option>
                      )}
                    </select>

                    {/* 선 굵기 */}
                    <select
                      value={line.lineWidth}
                      onChange={(e) =>
                        updateLine(idx, {
                          lineWidth: Number(e.target.value) as 1 | 2 | 3 | 4,
                        })
                      }
                      className="mcv-ma-select"
                      title="선 굵기"
                    >
                      <option value={1}>1px</option>
                      <option value={2}>2px</option>
                      <option value={3}>3px</option>
                      <option value={4}>4px</option>
                    </select>
                  </div>
                </div>
              ))}

              <div className="mcv-flyout-sep" style={{ margin: '4px 0' }} />

              <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--mcv-text-muted)' }}>
                OUTPUT VALUES
              </div>
              <label className="mcv-ma-check-row">
                <input
                  type="checkbox"
                  checked={draft.labelsOnPriceScale}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, labelsOnPriceScale: e.target.checked }))
                  }
                />
                <span>Labels on price scale</span>
              </label>
              <label className="mcv-ma-check-row">
                <input
                  type="checkbox"
                  checked={draft.valuesInStatusLine}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, valuesInStatusLine: e.target.checked }))
                  }
                />
                <span>Values in status line</span>
              </label>
              <label className="mcv-ma-check-row">
                <input
                  type="checkbox"
                  checked={draft.inputsInStatusLine}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, inputsInStatusLine: e.target.checked }))
                  }
                />
                <span>Inputs in status line</span>
              </label>
            </>
          )}
        </div>

        {/* 하단 Defaults / Cancel / Ok 버튼 */}
        <div className="mcv-ma-modal-footer">
          <button
            type="button"
            className="mcv-btn"
            style={{ border: '1px solid var(--mcv-border)', padding: '0 10px' }}
            onClick={() =>
              setDraft({
                ...DEFAULT_MA_SETTINGS,
                lines: DEFAULT_MA_SETTINGS.lines.map((l) => ({ ...l })),
              })
            }
          >
            Defaults
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="mcv-btn"
              style={{ border: '1px solid var(--mcv-border)', padding: '0 12px' }}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="mcv-btn"
              style={{
                background: 'var(--mcv-text)',
                color: 'var(--mcv-bg)',
                padding: '0 16px',
                fontWeight: 600,
              }}
              onClick={() => {
                onSave(draft);
                onClose();
              }}
            >
              Ok
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
