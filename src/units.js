// Number helpers. Raw on-chain amounts stay BigInt until the last step.

export const META = '_meta { block { number timestamp } hasIndexingErrors }';
export const DAY = 86400;

export class UserError extends Error {}

export function round(n) {
  if (n == null || !Number.isFinite(n)) return null;
  const a = Math.abs(n);
  if (a === 0) return 0;
  if (a >= 1000) return Math.round(n * 100) / 100;
  if (a >= 1) return Math.round(n * 10000) / 10000;
  return Number(n.toPrecision(6));
}

// A BigDecimal or numeric string from The Graph, as a rounded number.
export function num(x) {
  if (x == null) return null;
  const n = Number(x);
  return Number.isFinite(n) ? round(n) : null;
}

// Raw integer units to token units.
export function toUnits(raw, decimals) {
  if (raw == null || decimals == null) return null;
  let r = BigInt(raw);
  const neg = r < 0n;
  if (neg) r = -r;
  const d = 10n ** BigInt(decimals);
  const n = Number(r / d) + Number(r % d) / Number(d);
  return round(neg ? -n : n);
}

export const pctFromPpm = ppm => (ppm == null ? null : round(Number(ppm) / 1e4));
export const lltvPct = lltv => (lltv == null ? null : round(Number((BigInt(lltv) * 10000n) / 10n ** 18n) / 100));
export const iso = s => (s == null ? null : new Date(Number(s) * 1000).toISOString().replace('.000Z', 'Z'));
export const usd = (amount, price) => (amount == null || price == null ? null : Math.round(amount * price * 100) / 100);
export const days = (from, to) => (from == null || to == null ? null : round((Number(to) - Number(from)) / DAY));

// Morpho share accounting: assets = floor(shares * (totalAssets + 1) / (totalShares + 10^6)).
export function sharesToAssets(shares, totalAssets, totalShares) {
  return (BigInt(shares) * (BigInt(totalAssets) + 1n)) / (BigInt(totalShares) + 1000000n);
}

// Loss of a lender or holder, pending part included: lost + floor(shares * (index - paid) / 10^36).
export function accruedLoss(lost, shares, index, paid) {
  return BigInt(lost) + (BigInt(shares) * (BigInt(index) - BigInt(paid))) / 10n ** 36n;
}

export function address(value, what = 'address') {
  const v = String(value || '').trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(v)) throw new UserError(`${what} must be a 0x address with 40 hex characters`);
  return v;
}

export function bytes32(value, what = 'id') {
  const v = String(value || '').trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(v)) throw new UserError(`${what} must be 0x followed by 64 hex characters`);
  return v;
}

export const isAddress = v => /^0x[0-9a-fA-F]{40}$/.test(String(v || '').trim());

// Symbols are case sensitive in the subgraphs and not unique.
export const symbolVariants = s => [...new Set([s.trim(), s.trim().toUpperCase(), s.trim().toLowerCase()])];

export const since = (nowSeconds, d) => String(Math.floor(nowSeconds - d * DAY));

// Integer part of a BigDecimal string, also in exponent form ("1.5e+21").
export function intString(s) {
  const v = String(s);
  if (/e/i.test(v)) {
    const [m, e] = v.toLowerCase().split('e');
    const [i, f = ''] = m.split('.');
    const exp = Number(e);
    const digits = (i + f).replace('-', '');
    const shift = exp - f.length;
    const n = shift >= 0 ? BigInt(digits) * 10n ** BigInt(shift) : BigInt(digits) / 10n ** BigInt(-shift);
    return v.startsWith('-') ? -n : n;
  }
  return BigInt(v.split('.')[0]);
}
