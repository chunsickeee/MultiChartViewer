export interface YahooCandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface YahooChartMeta {
  symbol: string;
  currency?: string;
  exchangeName?: string;
  shortName?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketVolume?: number;
}

export interface YahooChartResponse {
  bars: YahooCandleBar[];
  meta: YahooChartMeta;
}

export interface YahooSearchResultItem {
  symbol: string;
  displaySymbol: string;
  name: string;
  source: 'YAHOO_US' | 'YAHOO_KR';
  exchange: string;
  currency: string;
  precision: number;
}

export interface YahooQuoteItem {
  symbol: string;
  last: number;
  change: number;
  changePercent: number;
  volume: number;
  isLive: boolean;
}

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

const US_EXCHANGE_CODES = new Set([
  'NMS',
  'NGM',
  'NCM',
  'NAS',
  'NYQ',
  'NYS',
  'ASE',
  'PCX',
  'BTS',
  'PNK',
  'OPR',
  'SNP',
  'DJI',
  'NIM',
  'BZX',
  'BAT',
  'ARCX',
]);

const US_EXCHANGE_DISPLAY = new Set([
  'NASDAQ',
  'NYSE',
  'AMEX',
  'NYSEARCA',
  'NYSE ARCA',
  'BATS',
  'CBOE',
  'OTC MARKETS',
  'S&P',
  'DOW JONES',
  'SNP',
  'DJI',
]);

const US_INDEX_SYMBOLS = new Set([
  '^GSPC',
  '^IXIC',
  '^DJI',
  '^NDX',
  '^RUT',
  '^SOX',
  '^VIX',
  '^TNX',
]);

function normalizeUsExchange(raw?: string): string {
  const upper = (raw ?? '').trim().toUpperCase();
  if (!upper) return 'US';
  if (upper === 'NMS' || upper === 'NGM' || upper === 'NCM' || upper === 'NAS' || upper === 'NIM') {
    return 'NASDAQ';
  }
  if (upper === 'NYQ' || upper === 'NYS') return 'NYSE';
  if (upper === 'ASE') return 'AMEX';
  if (upper === 'PCX' || upper === 'ARCX') return 'NYSE Arca';
  if (upper === 'BTS' || upper === 'BZX' || upper === 'BAT') return 'CBOE BZX';
  if (upper === 'SNP') return 'S&P';
  if (upper === 'DJI') return 'Dow Jones';
  return raw!.trim();
}

function isUsQuoteCandidate(item: Record<string, unknown>): boolean {
  const symbol = typeof item.symbol === 'string' ? item.symbol.toUpperCase() : '';
  if (!symbol || symbol.includes('=X') || symbol.endsWith('-USD')) return false;
  if (US_INDEX_SYMBOLS.has(symbol)) return true;
  // Non-US suffixes contain a dot (e.g. .KS, .T, .L); US share classes use '-' (BRK-B)
  if (symbol.includes('.')) return false;

  const exch = typeof item.exchange === 'string' ? item.exchange.toUpperCase() : '';
  const exchDisp = typeof item.exchDisp === 'string' ? item.exchDisp.toUpperCase() : '';
  return US_EXCHANGE_CODES.has(exch) || US_EXCHANGE_DISPLAY.has(exchDisp);
}

interface NaverAcEntry {
  code?: string;
  name?: string;
  typeCode?: string;
  nationCode?: string;
}

function collectNaverEntries(node: unknown, out: NaverAcEntry[]): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const child of node) collectNaverEntries(child, out);
    return;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if (typeof obj.code === 'string' && typeof obj.name === 'string') {
      out.push({
        code: obj.code,
        name: obj.name,
        typeCode: typeof obj.typeCode === 'string' ? obj.typeCode : undefined,
        nationCode: typeof obj.nationCode === 'string' ? obj.nationCode : undefined,
      });
    }
  }
}

export class YahooClient {
  private searchCache = new Map<string, { ts: number; items: YahooSearchResultItem[] }>();
  private quoteCache = new Map<string, { ts: number; quote: YahooQuoteItem }>();

