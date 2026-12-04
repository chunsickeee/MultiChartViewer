import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plus, RefreshCw, Search, X } from 'lucide-react';
import { DataSource, SymbolInfo } from '../types/chart';
import { searchYahooSymbols } from '../services/yahooApi';
import { SymbolIcon } from './SymbolIcon';

interface SymbolSearchModalProps {
  symbols: SymbolInfo[];
  mode?: 'pane' | 'watchlist';
  watchlistKeys?: Set<string>;
  catalogMeta?: {
    binanceCount: number;
    updatedAt: number | null;
    fromCache: boolean;
    loading: boolean;
  };
  onRefreshCatalog?: () => void;
  onAddToWatchlist?: (sym: SymbolInfo) => void;
  onRemoveFromWatchlist?: (sym: SymbolInfo) => void;
  onClose: () => void;
  onSelect: (sym: SymbolInfo) => void;
}

const MAX_RENDERED_ITEMS = 120;

export const SymbolSearchModal: React.FC<SymbolSearchModalProps> = ({
  symbols,
  mode = 'pane',
  watchlistKeys,
  catalogMeta,
  onRefreshCatalog,
  onAddToWatchlist,
  onRemoveFromWatchlist,
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'ALL' | DataSource>('ALL');
  const [yahooResults, setYahooResults] = useState<SymbolInfo[]>([]);
  const [yahooLoading, setYahooLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    const shouldSearchYahoo =
      trimmed.length > 0 &&
      (tab === 'ALL' || tab === 'YAHOO_US' || tab === 'YAHOO_KR');

    if (!shouldSearchYahoo) {
      setYahooResults([]);
      setYahooLoading(false);
      return;
    }

    let cancelled = false;
    setYahooLoading(true);
    const market =
      tab === 'YAHOO_US' ? 'YAHOO_US' : tab === 'YAHOO_KR' ? 'YAHOO_KR' : 'ALL';

    const timer = window.setTimeout(() => {
      searchYahooSymbols(trimmed, market)
        .then((res) => {
          if (!cancelled) setYahooResults(res);
        })
        .catch(() => {
          if (!cancelled) setYahooResults([]);
        })
        .finally(() => {
          if (!cancelled) setYahooLoading(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, tab]);

  const { visibleItems, totalMatched } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scopedCatalog = tab === 'ALL' ? symbols : symbols.filter((s) => s.source === tab);
    const scopedYahoo = tab === 'ALL' ? yahooResults : yahooResults.filter((s) => s.source === tab);

    if (!q) {
      return {
        visibleItems: scopedCatalog.slice(0, MAX_RENDERED_ITEMS),
        totalMatched: scopedCatalog.length,
      };
    }

    const combinedMap = new Map<string, SymbolInfo>();
    for (const s of scopedCatalog) {
      combinedMap.set(`${s.source}:${s.symbol}`, s);
    }
    for (const s of scopedYahoo) {
      combinedMap.set(`${s.source}:${s.symbol}`, s);
    }

    const matches: Array<{ item: SymbolInfo; rank: number }> = [];
    for (const s of combinedMap.values()) {
      const symLower = s.symbol.toLowerCase();
      const dispLower = s.displaySymbol.toLowerCase();
      const nameLower = s.name.toLowerCase();
      const exchLower = s.exchange.toLowerCase();

      if (
        !symLower.includes(q) &&
        !dispLower.includes(q) &&
        !nameLower.includes(q) &&
        !exchLower.includes(q)
      ) {
        continue;
      }

      let rank = 3;
      if (dispLower === q || symLower === q) rank = 0;
      else if (dispLower.startsWith(q) || symLower.startsWith(q)) rank = 1;
      else if (nameLower.startsWith(q)) rank = 2;

      matches.push({ item: s, rank });
    }

    matches.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const aUsdt = a.item.currency === 'USDT' ? 0 : 1;
      const bUsdt = b.item.currency === 'USDT' ? 0 : 1;
      if (aUsdt !== bUsdt) return aUsdt - bUsdt;
      if (a.item.displaySymbol.length !== b.item.displaySymbol.length) {
        return a.item.displaySymbol.length - b.item.displaySymbol.length;
      }
      return a.item.displaySymbol.localeCompare(b.item.displaySymbol);
    });

    return {
      visibleItems: matches.slice(0, MAX_RENDERED_ITEMS).map((m) => m.item),
      totalMatched: matches.length,
    };
  }, [symbols, yahooResults, query, tab]);

  const trimmedUpper = query.trim().toUpperCase();
  const isCustomKisCode = /^\d{6}$/.test(trimmedUpper);
  const isCustomYahooKr = /^\d{6}\.(KS|KQ)$/.test(trimmedUpper);
  const isCustomBinance =
    /^[A-Z0-9]{5,14}$/.test(trimmedUpper) &&
    /(USDT|BUSD|USDC|FDUSD|BTC|ETH)$/.test(trimmedUpper);
  const isCustomUs =
    (/^(\^)?[A-Z]{1,5}(-[A-Z])?$/.test(trimmedUpper) || /^(NAS:|NYS:|AMS:)[A-Z]{1,5}$/.test(trimmedUpper)) &&
    !isCustomBinance;

  const buildCustomSymbol = (): SymbolInfo | null => {
    if (isCustomYahooKr || (isCustomKisCode && tab !== 'KIS')) {
      const code = trimmedUpper.replace(/\.(KS|KQ)$/, '');
      const suffix = trimmedUpper.endsWith('.KQ') ? '.KQ' : '.KS';
      return {
        symbol: `${code}${suffix}`,
        displaySymbol: code,
        name: `KRX ${code}`,
        source: 'YAHOO_KR',
        exchange: suffix === '.KQ' ? 'KOSDAQ' : 'KOSPI',
        currency: 'KRW',
        precision: 0,
      };
    }
    if (isCustomKisCode && tab === 'KIS') {
      return {
        symbol: trimmedUpper,
        displaySymbol: trimmedUpper,
        name: `KRX ${trimmedUpper}`,
        source: 'KIS',
        exchange: 'KRX',
        currency: 'KRW',
        precision: 0,
      };
    }
    if (isCustomBinance) {
      return {
        symbol: trimmedUpper,
        displaySymbol: trimmedUpper,
        name: `${trimmedUpper} Spot`,
        source: 'BINANCE',
        exchange: 'Binance',
        currency: 'USDT',
        precision: 2,
      };
    }
    if (isCustomUs) {
      if (tab === 'KIS_US' || /^(NAS:|NYS:|AMS:)/.test(trimmedUpper)) {
        const parts = trimmedUpper.split(':');
        const excd = (parts.length === 2 ? parts[0] : 'NAS') as 'NAS' | 'NYS' | 'AMS';
        const ticker = parts.length === 2 ? parts[1] : parts[0];
        return {
          symbol: ticker,
          displaySymbol: ticker,
          name: `${ticker} (US)`,
          source: 'KIS_US',
          exchange: excd === 'NYS' ? 'NYSE' : excd === 'AMS' ? 'AMEX' : 'NASDAQ',
          exchangeCode: excd,
          currency: 'USD',
          precision: 2,
        };
      }
      return {
        symbol: trimmedUpper,
        displaySymbol: trimmedUpper,
        name: `${trimmedUpper} (Yahoo)`,
        source: 'YAHOO_US',
        exchange: 'US',
        currency: 'USD',
        precision: 2,
      };
    }
    return null;
  };

  const handleRowAction = (item: SymbolInfo) => {
    if (mode === 'watchlist') {
      const key = `${item.source}:${item.symbol}`;
      if (watchlistKeys?.has(key)) {
        onRemoveFromWatchlist?.(item);
      } else {
        onAddToWatchlist?.(item);
      }
      return;
    }
    onSelect(item);
  };

  const handleCustomSubmit = () => {
    const custom = buildCustomSymbol();
    if (!custom) return;
    if (mode === 'watchlist') {
      onAddToWatchlist?.(custom);
    } else {
      onSelect(custom);
    }
  };

  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div className="mcv-modal" style={{ width: 580 }} onClick={(e) => e.stopPropagation()}>
        <div className="mcv-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>
              {mode === 'watchlist' ? 'Watchlist 종목 추가' : '종목 검색 (Symbol Search)'}
            </span>
            {catalogMeta && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: 'var(--mcv-text-muted)',
                  background: 'var(--mcv-bg-secondary)',
                  border: '1px solid var(--mcv-border)',
                  borderRadius: 10,
                  padding: '1px 7px',
                }}
              >
                Binance {catalogMeta.binanceCount.toLocaleString()}종목
                {catalogMeta.fromCache ? ' (캐시)' : ''}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {onRefreshCatalog && (
              <button
                type="button"
                className="mcv-btn"
                onClick={onRefreshCatalog}
                disabled={catalogMeta?.loading}
                title="바이낸스 전체 종목 캐시 새로고침"
                style={{ fontSize: 11, padding: '0 8px' }}
              >
                <RefreshCw size={13} className={catalogMeta?.loading ? 'mcv-spin' : ''} />
                <span>새로고침</span>
              </button>
            )}
            <button className="mcv-btn" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="mcv-modal-search">
          <Search size={17} color="var(--mcv-text-muted)" />
          <input
            autoFocus
            className="mcv-modal-input"
            placeholder="티커 또는 종목명 검색 (예: BTC, NVDA, AAPL, 삼성전자, 005930)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') {
                if (visibleItems.length > 0) handleRowAction(visibleItems[0]);
                else handleCustomSubmit();
              }
            }}
          />
        </div>

        <div className="mcv-filter-tabs">
          <button
            className={`mcv-filter-tab ${tab === 'ALL' ? 'active' : ''}`}
            onClick={() => setTab('ALL')}
          >
            전체
          </button>
          <button
            className={`mcv-filter-tab ${tab === 'BINANCE' ? 'active' : ''}`}
            onClick={() => setTab('BINANCE')}
          >
            암호화폐 (Binance)
          </button>
          <button
            className={`mcv-filter-tab ${tab === 'YAHOO_US' ? 'active' : ''}`}
            onClick={() => setTab('YAHOO_US')}
          >
            미국주식 (Yahoo)
          </button>
          <button
            className={`mcv-filter-tab ${tab === 'YAHOO_KR' ? 'active' : ''}`}
            onClick={() => setTab('YAHOO_KR')}
          >
            국내주식 (Yahoo)
          </button>
          <button
            className={`mcv-filter-tab ${tab === 'KIS_US' ? 'active' : ''}`}
            onClick={() => setTab('KIS_US')}
          >
            미국주식 (KIS)
          </button>
          <button
            className={`mcv-filter-tab ${tab === 'KIS' ? 'active' : ''}`}
            onClick={() => setTab('KIS')}
          >
            국내주식 (KIS)
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1 }}>
          {yahooLoading && (
            <div
              style={{
                padding: '6px 16px',
                fontSize: 11.5,
                color: 'var(--mcv-text-muted)',
                borderBottom: '1px solid var(--mcv-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={12} className="mcv-spin" />
              <span>Yahoo Finance 종목 검색 중...</span>
            </div>
          )}
          {visibleItems.map((item) => {
            const itemKey = `${item.source}:${item.symbol}`;
            const inWatchlist = Boolean(watchlistKeys?.has(itemKey));

            return (
              <div
                key={itemKey}
                className="mcv-menu-item"
                style={{ padding: '9px 16px', borderRadius: 0, cursor: 'pointer' }}
                onClick={() => handleRowAction(item)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <SymbolIcon symbolInfo={item} size={24} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{item.displaySymbol}</div>
                    <div style={{ fontSize: 11, color: 'var(--mcv-text-muted)' }}>{item.name}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 12, fontWeight: 500 }}>{item.exchange}</div>
                    <div style={{ fontSize: 10, color: 'var(--mcv-text-muted)' }}>
                      {item.source === 'BINANCE'
                        ? 'Crypto Spot'
                        : item.source === 'YAHOO_US'
                        ? 'Yahoo · US'
                        : item.source === 'YAHOO_KR'
                        ? 'Yahoo · KRX'
                        : item.source === 'KIS_US'
                        ? 'KIS · US'
                        : 'KIS · KRX'}
                    </div>
                  </div>

                  {onAddToWatchlist && (
                    <button
                      type="button"
                      className="mcv-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (inWatchlist) {
                          onRemoveFromWatchlist?.(item);
                        } else {
                          onAddToWatchlist(item);
                        }
                      }}
                      title={inWatchlist ? 'Watchlist에서 제거' : 'Watchlist에 추가'}
                      style={{
                        height: 24,
                        padding: '0 8px',
                        fontSize: 11,
                        border: '1px solid var(--mcv-border)',
                        background: inWatchlist ? 'var(--mcv-accent-soft)' : 'transparent',
                        color: inWatchlist ? 'var(--mcv-accent)' : 'var(--mcv-text-muted)',
                      }}
                    >
                      {inWatchlist ? <Check size={12} /> : <Plus size={12} />}
                      <span>{inWatchlist ? '추가됨' : '추가'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {visibleItems.length === 0 && (isCustomKisCode || isCustomYahooKr || isCustomBinance || isCustomUs) && (
            <button
              className="mcv-menu-item"
              style={{ padding: '12px 16px' }}
              onClick={handleCustomSubmit}
            >
              <span>
                직접 연결: <strong>{trimmedUpper}</strong> (
                {isCustomYahooKr || (isCustomKisCode && tab !== 'KIS')
                  ? 'Yahoo 국내주식'
                  : isCustomKisCode
                  ? '한국투자증권 KRX'
                  : isCustomBinance
                  ? 'Binance Spot'
                  : tab === 'KIS_US' || /^(NAS:|NYS:|AMS:)/.test(trimmedUpper)
                  ? '한국투자증권 미국주식'
                  : 'Yahoo 미국주식'}
                )
              </span>
              <span style={{ color: 'var(--mcv-accent)', fontWeight: 600 }}>
                {mode === 'watchlist' ? 'Watchlist 추가' : '불러오기'}
              </span>
            </button>
          )}

          {visibleItems.length === 0 && !yahooLoading && !isCustomKisCode && !isCustomYahooKr && !isCustomBinance && !isCustomUs && (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--mcv-text-muted)', fontSize: 12 }}>
              {tab === 'YAHOO_US' && !query.trim() ? (
                <>미국주식 티커나 기업명을 입력하세요 (예: NVDA, AAPL, TSLA, QQQ, ^IXIC)</>
              ) : tab === 'YAHOO_KR' && !query.trim() ? (
                <>국내주식 종목명 또는 6자리 코드를 입력하세요 (예: 삼성전자, 005930, 에코프로)</>
              ) : (
                <>
                  일치하는 종목이 없습니다.
                  <br />
                  미국 티커(예: NVDA, PLTR), 국내 종목명·코드(예: 삼성전자, 005930)를 입력해 검색할 수 있습니다.
                </>
              )}
            </div>
          )}

          {totalMatched > MAX_RENDERED_ITEMS && (
            <div
              style={{
                padding: '8px 16px',
                fontSize: 11,
                color: 'var(--mcv-text-muted)',
                textAlign: 'center',
                borderTop: '1px solid var(--mcv-border)',
              }}
            >
              총 {totalMatched.toLocaleString()}개 중 상위 {MAX_RENDERED_ITEMS}개 표시 — 검색어로 더 좁혀보세요
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
