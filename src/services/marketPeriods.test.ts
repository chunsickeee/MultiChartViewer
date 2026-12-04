import { describe, expect, it } from 'vitest';
import {
  KIS_KR_BAR_SECOND_OF_DAY,
  KIS_US_BAR_SECOND_OF_DAY,
  barPeriodKey,
  dedupeCalendarBars,
  marketPeriodKey,
} from './marketPeriods';
import { CandleBar } from '../types/chart';

const sec = (iso: string) => Date.parse(iso) / 1000;
const bar = (time: number, close = 1): CandleBar => ({
  time,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});

describe('KIS bar time conventions', () => {
  it('uses 15:30 KST for domestic and 06:00 KST for US bars', () => {
    expect(KIS_KR_BAR_SECOND_OF_DAY).toBe(6 * 3600 + 30 * 60); // 06:30 UTC
    expect(KIS_US_BAR_SECOND_OF_DAY).toBe(21 * 3600); // 21:00 UTC (previous UTC day)
  });
});

describe('barPeriodKey', () => {
  it('derives day/week/month from the KST calendar date', () => {
    const kr = sec('2026-03-02T06:30:00Z'); // Mon 2026-03-02 15:30 KST
    expect(barPeriodKey(kr, '1d')).toBe('2026-03-02');
    expect(barPeriodKey(kr, '1w')).toBe('W2026-03-02');
    expect(barPeriodKey(kr, '1M')).toBe('2026-03');

    // US trading date 2026-03-02 is stamped 2026-03-02 06:00 KST = 2026-03-01 21:00 UTC
    const us = sec('2026-03-01T21:00:00Z');
    expect(barPeriodKey(us, '1d')).toBe('2026-03-02');
  });

  it('keys ISO weeks by their Monday, also across year boundaries', () => {
    expect(barPeriodKey(sec('2026-03-08T06:30:00Z'), '1w')).toBe('W2026-03-02'); // Sunday
    expect(barPeriodKey(sec('2027-01-01T06:30:00Z'), '1w')).toBe('W2026-12-28'); // Friday
  });
});

describe('marketPeriodKey', () => {
  it('uses the exchange time zone for "now"', () => {
    const now = Date.parse('2026-03-03T03:00:00Z'); // NY: Mar 2 22:00, Seoul: Mar 3 12:00
    expect(marketPeriodKey(now, '1d', 'America/New_York')).toBe('2026-03-02');
    expect(marketPeriodKey(now, '1d', 'Asia/Seoul')).toBe('2026-03-03');
    expect(marketPeriodKey(now, '1w', 'Asia/Seoul')).toBe('W2026-03-02');
    expect(marketPeriodKey(now, '1M', 'America/New_York')).toBe('2026-03');
  });

  it('matches barPeriodKey for a freshly stamped bar of the same trading day', () => {
    const now = Date.parse('2026-03-02T15:00:00Z'); // NY 10:00 on Mar 2
    const usBar = sec('2026-03-01T21:00:00Z'); // trading date Mar 2
    expect(marketPeriodKey(now, '1d', 'America/New_York')).toBe(barPeriodKey(usBar, '1d'));
  });
});

describe('dedupeCalendarBars', () => {
  it('returns the same array when there are no duplicates', () => {
    const bars = [bar(sec('2026-03-02T06:30:00Z')), bar(sec('2026-03-03T06:30:00Z'))];
    expect(dedupeCalendarBars(bars, '1d', KIS_KR_BAR_SECOND_OF_DAY)).toBe(bars);
  });

  it('collapses epoch-bucket duplicates, preferring the canonical time of day', () => {
    const canonical = bar(sec('2026-03-02T06:30:00Z'), 10);
    const epochBucket = bar(sec('2026-03-02T00:00:00Z'), 99); // 09:00 KST same date
    const next = bar(sec('2026-03-03T06:30:00Z'), 11);
    const out = dedupeCalendarBars([epochBucket, canonical, next], '1d', KIS_KR_BAR_SECOND_OF_DAY);
    expect(out).toEqual([canonical, next]);
  });

  it('keeps the latest bar when none is canonical', () => {
    const a = bar(sec('2026-03-02T01:00:00Z'), 1);
    const b = bar(sec('2026-03-02T02:00:00Z'), 2);
    expect(dedupeCalendarBars([a, b], '1d', KIS_KR_BAR_SECOND_OF_DAY)).toEqual([b]);
  });

  it('collapses weekly duplicates within one ISO week', () => {
    const monday = bar(sec('2026-03-02T06:30:00Z'), 1);
    const thursdayBucket = bar(sec('2026-03-05T00:00:00Z'), 2);
    expect(dedupeCalendarBars([monday, thursdayBucket], '1w', KIS_KR_BAR_SECOND_OF_DAY)).toEqual([
      monday,
    ]);
  });
});
