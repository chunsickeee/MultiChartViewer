import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';

interface GoToDateModalProps {
  onClose: () => void;
  onGoToDate: (targetUnixSec: number) => void;
  onGoToRange: (fromUnixSec: number, toUnixSec: number) => void;
}

type GoToTab = 'date' | 'range';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getTodayKstParts(): { y: number; m: number; d: number; ymd: string } {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  const d = kst.getUTCDate();
  const ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { y, m, d, ymd };
}

function formatYmdFromDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseKstInputToUnixSec(ymd: string, hm: string): number | null {
  const dateMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(ymd.trim());
  if (!dateMatch) return null;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(hm.trim() || '00:00');
  if (!timeMatch) return null;

  const y = Number(dateMatch[1]);
  const m = Number(dateMatch[2]);
  const d = Number(dateMatch[3]);
  const hh = Number(timeMatch[1]);
  const mm = Number(timeMatch[2]);
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;

  // Chart displays KST (UTC+9)
  return Math.floor(Date.UTC(y, m - 1, d, hh - 9, mm, 0) / 1000);
}

export const GoToDateModal: React.FC<GoToDateModalProps> = ({
  onClose,
  onGoToDate,
  onGoToRange,
}) => {
  const today = useMemo(() => getTodayKstParts(), []);
  const prevWeek = useMemo(() => {
    const kstPrev = new Date(Date.now() + 9 * 3600 * 1000 - 7 * 86400 * 1000);
    return formatYmdFromDate(
      kstPrev.getUTCFullYear(),
      kstPrev.getUTCMonth() + 1,
      kstPrev.getUTCDate()
    );
  }, []);

  const [tab, setTab] = useState<GoToTab>('date');
  const [dateStr, setDateStr] = useState(today.ymd);
  const [timeStr, setTimeStr] = useState('00:00');

  const [fromDateStr, setFromDateStr] = useState(prevWeek);
  const [fromTimeStr, setFromTimeStr] = useState('00:00');
  const [toDateStr, setToDateStr] = useState(today.ymd);
  const [toTimeStr, setToTimeStr] = useState('23:59');
  const [activeRangeField, setActiveRangeField] = useState<'from' | 'to'>('from');

  const [viewYear, setViewYear] = useState(today.y);
  const [viewMonth, setViewMonth] = useState(today.m); // 1..12
  const [errorText, setErrorText] = useState<string | null>(null);

  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    // Monday-first weekday index (Mo=0 .. Su=6)
    const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const prevMonthDays = new Date(Date.UTC(viewYear, viewMonth - 1, 0)).getUTCDate();

    const cells: Array<{
      ymd: string;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const day = prevMonthDays - i;
      const prevM = viewMonth === 1 ? 12 : viewMonth - 1;
      const prevY = viewMonth === 1 ? viewYear - 1 : viewYear;
      cells.push({ ymd: formatYmdFromDate(prevY, prevM, day), day, inCurrentMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ ymd: formatYmdFromDate(viewYear, viewMonth, d), day: d, inCurrentMonth: true });
    }

    let nextDay = 1;
    while (cells.length < 42) {
      const nextM = viewMonth === 12 ? 1 : viewMonth + 1;
      const nextY = viewMonth === 12 ? viewYear + 1 : viewYear;
      cells.push({
        ymd: formatYmdFromDate(nextY, nextM, nextDay),
        day: nextDay,
        inCurrentMonth: false,
      });
      nextDay += 1;
    }

    return cells;
  }, [viewYear, viewMonth]);

  const stepMonth = (delta: number) => {
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setViewYear(nextY);
    setViewMonth(nextM);
  };

  const syncCalendarMonthFromStr = (ymd: string) => {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(ymd.trim());
    if (m) {
      const yy = Number(m[1]);
      const mm = Number(m[2]);
      if (yy >= 1990 && yy <= 2100 && mm >= 1 && mm <= 12) {
        setViewYear(yy);
        setViewMonth(mm);
      }
    }
  };

  const handleSelectCalendarDay = (ymd: string) => {
    setErrorText(null);
    if (tab === 'date') {
      setDateStr(ymd);
    } else if (activeRangeField === 'from') {
      setFromDateStr(ymd);
      if (ymd > toDateStr) {
        setToDateStr(ymd);
      }
      setActiveRangeField('to');
    } else {
      setToDateStr(ymd);
      if (ymd < fromDateStr) {
        setFromDateStr(ymd);
      }
    }
    syncCalendarMonthFromStr(ymd);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    if (tab === 'date') {
      const sec = parseKstInputToUnixSec(dateStr, timeStr);
      if (sec === null) {
        setErrorText('날짜(YYYY-MM-DD) 또는 시간(HH:MM) 형식을 확인하세요.');
        return;
      }
      onGoToDate(sec);
      onClose();
      return;
    }

    const fromSec = parseKstInputToUnixSec(fromDateStr, fromTimeStr);
    const toSec = parseKstInputToUnixSec(toDateStr, toTimeStr);
    if (fromSec === null || toSec === null) {
      setErrorText('시작/종료 날짜 또는 시간 형식을 확인하세요.');
      return;
    }
    if (fromSec >= toSec) {
      setErrorText('시작 시점은 종료 시점보다 이전이어야 합니다.');
      return;
    }
    onGoToRange(fromSec, toSec);
    onClose();
  };

  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div className="mcv-goto-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mcv-goto-header">
          <span>Go to</span>
          <button type="button" className="mcv-btn" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="mcv-goto-tabs">
          <button
            type="button"
            className={`mcv-goto-tab ${tab === 'date' ? 'active' : ''}`}
            onClick={() => {
              setTab('date');
              setErrorText(null);
              syncCalendarMonthFromStr(dateStr);
            }}
          >
            Date
          </button>
          <button
            type="button"
            className={`mcv-goto-tab ${tab === 'range' ? 'active' : ''}`}
            onClick={() => {
              setTab('range');
              setErrorText(null);
              syncCalendarMonthFromStr(fromDateStr);
            }}
          >
            Custom range
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mcv-goto-body">
          {tab === 'date' ? (
            <div className="mcv-goto-input-row">
              <div className="mcv-goto-input-box">
                <input
                  type="text"
                  value={dateStr}
                  onChange={(e) => {
                    setDateStr(e.target.value);
                    syncCalendarMonthFromStr(e.target.value);
                  }}
                  placeholder="YYYY-MM-DD"
                />
                <Calendar size={14} color="var(--mcv-text-muted)" />
              </div>
              <div className="mcv-goto-input-box time">
                <input
                  type="text"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                  placeholder="HH:MM"
                />
                <Clock size={14} color="var(--mcv-text-muted)" />
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                className={`mcv-goto-range-group ${activeRangeField === 'from' ? 'focused' : ''}`}
                onClick={() => setActiveRangeField('from')}
              >
                <span className="mcv-goto-range-label">From</span>
                <div className="mcv-goto-input-row">
                  <div className="mcv-goto-input-box">
                    <input
                      type="text"
                      value={fromDateStr}
                      onFocus={() => setActiveRangeField('from')}
                      onChange={(e) => {
                        setFromDateStr(e.target.value);
                        syncCalendarMonthFromStr(e.target.value);
                      }}
                      placeholder="YYYY-MM-DD"
                    />
                    <Calendar size={14} color="var(--mcv-text-muted)" />
                  </div>
                  <div className="mcv-goto-input-box time">
                    <input
                      type="text"
                      value={fromTimeStr}
                      onFocus={() => setActiveRangeField('from')}
                      onChange={(e) => setFromTimeStr(e.target.value)}
                      placeholder="HH:MM"
                    />
                    <Clock size={14} color="var(--mcv-text-muted)" />
                  </div>
                </div>
              </div>

              <div
                className={`mcv-goto-range-group ${activeRangeField === 'to' ? 'focused' : ''}`}
                onClick={() => setActiveRangeField('to')}
              >
                <span className="mcv-goto-range-label">To</span>
                <div className="mcv-goto-input-row">
                  <div className="mcv-goto-input-box">
                    <input
                      type="text"
                      value={toDateStr}
                      onFocus={() => setActiveRangeField('to')}
                      onChange={(e) => {
                        setToDateStr(e.target.value);
                        syncCalendarMonthFromStr(e.target.value);
                      }}
                      placeholder="YYYY-MM-DD"
                    />
                    <Calendar size={14} color="var(--mcv-text-muted)" />
                  </div>
                  <div className="mcv-goto-input-box time">
                    <input
                      type="text"
                      value={toTimeStr}
                      onFocus={() => setActiveRangeField('to')}
                      onChange={(e) => setToTimeStr(e.target.value)}
                      placeholder="HH:MM"
                    />
                    <Clock size={14} color="var(--mcv-text-muted)" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Month Calendar */}
          <div className="mcv-goto-cal">
            <div className="mcv-goto-cal-nav">
              <button type="button" className="mcv-btn" onClick={() => stepMonth(-1)}>
                <ChevronLeft size={16} />
              </button>
              <span className="mcv-goto-cal-title">
                {MONTHS[viewMonth - 1]} {viewYear}
              </span>
              <button type="button" className="mcv-btn" onClick={() => stepMonth(1)}>
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="mcv-goto-cal-weekdays">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="mcv-goto-cal-grid">
              {calendarCells.map((cell) => {
                const isSelectedSingle = tab === 'date' && cell.ymd === dateStr;
                const isRangeEdge =
                  tab === 'range' && (cell.ymd === fromDateStr || cell.ymd === toDateStr);
                const isInRange =
                  tab === 'range' && cell.ymd > fromDateStr && cell.ymd < toDateStr;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    className={`mcv-goto-cal-day ${
                      !cell.inCurrentMonth ? 'muted' : ''
                    } ${isSelectedSingle || isRangeEdge ? 'selected' : ''} ${
                      isInRange ? 'in-range' : ''
                    }`}
                    onClick={() => handleSelectCalendarDay(cell.ymd)}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>

          {errorText && (
            <div style={{ fontSize: 11.5, color: 'var(--mcv-down)', textAlign: 'center' }}>
              {errorText}
            </div>
          )}

          <div className="mcv-goto-footer">
            <button
              type="button"
              className="mcv-btn"
              onClick={onClose}
              style={{
                border: '1px solid var(--mcv-border)',
                padding: '0 14px',
                height: 32,
                fontWeight: 500,
              }}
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
                height: 32,
                fontWeight: 600,
              }}
            >
              Go to
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
