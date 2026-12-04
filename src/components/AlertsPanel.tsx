import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AlertLogEntry, PriceAlert, SymbolInfo } from '../types/chart';
import { formatKstTime, formatPrice } from '../utils/indicators';
import { formatAlertConditionLabel } from './CreateAlertModal';
import { SymbolIcon } from './SymbolIcon';

interface AlertsPanelProps {
  alerts: PriceAlert[];
  logs: AlertLogEntry[];
  unreadCount: number;
  initialTab?: 'alerts' | 'log';
  onMarkLogsRead: () => void;
  onOpenCreateAlert: () => void;
  onEditAlert: (alert: PriceAlert) => void;
  onToggleAlertStatus: (alertId: string) => void;
  onDeleteAlert: (alertId: string) => void;
  onSelectSymbol: (sym: SymbolInfo) => void;
  onBulkAction: (action: 'stop_all' | 'restart_all' | 'remove_inactive' | 'clear_log') => void;
}

function ClockPlusIllustration() {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color: 'var(--mcv-text)' }}
    >
      <path d="M12.5 9.5L8 14" />
      <path d="M35.5 9.5L40 14" />
      <path d="M24 17v8l4.5 3" />
      <path d="M38.5 27.5A14.5 14.5 0 1 0 26 39.3" />
      <path d="M34 31v10" />
      <path d="M29 36h10" />
    </svg>
  );
}

