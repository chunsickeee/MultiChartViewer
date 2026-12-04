import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Bookmark,
  AlarmClock,
  ChevronDown,
  ChevronRight,
  Trash2,
  Pencil,
  X,
} from 'lucide-react';
import { AlertLogEntry, PriceAlert, SymbolInfo, WatchlistEntry } from '../types/chart';
import { quoteKey } from '../services/dataSources/types';
import { useQuotes } from '../state/quoteStore';
import { formatPrice, formatVolume } from '../utils/indicators';
import { AlertsPanel } from './AlertsPanel';
import { SymbolIcon } from './SymbolIcon';

export type RightPanelMode = 'watchlist' | 'alerts' | null;

interface WatchlistPanelProps {
  entries: WatchlistEntry[];
  activeSymbol: SymbolInfo;
  alerts: PriceAlert[];
  alertLogs: AlertLogEntry[];
  unreadAlertCount: number;
  rightPanelMode: RightPanelMode;
  onChangeRightPanelMode: (mode: RightPanelMode) => void;
  onMarkAlertsRead: () => void;
  onOpenCreateAlert: () => void;
  onEditAlert: (alert: PriceAlert) => void;
  onToggleAlertStatus: (alertId: string) => void;
  onDeleteAlert: (alertId: string) => void;
  onBulkAlertAction: (action: 'stop_all' | 'restart_all' | 'remove_inactive' | 'clear_log') => void;
  onSelectSymbol: (sym: SymbolInfo) => void;
  onRemoveSymbol?: (sym: SymbolInfo) => void;
  onAddSectionAbove: (anchorSymbolKey: string) => string;
  onRenameSection: (sectionId: string, title: string) => void;
  onRemoveSection: (sectionId: string) => void;
  onToggleSectionCollapse: (sectionId: string) => void;
  onReorderEntries?: (nextEntries: WatchlistEntry[]) => void;
  onOpenSearch: (targetSectionId?: string) => void;
}

type WatchlistContextMenuState =
  | { kind: 'symbol'; symbolKey: string; x: number; y: number }
  | { kind: 'section'; sectionId: string; title: string; x: number; y: number }
  | null;

function openExternalUrl(url: string): void {
  if (window.electronAPI?.windowControls?.openExternal) {
    void window.electronAPI.windowControls.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function YoutubeRailIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M21.58 7.19a2.5 2.5 0 0 0-1.76-1.77C18.25 5 12 5 12 5s-6.25 0-7.82.42A2.5 2.5 0 0 0 2.42 7.19 26.2 26.2 0 0 0 2 12a26.2 26.2 0 0 0 .42 4.81 2.5 2.5 0 0 0 1.76 1.77C5.75 19 12 19 12 19s6.25 0 7.82-.42a2.5 2.5 0 0 0 1.76-1.77A26.2 26.2 0 0 0 22 12a26.2 26.2 0 0 0-.42-4.81Z"
        fill="#ff0000"
      />
      <path d="M10 15.02 15.2 12 10 8.98v6.04Z" fill="#ffffff" />
    </svg>
  );
}

function SectionDividerIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="2" y="4.5" width="12" height="7" rx="1.5" />
      <line x1="4.5" y1="8" x2="6.5" y2="8" />
      <line x1="7.5" y1="8" x2="9.5" y2="8" />
      <line x1="10.5" y1="8" x2="12" y2="8" />
    </svg>
  );
}

