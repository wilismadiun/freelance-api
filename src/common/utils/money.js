/**
 * Integer-cent monetary helpers to avoid IEEE-754 floating-point drift
 * when computing invoice items, installments, and payment totals.
 */

function toNumber(value) {
  if (value === null || value === undefined) {
    return 0;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    return Number(value);
  }
  if (typeof value === 'object' && typeof value.toNumber === 'function') {
    return value.toNumber();
  }
  return Number(value);
}

function toCents(value) {
  const num = toNumber(value);
  if (!Number.isFinite(num)) {
    throw new TypeError(`Invalid monetary value: ${value}`);
  }
  return Math.round(num * 100);
}

function fromCents(cents) {
  return Number((cents / 100).toFixed(2));
}

function toDecimalString(value) {
  return fromCents(toCents(value)).toFixed(2);
}

function centsToDecimalString(cents) {
  return (cents / 100).toFixed(2);
}

function computeProgressPercent(paidCents, totalCents) {
  if (totalCents <= 0) {
    return 0;
  }
  const pct = (paidCents / totalCents) * 100;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(2));
}

module.exports = {
  toNumber,
  toCents,
  fromCents,
  toDecimalString,
  centsToDecimalString,
  computeProgressPercent,
};
