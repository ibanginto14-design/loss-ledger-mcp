import { coin } from '../prices.js';
import { isAddress, symbolVariants, address, round } from '../units.js';

// Filter on a Token relation given an address or a symbol.
// relation: 'loanAsset', addressField: 'loanToken' -> {loanToken: 0x…} or {loanAsset_: {symbol_in: [...]}}
export function tokenFilter(value, relation, addressField) {
  if (value == null || String(value).trim() === '') return {};
  if (isAddress(value)) return { [addressField]: address(value) };
  return { [relation + '_']: { symbol_in: symbolVariants(String(value)) } };
}

export const priceOf = (map, chain, addr) => map.get(coin(chain, addr))?.price ?? null;
export const infoOf = (map, chain, addr) => map.get(coin(chain, addr)) || null;

export const marketLabel = m => `${m.collateralAsset?.symbol ?? (m.collateralAsset ? '?' : 'no collateral')}/${m.loanAsset?.symbol ?? '?'}`;

export function byUsdThenAmount(usdKey, amountKey) {
  return (a, b) => {
    if (a[usdKey] != null && b[usdKey] != null) return b[usdKey] - a[usdKey];
    if (a[usdKey] != null) return -1;
    if (b[usdKey] != null) return 1;
    return (b[amountKey] ?? 0) - (a[amountKey] ?? 0);
  };
}

export function sumUsd(rows, key) {
  let total = 0, priced = 0, unpriced = 0;
  for (const r of rows) {
    if (r[key] == null) unpriced++;
    else { total += r[key]; priced++; }
  }
  return { total_usd: round(total), priced, unpriced };
}

export const USD_NOTE = 'Fields ending in _usd use today\'s DefiLlama price, not the price on the day of each event. A null _usd means no reliable price: the token amount is still exact.';
export const UNITS_NOTE = 'Amounts are in units of the token named next to them (1.5 means 1.5 USDC or 1.5 WETH), never mixed between tokens.';
