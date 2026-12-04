import { describe, expect, it } from 'vitest';
import { compareVersions, normalizeVersion, parseSha256 } from '../../electron/version.cts';

describe('compareVersions', () => {
  it('compares numerically, not lexically', () => {
    expect(compareVersions('0.10.0', '0.2.0')).toBeGreaterThan(0);
    expect(compareVersions('v1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.2', '1.2.1')).toBeLessThan(0);
  });

  it('orders prereleases before the release and numerically among themselves', () => {
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0-beta.10', '1.0.0-beta.2')).toBeGreaterThan(0);
  });

  it('normalizes the v prefix', () => {
    expect(normalizeVersion(' v0.3.0 ')).toBe('0.3.0');
  });
});

describe('parseSha256', () => {
  const hex = 'AB'.repeat(32);
  it('accepts GitHub digest and sha256sum formats', () => {
    expect(parseSha256(`sha256:${hex}`)).toBe(hex.toLowerCase());
    expect(parseSha256(`${hex}  MultiChartViewer-0.3.0-win-x64.zip\n`)).toBe(hex.toLowerCase());
  });
  it('rejects missing or malformed digests', () => {
    expect(parseSha256(undefined)).toBeNull();
    expect(parseSha256('sha256:1234')).toBeNull();
  });
});
