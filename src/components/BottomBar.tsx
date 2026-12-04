import React, { useEffect, useState } from 'react';
import { Calendar, Keyboard, Settings2 } from 'lucide-react';
import { ScaleModeType } from '../types/chart';

export type ChartRangeKey = number | 'all' | 'ytd';

interface BottomBarProps {
  scaleMode: ScaleModeType;
  autoScale: boolean;
  invertScale: boolean;
  activeRangeLabel?: string | null;
  onSelectRange: (days: ChartRangeKey, label: string) => void;
  onOpenGoTo: () => void;
  onTogglePercent: () => void;
  onToggleLog: () => void;
  onToggleAuto: () => void;
  onToggleInvert: () => void;
  onOpenShortcuts: () => void;
}

const RANGES: { label: string; days: ChartRangeKey }[] = [
  { label: '1D', days: 1 },
  { label: '5D', days: 5 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: 'YTD', days: 'ytd' },
  { label: '1Y', days: 365 },
  { label: '5Y', days: 1825 },
  { label: 'All', days: 'all' },
];

export const BottomBar: React.FC<BottomBarProps> = ({
  scaleMode,
  autoScale,
  invertScale,
  activeRangeLabel,
  onSelectRange,
  onOpenGoTo,
  onTogglePercent,
  onToggleLog,
  onToggleAuto,
  onToggleInvert,
  onOpenShortcuts,
}) => {
  const [clock, setClock] = useState('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const kst = new Date(now.getTime() + 9 * 3600 * 1000);
      const hh = String(kst.getUTCHours()).padStart(2, '0');
      const mm = String(kst.getUTCMinutes()).padStart(2, '0');
      const ss = String(kst.getUTCSeconds()).padStart(2, '0');
      setClock(`${hh}:${mm}:${ss} UTC+9`);
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="mcv-bottombar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        {RANGES.map((r) => {
          const isActive = activeRangeLabel === r.label;
          return (
            <button
              key={r.label}
              className="mcv-range-btn"
              onClick={() => onSelectRange(r.days, r.label)}
              style={{
                color: isActive ? 'var(--mcv-accent)' : undefined,
                fontWeight: isActive ? 600 : undefined,
              }}
            >
              {r.label}
            </button>
          );
        })}
        <div className="mcv-sep" />
        <button className="mcv-range-btn" onClick={onOpenGoTo} title="특정 날짜로 이동 (Go to)">
          <Calendar size={14} />
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--mcv-text)' }}>
          {clock}
        </span>
        <div className="mcv-sep" />
        <button
          className="mcv-range-btn"
          onClick={onTogglePercent}
          style={{
            color: scaleMode === 'percent' ? 'var(--mcv-accent)' : undefined,
            fontWeight: scaleMode === 'percent' ? 600 : 500,
          }}
          title="퍼센트 스케일 (Alt + P)"
        >
          %
        </button>
        <button
          className="mcv-range-btn"
          onClick={onToggleLog}
          style={{
            color: scaleMode === 'log' ? 'var(--mcv-accent)' : undefined,
            fontWeight: scaleMode === 'log' ? 600 : 500,
          }}
          title="로그 스케일 (Alt + L)"
        >
          log
        </button>
        <button
          className="mcv-range-btn"
          onClick={onToggleAuto}
          style={{
            color: autoScale ? 'var(--mcv-accent)' : undefined,
            fontWeight: autoScale ? 600 : 500,
          }}
          title="자동 스케일 (Auto)"
        >
          auto
        </button>
        <button
          className="mcv-range-btn"
          onClick={onToggleInvert}
          style={{
            color: invertScale ? 'var(--mcv-accent)' : undefined,
          }}
          title="가격축 반전 (Alt + I)"
        >
          <Settings2 size={13} />
        </button>
        <div className="mcv-sep" />
        <button
          className="mcv-range-btn"
          onClick={onOpenShortcuts}
          title="키보드 단축키 (Ctrl + /)"
          aria-label="키보드 단축키"
        >
          <Keyboard size={14} />
        </button>
      </div>
    </div>
  );
};
