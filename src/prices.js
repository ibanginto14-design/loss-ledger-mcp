// Current USD prices from DefiLlama (public, no key). A missing or
// low-confidence price is null: that amount stays in token units only.
// The answer also brings symbol and decimals, used when a subgraph lacks them.
export const PRICES = 'https://coins.llama.fi/prices/current/';

export function createPrices({ fetch = globalThis.fetch, disabled = false, ttlMs = 10 * 60 * 1000, now = () => Date.now(), minConfidence = 0.8 } = {}) {
  const cache = new Map();
  // coins: ['ethereum:0xabc…', 'base:0xdef…'] -> Map(coin -> { price, symbol, decimals })
  return async function prices(coins) {
    const out = new Map();
    if (disabled) return out;
    const need = [];
    for (const c of new Set(coins.filter(Boolean).map(c => c.toLowerCase()))) {
      const hit = cache.get(c);
      if (hit && now() - hit.at < ttlMs) { if (hit.info) out.set(c, hit.info); } else need.push(c);
    }
    for (let i = 0; i < need.length; i += 50) {
      const chunk = need.slice(i, i + 50);
      try {
        const r = await fetch(PRICES + chunk.join(',') + '?searchWidth=6h', { signal: AbortSignal.timeout(15000) });
        if (!r.ok) continue;
        const j = await r.json();
        const got = Object.fromEntries(Object.entries(j.coins || {}).map(([k, v]) => [k.toLowerCase(), v]));
        for (const c of chunk) {
          const p = got[c];
          const info = p ? {
            price: p.price > 0 && (p.confidence === undefined || p.confidence >= minConfidence) ? p.price : null,
            symbol: p.symbol || null,
            decimals: Number.isInteger(p.decimals) ? p.decimals : null,
          } : null;
          cache.set(c, { at: now(), info });
          if (info) out.set(c, info);
        }
      } catch { /* prices are optional */ }
    }
    return out;
  };
}

export const coin = (chain, address) => (address ? `${chain}:${String(address).toLowerCase()}` : null);
