import { PriceAlert, TickerQuote } from '../types/chart';
import { quoteKey } from './dataSources/types';

export interface AlertHit {
  alert: PriceAlert;
  price: number;
}

/** Minimum gap between repeated triggers of an `every_time` alert. */
export const REPEAT_COOLDOWN_MS = 10_000;

/**
 * Pure crossing detector.
 *
 * Only `isLive` quotes are evaluated and only they advance the reference price, so
 * simulated (demo) prices and stale cached prices can never trigger — or prime — an alert.
 * The first live price for a symbol just establishes the baseline.
 *
 * Mutates `lastLivePrices` (the per-symbol reference) and returns the alerts that fired.
 */
export function evaluateAlerts(
  alerts: PriceAlert[],
  batch: Record<string, TickerQuote>,
  lastLivePrices: Record<string, number>,
  now: number
): AlertHit[] {
  const hits: AlertHit[] = [];
  const activeByKey = new Map<string, PriceAlert[]>();
  for (const alert of alerts) {
    if (alert.status !== 'active') continue;
    const key = quoteKey(alert.symbolInfo);
    const list = activeByKey.get(key);
    if (list) list.push(alert);
    else activeByKey.set(key, [alert]);
  }

  for (const [key, q] of Object.entries(batch)) {
    if (!q || !q.isLive || !Number.isFinite(q.last)) continue;
    const prev = lastLivePrices[key];
    lastLivePrices[key] = q.last;
    if (prev === undefined || prev === q.last) continue;

    for (const alert of activeByKey.get(key) ?? []) {
      if (
        alert.frequency === 'every_time' &&
        alert.lastTriggeredAt &&
        now - alert.lastTriggeredAt < REPEAT_COOLDOWN_MS
      ) {
        continue;
      }
      const target = alert.targetPrice;
      const crossedUp = prev < target && q.last >= target;
      const crossedDown = prev > target && q.last <= target;
      const hit =
        alert.condition === 'crossing_up'
          ? crossedUp
          : alert.condition === 'crossing_down'
          ? crossedDown
          : crossedUp || crossedDown;
      if (hit) hits.push({ alert, price: q.last });
    }
  }
  return hits;
}
