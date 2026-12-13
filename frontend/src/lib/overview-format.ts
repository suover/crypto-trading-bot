/** Formatting only, using decimal digits/BigInt; no floating-point money arithmetic. */
export function decimalText(value: string | null): string {
  if (value === null) return '미기록';
  const negative = value.startsWith('-'),
    [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const tail = fraction.replace(/0+$/, '');
  const sign = negative && /[1-9]/.test(whole + fraction) ? '-' : '';
  return sign + BigInt(whole).toLocaleString('ko-KR') + (tail ? '.' + tail : '');
}
export const moneyText = (v: string | null) => (v === null ? '미기록' : decimalText(v) + '원');
export const percentText = (v: string | null) => (v === null ? '미기록' : decimalText(v) + '%');
function ratioInPercent(value: string): string {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const digits = fraction.padEnd(2, '0');
  return (
    (value.startsWith('-') ? '-' : '') +
    (whole + digits.slice(0, 2)).replace(/^0+(?=\d)/, '') +
    (digits.length > 2 ? '.' + digits.slice(2) : '')
  );
}
export const ratioText = (v: string | null) => percentText(v === null ? null : ratioInPercent(v));

/** Round decimal strings for summaries and keep a visible sign for values below display precision. */
function roundedText(value: string, places: number, suffix: string, signed: boolean): string {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  if (!/[1-9]/.test(whole + fraction)) return '0' + suffix;
  const sign = value.startsWith('-') ? '-' : signed ? '+' : '';
  const kept = fraction.slice(0, places).padEnd(places, '0');
  const scaled = BigInt(whole + kept);
  if (scaled === 0n) {
    const limit = (places === 0 ? '1' : '0.' + '0'.repeat(places - 1) + '1') + suffix + ' 미만';
    return sign ? sign + '(' + limit + ')' : limit;
  }

  const rounded = scaled + ((fraction[places] ?? '0') >= '5' ? 1n : 0n);
  const digits = rounded.toString().padStart(places + 1, '0');
  const decimal = places === 0 ? digits : digits.slice(0, -places) + '.' + digits.slice(-places);
  return sign + decimalText(decimal) + suffix;
}

export const moneySummary = (v: string | null, signed = false) =>
  v === null ? '미기록' : roundedText(v, 0, '원', signed);
export const percentSummary = (v: string | null) =>
  v === null ? '미기록' : roundedText(v, 2, '%', false);
export const ratioSummary = (v: string | null) =>
  percentSummary(v === null ? null : ratioInPercent(v));
export const decimalSummary = (v: string | null) =>
  v === null ? '미기록' : roundedText(v, 2, '', false);

/** Keep three significant decimal digits below one so low-priced assets remain identifiable. */
export function priceSummary(v: string | null, suffix = ''): string {
  if (v === null) return '미기록';
  const [whole, fraction = ''] = v.replace(/^-/, '').split('.');
  const firstNonzero = fraction.search(/[1-9]/);
  const places = BigInt(whole) === 0n && firstNonzero >= 0 ? firstNonzero + 3 : 2;
  return roundedText(v, places, suffix, false);
}

export const valueTone = (v: string | null) =>
  v === null || !/[1-9]/.test(v) ? '' : v.startsWith('-') ? 'negative' : 'positive';
// datetime-local input is explicitly KST, regardless of the browser's timezone.
export function kstInstant(v: string): string {
  if (!v) return '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new Error('Invalid date');
  const utc = new Date(v + ':00+09:00');
  if (
    !Number.isFinite(utc.getTime()) ||
    new Date(utc.getTime() + 9 * 3600000).toISOString().slice(0, 16) !== v
  )
    throw new Error('Invalid date');
  return utc.toISOString();
}