  private async fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: YAHOO_HEADERS,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async searchNaverKoreanStocks(query: string): Promise<YahooSearchResultItem[]> {
    try {
      const url = `https://ac.stock.naver.com/ac?q=${encodeURIComponent(query)}&q_enc=utf-8&target=stock`;
      const data = await this.fetchJson<{ items?: unknown }>(url, 5000);
      const entries: NaverAcEntry[] = [];
      collectNaverEntries(data.items, entries);

      const results: YahooSearchResultItem[] = [];
      const seen = new Set<string>();
      for (const entry of entries) {
        const code = (entry.code ?? '').trim();
        const name = (entry.name ?? '').trim();
        const typeUpper = (entry.typeCode ?? '').toUpperCase();
        const nationUpper = (entry.nationCode ?? '').toUpperCase();
        if (!/^\d{6}$/.test(code) || !name) continue;
        if (nationUpper && nationUpper !== 'KOR') continue;
        if (typeUpper.includes('KONEX')) continue;

        const isKosdaq = typeUpper.includes('KOSDAQ');
        const suffix = isKosdaq ? '.KQ' : '.KS';
        const fullSymbol = `${code}${suffix}`;
        if (seen.has(fullSymbol)) continue;
        seen.add(fullSymbol);

        results.push({
          symbol: fullSymbol,
          displaySymbol: code,
          name,
          source: 'YAHOO_KR',
          exchange: isKosdaq ? 'KOSDAQ' : 'KOSPI',
          currency: 'KRW',
          precision: 0,
        });
      }
      return results;
    } catch {
      return [];
    }
  }

  private async searchYahooEndpoint(
    query: string,
    market: 'ALL' | 'YAHOO_US' | 'YAHOO_KR'
  ): Promise<YahooSearchResultItem[]> {
    try {
      const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        query
      )}&quotesCount=30&newsCount=0&enableFuzzyQuery=true`;
      const data = await this.fetchJson<{ quotes?: Array<Record<string, unknown>> }>(url, 6000);
      const out: YahooSearchResultItem[] = [];

      for (const q of data.quotes ?? []) {
        const symbol = typeof q.symbol === 'string' ? q.symbol.trim() : '';
        if (!symbol) continue;
        const quoteType = typeof q.quoteType === 'string' ? q.quoteType.toUpperCase() : '';
        if (
          quoteType &&
          quoteType !== 'EQUITY' &&
          quoteType !== 'ETF' &&
          quoteType !== 'INDEX' &&
          quoteType !== 'MUTUALFUND'
        ) {
          continue;
        }
        const name =
          (typeof q.shortname === 'string' && q.shortname.trim()) ||
          (typeof q.longname === 'string' && q.longname.trim()) ||
          symbol;

        const upperSym = symbol.toUpperCase();
        if (upperSym.endsWith('.KS') || upperSym.endsWith('.KQ')) {
          if (market === 'YAHOO_US') continue;
          const isKq = upperSym.endsWith('.KQ');
          const code = upperSym.replace(/\.(KS|KQ)$/, '');
          out.push({
            symbol: upperSym,
            displaySymbol: code,
            name,
            source: 'YAHOO_KR',
            exchange: isKq ? 'KOSDAQ' : 'KOSPI',
            currency: 'KRW',
            precision: 0,
          });
        } else if (market !== 'YAHOO_KR' && isUsQuoteCandidate(q)) {
          const exchRaw =
            (typeof q.exchDisp === 'string' && q.exchDisp) ||
            (typeof q.exchange === 'string' && q.exchange) ||
            'US';
          out.push({
            symbol: upperSym,
            displaySymbol: upperSym,
            name,
            source: 'YAHOO_US',
            exchange: normalizeUsExchange(exchRaw),
            currency: 'USD',
            precision: 2,
          });
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  async searchSymbols(
    query: string,
    market: 'ALL' | 'YAHOO_US' | 'YAHOO_KR' = 'ALL'
  ): Promise<YahooSearchResultItem[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const cacheKey = `${market}:${trimmed.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 60_000) {
      return cached.items;
    }

    const needKr = market !== 'YAHOO_US' && (market === 'YAHOO_KR' || /[가-힣]/.test(trimmed) || /^\d{4,6}$/.test(trimmed));
    const [krItems, yahooItems] = await Promise.all([
      needKr ? this.searchNaverKoreanStocks(trimmed) : Promise.resolve([]),
      this.searchYahooEndpoint(trimmed, market),
    ]);

    const merged: YahooSearchResultItem[] = [];
    const seen = new Set<string>();
    for (const item of [...krItems, ...yahooItems]) {
      const key = `${item.source}:${item.symbol}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    this.searchCache.set(cacheKey, { ts: Date.now(), items: merged });
    return merged;
  }

  async fetchChart(
    symbol: string,
    interval: string,
    params: { range?: string; period1?: number; period2?: number }
  ): Promise<YahooChartResponse> {
    const qs = new URLSearchParams({
      interval,
      includePrePost: 'false',
      events: 'div,splits',
    });
    if (params.period1 !== undefined && params.period2 !== undefined) {
      qs.set('period1', String(Math.floor(params.period1)));
      qs.set('period2', String(Math.floor(params.period2)));
    } else {
      qs.set('range', params.range ?? '1mo');
    }

    const encodedSym = encodeURIComponent(symbol);
    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSym}?${qs.toString()}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodedSym}?${qs.toString()}`,
    ];

