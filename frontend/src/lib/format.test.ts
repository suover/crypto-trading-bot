import { describe, expect, it } from 'vitest';
import {
  dateOnly,
  dateTime,
  elapsedTime,
  krw,
  percent,
  quantity,
  ratio,
  shortTime,
  toNumber,
} from './format';

describe('display-only formatters', () => {
  it('distinguishes missing values from measured zero', () => {
    for (const value of [null, undefined, '', ' ', 'NaN', 'Infinity', Number.NaN]) {
      expect(krw(value)).toBe('—');
      expect(toNumber(value)).toBeNull();
    }
    expect(krw('0')).toBe('₩0');
    expect(krw('1250000')).toBe('₩1,250,000');
    expect(krw('1000', true)).toBe('+₩1,000');
    expect(quantity('0.00001234')).toBe('0.00001234');
    expect(quantity(null)).toBe('—');
  });

  it('keeps percentage points separate from 0..1 ratios', () => {
    expect(percent(8.05, true)).toBe('+8.05%');
    expect(percent(-0.08, true)).toBe('-0.08%');
    expect(ratio(0.73)).toBe('73.00%');
    expect(ratio(0)).toBe('0.00%');
    expect(ratio(null)).toBe('—');
  });

  it('always formats UTC timestamps in Asia/Seoul, including the date rollover', () => {
    expect(dateTime('2026-11-06T21:00:00Z')).toBe('2026.11.07 06:00');
    expect(dateOnly('2026-11-06T21:00:00Z')).toBe('2026.11.07');
    expect(shortTime('2026-11-06T15:00:00Z')).toBe('00:00');
    expect(dateTime('invalid')).toBe('—');
    expect(dateOnly(null)).toBe('—');
  });
});

describe('elapsed time from stored UTC timestamps', () => {
  it.each([
    ['2026-12-17T06:00:06.059733Z', '2026-12-17T06:00:21.471370Z', '15초'],
    ['2026-12-17T06:00:00Z', '2026-12-17T06:01:12Z', '1분 12초'],
    ['2026-12-17T23:59:59.8Z', '2026-12-18T01:00:00.8Z', '1시간 1초'],
    ['2026-12-17T06:00:00.123456780Z', '2026-12-17T06:00:00.123456781Z', '1초 미만'],
    ['2026-12-17T06:00:00.000000002Z', '2026-12-17T06:00:00.000000001Z', '확인 불가'],
    ['2026-12-17T06:00:00Z', '2026-12-17T06:00:00.000000Z', '0초'],
    ['2026-12-17T06:00:00Z', null, '종료 미기록'],
    ['2026-12-17T06:00:00Z', '2026-02-30T06:00:00Z', '확인 불가'],
    ['2026-12-17T06:00:00Z', 'invalid', '확인 불가'],
  ])('formats %s to %s as %s', (start, end, expected) => {
    expect(elapsedTime(start, end)).toBe(expected);
  });
});
