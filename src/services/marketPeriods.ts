import { CandleBar, Timeframe } from '../types/chart';

/**
 * Calendar-period helpers for exchange-session bars (KIS domestic / US daily, weekly, monthly).
 *
 * KIS bar timestamps encode the *trading date* as a KST calendar date:
 *  - domestic: `<date> 15:30 KST`
 *  - US:       `<US trading date> 06:00 KST`
 * so the period a bar belongs to is always derived from its KST date.
 * Epoch-aligned bucketing (`floor(now / step) * step`) must NOT be used for these timeframes:
 * daily buckets start at 00:00 UTC, weekly ones on Thursdays (1970-01-01 was a Thursday)
 * and "monthly" ones every 30 days — none of which match exchange calendars.
 */

export type CalendarTimeframe = '1d' | '1w' | '1M';

export function isCalendarTimeframe(tf: Timeframe): tf is CalendarTimeframe {
  return tf === '1d' || tf === '1w' || tf === '1M';
}

const KST_OFFSET_SEC = 9 * 3600;

/** Canonical seconds-of-day (UTC) used by KIS bar timestamps. */
export const KIS_KR_BAR_SECOND_OF_DAY = (15 * 3600 + 30 * 60 - KST_OFFSET_SEC + 86400) % 86400; // 06:30 UTC
export const KIS_US_BAR_SECOND_OF_DAY = (6 * 3600 - KST_OFFSET_SEC + 86400) % 86400; // 21:00 UTC

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function keyFromYmd(y: number, m: number, d: number, tf: CalendarTimeframe): string {
  if (tf === '1d') return `${y}-${pad2(m)}-${pad2(d)}`;
  if (tf === '1M') return `${y}-${pad2(m)}`;
  // ISO week, identified by its Monday
  const utc = new Date(Date.UTC(y, m - 1, d));
  const daysSinceMonday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - daysSinceMonday);
  return `W${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

/** Period key of an existing bar, based on the KST calendar date of its timestamp. */
export function barPeriodKey(barTimeSec: number, tf: CalendarTimeframe): string {
  const d = new Date((barTimeSec + KST_OFFSET_SEC) * 1000);
  return keyFromYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), tf);
}

/** Period key of "now" in the exchange's own time zone. */
export function marketPeriodKey(
  nowMs: number,
  tf: CalendarTimeframe,
  timeZone: 'Asia/Seoul' | 'America/New_York'
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return keyFromYmd(get('year'), get('month'), get('day'), tf);
}

/**
 * Collapses bars that fall into the same calendar period, which older versions could write
 * into the cache (real-time polling created extra bars at epoch-aligned times).
 * Within a period the bar at the provider's canonical time-of-day wins; otherwise the latest.
 * Returns the input array unchanged (same reference) when nothing had to be removed.
 */
export function dedupeCalendarBars(
  bars: CandleBar[],
  tf: CalendarTimeframe,
  canonicalSecondOfDay: number
): CandleBar[] {
  const byPeriod = new Map<string, CandleBar>();
  let changed = false;
  for (const bar of bars) {
    const key = barPeriodKey(bar.time, tf);
    const existing = byPeriod.get(key);
    if (!existing) {
      byPeriod.set(key, bar);
      continue;
    }
    changed = true;
    const barCanonical = ((bar.time % 86400) + 86400) % 86400 === canonicalSecondOfDay;
    const existingCanonical = ((existing.time % 86400) + 86400) % 86400 === canonicalSecondOfDay;
    if (barCanonical && !existingCanonical) {
      byPeriod.set(key, bar);
    } else if (barCanonical === existingCanonical && bar.time > existing.time) {
      byPeriod.set(key, bar);
    }
  }
  if (!changed) return bars;
  return Array.from(byPeriod.values()).sort((a, b) => a.time - b.time);
}