    let payload: {
      chart?: {
        result?: Array<{
          meta?: Record<string, unknown>;
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
        error?: { description?: string; code?: string };
      };
    } | null = null;

    let lastErr: Error | null = null;
    for (const url of urls) {
      try {
        payload = await this.fetchJson(url, 9000);
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (!payload) {
      throw lastErr ?? new Error('Yahoo Finance 요청 실패');
    }
    if (payload.chart?.error) {
      throw new Error(payload.chart.error.description ?? payload.chart.error.code ?? 'Yahoo error');
    }

    const result = payload.chart?.result?.[0];
    if (!result) {
      return { bars: [], meta: { symbol } };
    }

    const rawMeta = result.meta ?? {};
    const timestamps = result.timestamp ?? [];
    const quote = result.indicators?.quote?.[0] ?? {};
    const opens = quote.open ?? [];
    const highs = quote.high ?? [];
    const lows = quote.low ?? [];
    const closes = quote.close ?? [];
    const volumes = quote.volume ?? [];

    const byTime = new Map<number, YahooCandleBar>();
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closes[i];
      if (
        typeof t !== 'number' ||
        typeof o !== 'number' ||
        typeof h !== 'number' ||
        typeof l !== 'number' ||
        typeof c !== 'number' ||
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c) ||
        o <= 0 ||
        c <= 0
      ) {
        continue;
      }
      const vRaw = volumes[i];
      byTime.set(t, {
        time: t,
        open: o,
        high: Math.max(h, o, c),
        low: Math.min(l, o, c),
        close: c,
        volume: typeof vRaw === 'number' && Number.isFinite(vRaw) && vRaw >= 0 ? vRaw : 0,
      });
    }

    const bars = Array.from(byTime.values()).sort((a, b) => a.time - b.time);

    const meta: YahooChartMeta = {
      symbol,
      currency: typeof rawMeta.currency === 'string' ? rawMeta.currency : undefined,
      exchangeName: typeof rawMeta.exchangeName === 'string' ? rawMeta.exchangeName : undefined,
      shortName: typeof rawMeta.shortName === 'string' ? rawMeta.shortName : undefined,
      regularMarketPrice:
        typeof rawMeta.regularMarketPrice === 'number' ? rawMeta.regularMarketPrice : undefined,
      chartPreviousClose:
        typeof rawMeta.chartPreviousClose === 'number' ? rawMeta.chartPreviousClose : undefined,
      previousClose: typeof rawMeta.previousClose === 'number' ? rawMeta.previousClose : undefined,
      regularMarketVolume:
        typeof rawMeta.regularMarketVolume === 'number' ? rawMeta.regularMarketVolume : undefined,
    };

    return { bars, meta };
  }

  async fetchQuotes(symbols: string[]): Promise<Record<string, YahooQuoteItem>> {
    const unique = Array.from(new Set(symbols.filter(Boolean)));
    const out: Record<string, YahooQuoteItem> = {};
    const queue: string[] = [];
    const now = Date.now();

    for (const sym of unique) {
      const cached = this.quoteCache.get(sym);
      if (cached && now - cached.ts < 5000) {
        out[sym] = cached.quote;
      } else {
        queue.push(sym);
      }
    }

    if (queue.length === 0) return out;

    let cursor = 0;
    const workerCount = Math.min(4, queue.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < queue.length) {
        const idx = cursor++;
        const sym = queue[idx];
        try {
          const { bars, meta } = await this.fetchChart(sym, '1d', { range: '5d' });
          const lastBar = bars[bars.length - 1];
          const prevBar = bars[bars.length - 2];
          const last = meta.regularMarketPrice ?? lastBar?.close ?? 0;
          // Note: chartPreviousClose for range=5d is 5 trading days ago, so prefer previousClose or prevBar.close
          const prevClose =
            (meta.previousClose && meta.previousClose > 0 ? meta.previousClose : undefined) ??
            (prevBar && prevBar.close > 0 ? prevBar.close : undefined) ??
            lastBar?.open ??
            last;
          const change = last - prevClose;
          const changePercent = prevClose ? (change / prevClose) * 100 : 0;
          const volume =
            (meta.regularMarketVolume && meta.regularMarketVolume > 0
              ? meta.regularMarketVolume
              : undefined) ??
            (lastBar && lastBar.volume > 0 ? lastBar.volume : undefined) ??
            (prevBar && prevBar.volume > 0 ? prevBar.volume : undefined) ??
            0;

          if (last > 0) {
            const quote: YahooQuoteItem = {
              symbol: sym,
              last,
              change,
              changePercent,
              volume,
              isLive: true,
            };
            this.quoteCache.set(sym, { ts: Date.now(), quote });
            out[sym] = quote;
          }
        } catch {
          // Skip transient quote error
        }
      }
    });

    await Promise.all(workers);
    return out;
  }
}