export const WatchlistPanel: React.FC<WatchlistPanelProps> = ({
  entries,
  activeSymbol,
  alerts,
  alertLogs,
  unreadAlertCount,
  rightPanelMode,
  onChangeRightPanelMode,
  onMarkAlertsRead,
  onOpenCreateAlert,
  onEditAlert,
  onToggleAlertStatus,
  onDeleteAlert,
  onBulkAlertAction,
  onSelectSymbol,
  onRemoveSymbol,
  onAddSectionAbove,
  onRenameSection,
  onRemoveSection,
  onToggleSectionCollapse,
  onReorderEntries,
  onOpenSearch,
}) => {
  // Subscribes only this panel to the quote store (100ms batches), not the whole App.
  const quotes = useQuotes();
  const [contextMenu, setContextMenu] = useState<WatchlistContextMenuState>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [tickFlashes, setTickFlashes] = useState<
    Record<string, { prefix: string; changed: string; dir: 'up' | 'down' }>
  >({});
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const onReorderRef = useRef(onReorderEntries);
  onReorderRef.current = onReorderEntries;
  const dragSessionRef = useRef<{ currentIdx: number; startY: number; active: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const prevPricesRef = useRef<Record<string, { price: number; formatted: string }>>({});
  const flashTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const timers = flashTimersRef.current;
    return () => {
      for (const timerId of Object.values(timers)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  useEffect(() => {
    const updates: Record<string, { prefix: string; changed: string; dir: 'up' | 'down' }> = {};

    for (const entry of entries) {
      if (entry.kind !== 'symbol') continue;
      const item = entry.symbolInfo;
      const symbolKey = `${item.source}:${item.symbol}`;
      const q = quotes[quoteKey(item)];
      if (!q || !Number.isFinite(q.last)) continue;

      const nextFormatted = formatPrice(q.last, item.precision);
      const prev = prevPricesRef.current[symbolKey];

      if (!prev) {
        prevPricesRef.current[symbolKey] = { price: q.last, formatted: nextFormatted };
        continue;
      }

      if (prev.price !== q.last) {
        const dir: 'up' | 'down' = q.last > prev.price ? 'up' : 'down';
        let diffIdx = 0;
        if (prev.formatted.length === nextFormatted.length) {
          while (
            diffIdx < nextFormatted.length &&
            prev.formatted[diffIdx] === nextFormatted[diffIdx]
          ) {
            diffIdx++;
          }
        }
        const prefix = nextFormatted.slice(0, diffIdx);
        const changed = nextFormatted.slice(diffIdx) || nextFormatted;
        updates[symbolKey] = { prefix, changed, dir };
        prevPricesRef.current[symbolKey] = { price: q.last, formatted: nextFormatted };

        if (flashTimersRef.current[symbolKey]) {
          window.clearTimeout(flashTimersRef.current[symbolKey]);
        }
        flashTimersRef.current[symbolKey] = window.setTimeout(() => {
          delete flashTimersRef.current[symbolKey];
          setTickFlashes((cur) => {
            if (!(symbolKey in cur)) return cur;
            const next = { ...cur };
            delete next[symbolKey];
            return next;
          });
        }, 750);
      }
    }

    if (Object.keys(updates).length > 0) {
      setTickFlashes((cur) => ({ ...cur, ...updates }));
    }
  }, [quotes, entries]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (editingSectionId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingSectionId]);

  const totalSymbolCount = useMemo(
    () => entries.filter((e) => e.kind === 'symbol').length,
    [entries]
  );

  const commitSectionRename = () => {
    if (editingSectionId) {
      if (editingTitle.trim()) {
        onRenameSection(editingSectionId, editingTitle.trim());
      }
      setEditingSectionId(null);
    }
  };

  useEffect(() => {
    const onMouseMove = (ev: MouseEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      if (!session.active) {
        if (Math.abs(ev.clientY - session.startY) < 5) return;
        session.active = true;
        suppressClickRef.current = true;
        setContextMenu(null);
        setDraggingIndex(session.currentIdx);
      }

      const listEl = listRef.current;
      const reorder = onReorderRef.current;
      if (!listEl || !reorder) return;

      const listRect = listEl.getBoundingClientRect();
      if (ev.clientY < listRect.top + 24) {
        listEl.scrollTop -= 8;
      } else if (ev.clientY > listRect.bottom - 24) {
        listEl.scrollTop += 8;
      }

      const rowEls = Array.from(listEl.querySelectorAll<HTMLElement>('[data-wl-idx]'));
      const curIdx = session.currentIdx;
      const curEntries = entriesRef.current;

      let targetIdx = curIdx;
      for (const el of rowEls) {
        const raw = el.getAttribute('data-wl-idx');
        const idx = raw !== null ? Number(raw) : NaN;
        if (!Number.isFinite(idx) || idx === curIdx) continue;
        const rect = el.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;

        if (idx < curIdx && ev.clientY < mid) {
          targetIdx = idx;
          break;
        }
        if (idx > curIdx && ev.clientY > mid) {
          // If dragging past a collapsed section header, land after its hidden items
          const entryAtIdx = curEntries[idx];
          if (entryAtIdx?.kind === 'section' && entryAtIdx.collapsed) {
            let blockEnd = idx;
            while (
              blockEnd + 1 < curEntries.length &&
              curEntries[blockEnd + 1].kind !== 'section'
            ) {
              blockEnd++;
            }
            targetIdx = blockEnd;
          } else {
            targetIdx = idx;
          }
        }
      }

      if (targetIdx !== curIdx) {
        const next = [...curEntries];
        const [moved] = next.splice(curIdx, 1);
        const clampedTarget = Math.max(0, Math.min(next.length, targetIdx));
        next.splice(clampedTarget, 0, moved);
        session.currentIdx = clampedTarget;
        setDraggingIndex(clampedTarget);
        reorder(next);
      }
    };

    const onMouseUp = () => {
      const session = dragSessionRef.current;
      if (!session) return;
      if (session.active) {
        setDraggingIndex(null);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      dragSessionRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const beginRowDrag = (e: React.MouseEvent, idx: number) => {
    if (e.button !== 0 || !onReorderEntries) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, input, textarea, select')) return;
    dragSessionRef.current = { currentIdx: idx, startY: e.clientY, active: false };
  };

  const activeQuote = quotes[quoteKey(activeSymbol)];

  let inCollapsedSection = false;

  return (
    <div className="mcv-right-wrap">
      {rightPanelMode === 'alerts' && (
        <AlertsPanel
          alerts={alerts}
          logs={alertLogs}
          unreadCount={unreadAlertCount}
          onMarkLogsRead={onMarkAlertsRead}
          onOpenCreateAlert={onOpenCreateAlert}
          onEditAlert={onEditAlert}
          onToggleAlertStatus={onToggleAlertStatus}
          onDeleteAlert={onDeleteAlert}
          onSelectSymbol={onSelectSymbol}
          onBulkAction={onBulkAlertAction}
        />
      )}

      {rightPanelMode === 'watchlist' && (
        <aside className="mcv-watchlist" aria-label="Watchlist">
          <div className="mcv-watchlist-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span>Watchlist</span>
              <ChevronDown size={13} color="var(--mcv-text-muted)" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button
                className="mcv-btn"
                style={{ padding: '0 5px', height: 26 }}
                onClick={() => onOpenSearch()}
                title="종목 추가"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <div className="mcv-wl-cols">
            <span>Symbol</span>
            <span>Last</span>
            <span>Chg%</span>
            <span>Vol</span>
          </div>

          <div
            ref={listRef}
            className={`mcv-wl-list ${draggingIndex !== null ? 'is-dragging' : ''}`}
          >
            {entries.map((entry, idx) => {
              if (entry.kind === 'section') {
                inCollapsedSection = Boolean(entry.collapsed);
                const isContextTargeted =
                  contextMenu?.kind === 'section' && contextMenu.sectionId === entry.id;
                const isEditing = editingSectionId === entry.id;

                return (
                  <div
                    key={entry.id}
                    data-wl-idx={idx}
                    onMouseDown={(e) => {
                      if (!isEditing) beginRowDrag(e, idx);
                    }}
                    className={`mcv-wl-section-row ${isContextTargeted ? 'context-selected' : ''} ${
                      draggingIndex === idx ? 'dragging' : ''
                    }`}
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      if (!isEditing) onToggleSectionCollapse(entry.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingSectionId(entry.id);
                      setEditingTitle(entry.title);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const menuW = 190;
                      const menuH = 128;
                      setContextMenu({
                        kind: 'section',
                        sectionId: entry.id,
                        title: entry.title,
                        x: Math.min(e.clientX, window.innerWidth - menuW - 8),
                        y: Math.min(e.clientY, window.innerHeight - menuH - 8),
                      });
                    }}
                  >
                    <div className="mcv-wl-section-left">
                      {entry.collapsed ? (
                        <ChevronRight size={13} color="var(--mcv-text-muted)" />
                      ) : (
                        <ChevronDown size={13} color="var(--mcv-text-muted)" />
                      )}
                      {isEditing ? (
                        <input
                          ref={editInputRef}
                          className="mcv-wl-section-input"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onBlur={commitSectionRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitSectionRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingSectionId(null);
                            }
                          }}
                        />
                      ) : (
                        <span className="mcv-wl-section-title">{entry.title}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="mcv-wl-section-trash"
                      title="Remove section"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveSection(entry.id);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              }

              if (inCollapsedSection) {
                return null;
              }

              const item = entry.symbolInfo;
              const symbolKey = `${item.source}:${item.symbol}`;
              const q = quotes[quoteKey(item)];
              const isSelected =
                item.symbol === activeSymbol.symbol && item.source === activeSymbol.source;
              const isContextTargeted =
                contextMenu?.kind === 'symbol' && contextMenu.symbolKey === symbolKey;
              const isUp = (q?.changePercent ?? 0) >= 0;
              const chgColor = q
                ? isUp
                  ? 'var(--mcv-up)'
                  : 'var(--mcv-down)'
                : 'var(--mcv-text-muted)';

              return (
                <div
                  key={symbolKey}
                  data-wl-idx={idx}
                  onMouseDown={(e) => beginRowDrag(e, idx)}
                  className={`mcv-wl-row ${isSelected ? 'active' : ''} ${
                    isContextTargeted ? 'context-selected' : ''
                  } ${draggingIndex === idx ? 'dragging' : ''}`}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelectSymbol(item);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const menuW = 180;
                    const menuH = 48;
                    setContextMenu({
                      kind: 'symbol',
                      symbolKey,
                      x: Math.min(e.clientX, window.innerWidth - menuW - 8),
                      y: Math.min(e.clientY, window.innerHeight - menuH - 8),
                    });
                  }}
                >
                  <div className="mcv-wl-sym">
                    <SymbolIcon symbolInfo={item} size={18} />
                    <span className="mcv-wl-sym-code">
                      {item.source === 'KIS' || item.source === 'YAHOO_KR'
                        ? item.name
                        : item.displaySymbol}
                    </span>
                  </div>

                  <span className="mcv-wl-num" style={{ color: 'var(--mcv-text)' }}>
                    {(() => {
                      if (!q) return '-';
                      const flash = tickFlashes[symbolKey];
                      if (flash) {
                        return (
                          <>
                            {flash.prefix}
                            <span className={flash.dir === 'up' ? 'mcv-tick-up' : 'mcv-tick-down'}>
                              {flash.changed}
                            </span>
                          </>
                        );
                      }
                      return formatPrice(q.last, item.precision);
                    })()}
                  </span>
                  <span className="mcv-wl-num" style={{ color: chgColor }}>
                    {q ? `${q.changePercent.toFixed(2)}%` : '-'}
                  </span>
                  <div className="mcv-wl-vol-cell">
                    <span className="mcv-wl-num" style={{ color: 'var(--mcv-text)' }}>
                      {q ? formatVolume(q.volume) : '-'}
                    </span>
                    {onRemoveSymbol && totalSymbolCount > 1 && (
                      <button
                        type="button"
                        className="mcv-wl-remove-btn"
                        title="Watchlist에서 제거"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveSymbol(item);
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 하단 선택 종목 상세 카드 */}
          <div className="mcv-detail-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <SymbolIcon symbolInfo={activeSymbol} size={26} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{activeSymbol.displaySymbol}</div>
                <div style={{ fontSize: 11, color: 'var(--mcv-text-muted)' }}>
                  {activeSymbol.name} · {activeSymbol.exchange}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {activeQuote ? formatPrice(activeQuote.last, activeSymbol.precision) : '-'}
              </span>
              <span style={{ fontSize: 11, color: 'var(--mcv-text-muted)' }}>
                {activeSymbol.currency}
              </span>
            </div>

            {activeQuote && (
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: activeQuote.change >= 0 ? 'var(--mcv-up)' : 'var(--mcv-down)',
                  marginTop: 2,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {activeQuote.change >= 0 ? '+' : ''}
                {formatPrice(activeQuote.change, activeSymbol.precision)} (
                {activeQuote.changePercent >= 0 ? '+' : ''}
                {activeQuote.changePercent.toFixed(2)}%)
              </div>
            )}
          </div>
        </aside>
      )}

      {/* 우클릭 컨텍스트 메뉴 (종목 -> Add section / 섹션 -> Rename, Remove section, Add symbol) */}
      {contextMenu && (
        <div
          className="mcv-wl-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {contextMenu.kind === 'symbol' ? (
            <button
              type="button"
              className="mcv-wl-context-item"
              onClick={() => {
                const newSecId = onAddSectionAbove(contextMenu.symbolKey);
                setContextMenu(null);
                setEditingSectionId(newSecId);
                setEditingTitle('Section');
              }}
            >
              <SectionDividerIcon />
              <span>Add section</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="mcv-wl-context-item"
                onClick={() => {
                  setEditingSectionId(contextMenu.sectionId);
                  setEditingTitle(contextMenu.title);
                  setContextMenu(null);
                }}
              >
                <Pencil size={15} />
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="mcv-wl-context-item"
                onClick={() => {
                  onRemoveSection(contextMenu.sectionId);
                  setContextMenu(null);
                }}
              >
                <Trash2 size={15} />
                <span>Remove section</span>
              </button>
              <div className="mcv-wl-context-sep" />
              <button
                type="button"
                className="mcv-wl-context-item"
                onClick={() => {
                  const targetSecId = contextMenu.sectionId;
                  setContextMenu(null);
                  onOpenSearch(targetSecId);
                }}
              >
                <Plus size={15} />
                <span>Add symbol</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* 맨 우측 아이콘 레일 */}
      <div className="mcv-right-rail">
        <button
          className={`mcv-tool-btn ${rightPanelMode === 'watchlist' ? 'active' : ''}`}
          title="관심종목 (Watchlist)"
          onClick={() =>
            onChangeRightPanelMode(rightPanelMode === 'watchlist' ? null : 'watchlist')
          }
        >
          <Bookmark size={17} />
        </button>
        <button
          className={`mcv-tool-btn ${rightPanelMode === 'alerts' ? 'active' : ''}`}
          style={{ position: 'relative' }}
          title="알림 / 로그 (Alerts)"
          onClick={() => {
            const next = rightPanelMode === 'alerts' ? null : 'alerts';
            onChangeRightPanelMode(next);
            if (next === 'alerts') onMarkAlertsRead();
          }}
        >
          <AlarmClock size={17} />
          {unreadAlertCount > 0 && <span className="mcv-rail-red-dot" />}
        </button>
        <div className="mcv-hsep" />
        <button
          type="button"
          className="mcv-tool-btn"
          title="YouTube (@futuresnow)"
          onClick={() => openExternalUrl('https://www.youtube.com/@futuresnow/featured')}
        >
          <YoutubeRailIcon />
        </button>
        <button
          type="button"
          className="mcv-tool-btn"
          title="SaveTicker 캘린더"
          onClick={() => openExternalUrl('https://www.saveticker.com/calendar')}
        >
          <img
            src="./saveticker-icon.png"
            alt="SaveTicker"
            className="mcv-saveticker-icon"
          />
        </button>
      </div>
    </div>
  );
};