export const AlertsPanel: React.FC<AlertsPanelProps> = ({
  alerts,
  logs,
  unreadCount,
  initialTab = 'alerts',
  onMarkLogsRead,
  onOpenCreateAlert,
  onEditAlert,
  onToggleAlertStatus,
  onDeleteAlert,
  onSelectSymbol,
  onBulkAction,
}) => {
  const [tab, setTab] = useState<'alerts' | 'log'>(initialTab);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBySymbol, setSortBySymbol] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const visibleAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? alerts.filter(
          (a) =>
            a.symbolInfo.displaySymbol.toLowerCase().includes(q) ||
            a.symbolInfo.name.toLowerCase().includes(q) ||
            (a.message?.toLowerCase().includes(q) ?? false)
        )
      : alerts;

    return [...filtered].sort((a, b) => {
      if (sortBySymbol) {
        return a.symbolInfo.displaySymbol.localeCompare(b.symbolInfo.displaySymbol);
      }
      return b.createdAt - a.createdAt;
    });
  }, [alerts, searchQuery, sortBySymbol]);

  const visibleLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? logs.filter(
          (l) =>
            l.symbolInfo.displaySymbol.toLowerCase().includes(q) ||
            l.symbolInfo.name.toLowerCase().includes(q)
        )
      : logs;
    return [...filtered].sort((a, b) => b.triggeredAt - a.triggeredAt);
  }, [logs, searchQuery]);

  return (
    <aside className="mcv-watchlist" aria-label="Alerts">
      {/* Top segmented switcher */}
      <div className="mcv-alerts-tab-wrap">
        <div className="mcv-alerts-segmented">
          <button
            type="button"
            className={`mcv-alerts-seg-btn ${tab === 'alerts' ? 'active' : ''}`}
            onClick={() => setTab('alerts')}
          >
            Alerts
          </button>
          <button
            type="button"
            className={`mcv-alerts-seg-btn ${tab === 'log' ? 'active' : ''}`}
            onClick={() => {
              setTab('log');
              onMarkLogsRead();
            }}
          >
            <span>Log</span>
            {unreadCount > 0 && <span className="mcv-alerts-inline-dot" />}
          </button>
        </div>
      </div>

      {/* Action toolbar */}
      <div className="mcv-alerts-toolbar">
        <button
          type="button"
          className="mcv-btn"
          style={{ padding: '0 6px', height: 28 }}
          onClick={onOpenCreateAlert}
          title="새 알림 추가 (Alt + A)"
        >
          <Plus size={17} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2, position: 'relative' }}>
          <button
            type="button"
            className={`mcv-btn ${showSearch ? 'active' : ''}`}
            style={{ padding: '0 6px', height: 28 }}
            onClick={() => setShowSearch((v) => !v)}
            title="알림 검색"
          >
            <Search size={15} />
          </button>
          <button
            type="button"
            className={`mcv-btn ${sortBySymbol ? 'active' : ''}`}
            style={{ padding: '0 6px', height: 28 }}
            onClick={() => setSortBySymbol((v) => !v)}
            title={sortBySymbol ? '최신순 정렬' : '종목명순 정렬'}
          >
            <ArrowDownUp size={15} />
          </button>
          <button
            type="button"
            className="mcv-btn"
            style={{ padding: '0 6px', height: 28 }}
            onClick={() => setShowMoreMenu((v) => !v)}
            title="알림 관리 옵션"
          >
            <MoreHorizontal size={16} />
          </button>

          {showMoreMenu && (
            <div className="mcv-dropdown-menu" style={{ top: 32, right: 0, minWidth: 165 }}>
              <button
                type="button"
                className="mcv-menu-item"
                onClick={() => {
                  onBulkAction('restart_all');
                  setShowMoreMenu(false);
                }}
              >
                <span>Restart all</span>
              </button>
              <button
                type="button"
                className="mcv-menu-item"
                onClick={() => {
                  onBulkAction('stop_all');
                  setShowMoreMenu(false);
                }}
              >
                <span>Stop all</span>
              </button>
              <button
                type="button"
                className="mcv-menu-item"
                onClick={() => {
                  onBulkAction('remove_inactive');
                  setShowMoreMenu(false);
                }}
              >
                <span>Remove inactive</span>
              </button>
              <div className="mcv-hsep" style={{ width: '100%', margin: '4px 0' }} />
              <button
                type="button"
                className="mcv-menu-item"
                onClick={() => {
                  onBulkAction('clear_log');
                  setShowMoreMenu(false);
                }}
              >
                <span>Clear log</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {showSearch && (
        <div className="mcv-alerts-search-row">
          <Search size={13} color="var(--mcv-text-muted)" />
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="티커 또는 메시지 검색..."
          />
          {searchQuery && (
            <button type="button" className="mcv-btn" onClick={() => setSearchQuery('')}>
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {tab === 'alerts' ? (
        visibleAlerts.length === 0 ? (
          <div className="mcv-alerts-empty">
            <ClockPlusIllustration />
            <p className="mcv-alerts-empty-text">
              Alerts notify you instantly when your conditions are met. Create one to get started.
            </p>
            <button
              type="button"
              className="mcv-alerts-create-btn"
              onClick={onOpenCreateAlert}
            >
              Create alert
            </button>
          </div>
        ) : (
          <div className="mcv-wl-list" style={{ padding: 0 }}>
            {visibleAlerts.map((alert) => {
              const isActive = alert.status === 'active';
              const formattedTarget = formatPrice(
                alert.targetPrice,
                alert.symbolInfo.precision
              );
              const titleText =
                alert.message ||
                `${alert.symbolInfo.displaySymbol} ${formatAlertConditionLabel(
                  alert.condition
                )} ${formattedTarget}`;

              return (
                <div
                  key={alert.id}
                  className="mcv-alert-row"
                  onClick={() => onSelectSymbol(alert.symbolInfo)}
                >
                  <div className="mcv-alert-row-main">
                    <div
                      className="mcv-alert-row-title"
                      style={{
                        color: isActive ? 'var(--mcv-text)' : 'var(--mcv-text-muted)',
                      }}
                    >
                      {titleText}
                    </div>
                    <div className="mcv-alert-row-sub">
                      <SymbolIcon symbolInfo={alert.symbolInfo} size={15} />
                      <span>{alert.symbolInfo.displaySymbol}</span>
                      <span>·</span>
                      <span
                        style={{
                          color: isActive
                            ? 'var(--mcv-up)'
                            : alert.status === 'triggered'
                            ? 'var(--mcv-down)'
                            : 'var(--mcv-text-muted)',
                          fontWeight: 500,
                        }}
                      >
                        {isActive
                          ? 'Active'
                          : alert.status === 'triggered'
                          ? 'Triggered'
                          : 'Stopped'}
                      </span>
                    </div>
                  </div>

                  <div className="mcv-alert-row-actions">
                    <button
                      type="button"
                      className="mcv-alert-icon-btn"
                      title={isActive ? '일시정지 (Stop)' : '다시 활성화 (Restart)'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleAlertStatus(alert.id);
                      }}
                    >
                      {isActive ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                    <button
                      type="button"
                      className="mcv-alert-icon-btn"
                      title="수정"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditAlert(alert);
                      }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="mcv-alert-icon-btn"
                      title="삭제"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAlert(alert.id);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : visibleLogs.length === 0 ? (
        <div className="mcv-alerts-empty">
          <p className="mcv-alerts-empty-text">아직 발생한 알림 기록이 없습니다.</p>
        </div>
      ) : (
        <div className="mcv-wl-list" style={{ padding: 0 }}>
          {visibleLogs.map((entry) => (
            <div
              key={entry.id}
              className="mcv-alert-row"
              onClick={() => onSelectSymbol(entry.symbolInfo)}
            >
              <div className="mcv-alert-row-main">
                <div className="mcv-alert-row-title">
                  {entry.message ||
                    `${entry.symbolInfo.displaySymbol} ${formatAlertConditionLabel(
                      entry.condition
                    )} ${formatPrice(entry.targetPrice, entry.symbolInfo.precision)}`}
                </div>
                <div className="mcv-alert-row-sub">
                  <SymbolIcon symbolInfo={entry.symbolInfo} size={14} />
                  <span>{entry.symbolInfo.displaySymbol}</span>
                  <span>·</span>
                  <span>
                    체결 {formatPrice(entry.triggeredPrice, entry.symbolInfo.precision)}
                  </span>
                  <span>·</span>
                  <span>{formatKstTime(Math.floor(entry.triggeredAt / 1000), true)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
