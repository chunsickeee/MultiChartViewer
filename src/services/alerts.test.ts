import { describe, expect, it } from 'vitest';
import { REPEAT_COOLDOWN_MS, evaluateAlerts } from './alerts';
import { PriceAlert, SymbolInfo, TickerQuote } from '../types/chart';

const btc: SymbolInfo = {
  symbol: 'BTCUSDT',
  displaySymbol: 'BTC/USDT',
  name: 'Bitcoin',
  source: 'BINANCE',
  exchange: 'BINANCE',
  currency: 'USDT',
  precision: 2,
};
const KEY = 'BINANCE:BTCUSDT';

const alert = (over: Partial<PriceAlert> = {}): PriceAlert => ({
  id: 'a1',
  symbolInfo: btc,
  condition: 'crossing_up',
  targetPrice: 100,
  frequency: 'once',
  status: 'active',
  createdAt: 0,
  ...over,
});

const quote = (last: number, isLive = true): Record<string, TickerQuote> => ({
  [KEY]: { symbol: 'BTCUSDT', last, change: 0, changePercent: 0, volume: 0, isLive },
});

describe('evaluateAlerts', () => {
  it('fires on a live upward crossing', () => {
    const base: Record<string, number> = {};
    expect(evaluateAlerts([alert()], quote(90), base, 0)).toEqual([]);
    const hits = evaluateAlerts([alert()], quote(105), base, 1);
    expect(hits).toHaveLength(1);
    expect(hits[0].price).toBe(105);
  });

  it('uses the first live price only as a baseline', () => {
    const base: Record<string, number> = {};
    expect(evaluateAlerts([alert()], quote(150), base, 0)).toEqual([]);
    expect(base[KEY]).toBe(150);
  });

  it('ignores demo / stale prices entirely (no trigger, no baseline change)', () => {
    const base: Record<string, number> = {};
    evaluateAlerts([alert()], quote(90), base, 0);
    expect(evaluateAlerts([alert()], quote(120, false), base, 1)).toEqual([]);
    expect(base[KEY]).toBe(90);
    // a stale high price must not prime a false "crossing down" later either
    const down = alert({ condition: 'crossing_down', targetPrice: 95 });
    expect(evaluateAlerts([down], quote(97), base, 2)).toEqual([]);
  });

  it('never evaluates demo-only symbols', () => {
    const base: Record<string, number> = {};
    expect(evaluateAlerts([alert()], quote(50, false), base, 0)).toEqual([]);
    expect(evaluateAlerts([alert()], quote(150, false), base, 1)).toEqual([]);
    expect(base[KEY]).toBeUndefined();
  });

  it('respects condition direction and inactive status', () => {
    const base: Record<string, number> = { [KEY]: 110 };
    expect(evaluateAlerts([alert()], quote(90), base, 0)).toEqual([]); // down move, crossing_up
    base[KEY] = 90;
    expect(evaluateAlerts([alert({ status: 'triggered' })], quote(110), base, 0)).toEqual([]);
    base[KEY] = 90;
    expect(evaluateAlerts([alert({ condition: 'crossing' })], quote(110), base, 0)).toHaveLength(1);
  });

  it('applies the repeat cooldown to every_time alerts', () => {
    const now = 1_000_000;
    const a = alert({ frequency: 'every_time', lastTriggeredAt: now - 1000 });
    const base: Record<string, number> = { [KEY]: 90 };
    expect(evaluateAlerts([a], quote(110), base, now)).toEqual([]);
    base[KEY] = 90;
    expect(evaluateAlerts([a], quote(110), base, now + REPEAT_COOLDOWN_MS)).toHaveLength(1);
  });
});
