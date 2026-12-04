import React, { useState } from 'react';
import { AlarmPlus, X } from 'lucide-react';
import {
  AlertCondition,
  AlertFrequency,
  PriceAlert,
  SymbolInfo,
} from '../types/chart';
import { SymbolIcon } from './SymbolIcon';

interface CreateAlertModalProps {
  initialSymbol: SymbolInfo;
  initialPrice: number;
  editingAlert?: PriceAlert | null;
  onClose: () => void;
  onSave: (draft: {
    symbolInfo: SymbolInfo;
    condition: AlertCondition;
    targetPrice: number;
    frequency: AlertFrequency;
    message?: string;
  }) => void;
}

export function formatAlertConditionLabel(cond: AlertCondition): string {
  if (cond === 'crossing_up') return 'Crossing Up';
  if (cond === 'crossing_down') return 'Crossing Down';
  return 'Crossing';
}

export const CreateAlertModal: React.FC<CreateAlertModalProps> = ({
  initialSymbol,
  initialPrice,
  editingAlert,
  onClose,
  onSave,
}) => {
  const symbolInfo = editingAlert?.symbolInfo ?? initialSymbol;
  const defaultPrice = editingAlert?.targetPrice ?? initialPrice;

  const [condition, setCondition] = useState<AlertCondition>(
    editingAlert?.condition ?? 'crossing'
  );
  const [priceInput, setPriceInput] = useState<string>(
    Number.isFinite(defaultPrice) && defaultPrice > 0
      ? defaultPrice.toFixed(symbolInfo.precision)
      : ''
  );
  const [frequency, setFrequency] = useState<AlertFrequency>(
    editingAlert?.frequency ?? 'once'
  );
  const [message, setMessage] = useState<string>(editingAlert?.message ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(priceInput.replace(/,/g, '').trim());
    if (!Number.isFinite(num) || num <= 0) {
      setErrorText('유효한 목표 가격을 입력하세요.');
      return;
    }
    onSave({
      symbolInfo,
      condition,
      targetPrice: num,
      frequency,
      message: message.trim() || undefined,
    });
    onClose();
  };

  const fieldStyle: React.CSSProperties = {
    width: '100%',
    height: 34,
    padding: '0 10px',
    borderRadius: 6,
    border: '1px solid var(--mcv-border)',
    background: 'var(--mcv-bg-secondary)',
    color: 'var(--mcv-text)',
    fontFamily: 'inherit',
    fontSize: 13,
    outline: 'none',
  };

  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div className="mcv-modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="mcv-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlarmPlus size={17} color="var(--mcv-accent)" />
            <span>
              {editingAlert
                ? `Edit Alert on ${symbolInfo.displaySymbol}`
                : `Create Alert on ${symbolInfo.displaySymbol}`}
            </span>
          </div>
          <button type="button" className="mcv-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              borderRadius: 6,
              background: 'var(--mcv-bg-secondary)',
              border: '1px solid var(--mcv-border)',
            }}
          >
            <SymbolIcon symbolInfo={symbolInfo} size={20} />
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              {symbolInfo.displaySymbol}
              <span style={{ fontWeight: 400, color: 'var(--mcv-text-muted)', marginLeft: 6 }}>
                {symbolInfo.name} · {symbolInfo.exchange}
              </span>
            </div>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            <span>Condition</span>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as AlertCondition)}
              style={fieldStyle}
            >
              <option value="crossing">Crossing (목표가 교차)</option>
              <option value="crossing_up">Crossing Up (상향 돌파)</option>
              <option value="crossing_down">Crossing Down (하향 돌파)</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            <span>Value ({symbolInfo.currency})</span>
            <input
              autoFocus
              type="text"
              value={priceInput}
              onChange={(e) => {
                setPriceInput(e.target.value);
                setErrorText(null);
              }}
              placeholder="목표 가격 입력"
              style={{ ...fieldStyle, fontVariantNumeric: 'tabular-nums' }}
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600 }}>
            <span>Trigger</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`mcv-filter-tab ${frequency === 'once' ? 'active' : ''}`}
                style={{
                  flex: 1,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--mcv-border)',
                }}
                onClick={() => setFrequency('once')}
              >
                Only once (1회)
              </button>
              <button
                type="button"
                className={`mcv-filter-tab ${frequency === 'every_time' ? 'active' : ''}`}
                style={{
                  flex: 1,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--mcv-border)',
                }}
                onClick={() => setFrequency('every_time')}
              >
                Every time (반복)
              </button>
            </div>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            <span>Message (선택)</span>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={`${symbolInfo.displaySymbol} ${formatAlertConditionLabel(condition)} ${priceInput || '...'}`}
              style={fieldStyle}
            />
          </label>

          {errorText && (
            <div style={{ fontSize: 12, color: 'var(--mcv-down)' }}>{errorText}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="mcv-btn"
              onClick={onClose}
              style={{ border: '1px solid var(--mcv-border)', padding: '0 14px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="mcv-btn"
              style={{
                background: 'var(--mcv-text)',
                color: 'var(--mcv-bg)',
                padding: '0 16px',
                fontWeight: 600,
              }}
            >
              {editingAlert ? 'Save' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
