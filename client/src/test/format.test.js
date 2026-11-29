import { describe, it, expect } from 'vitest';
import { formatBytes, formatDate, initials, timeAgo } from '../utils/format';

describe('format utilities', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('derives initials safely', () => {
    expect(initials('Alex Morgan')).toBe('AM');
    expect(initials('')).toBe('?');
  });

  it('handles invalid dates', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('produces relative times', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now');
    expect(timeAgo(new Date(Date.now() - 7200000).toISOString())).toMatch(/2 hours ago/);
  });
});
