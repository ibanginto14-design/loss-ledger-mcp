import { iso, UserError } from './units.js';

export const GATEWAY = 'https://gateway.thegraph.com/api/subgraphs/id/';

// Returns graph(subgraph, query, variables) -> { data, freshness }.
// `endpoints` maps a subgraph key to another URL (a Studio URL, a local node);
// those requests go without the API key.
export function createGraph({ apiKey, endpoints = {}, fetch = globalThis.fetch, timeoutMs = 30000, now = () => Date.now() }) {
  return async function graph(sub, query, variables = {}) {
    const own = endpoints[sub.key];
    if (!own && !apiKey) {
      throw new UserError('No The Graph API key. Create a free one at https://thegraph.com/studio/apikeys/ and set it as THE_GRAPH_API_KEY in this MCP server\'s configuration. The first 100,000 queries each month are free.');
    }
    const headers = { 'content-type': 'application/json' };
    if (!own) headers.authorization = 'Bearer ' + apiKey;
    let res;
    try {
      res = await fetch(own || GATEWAY + sub.id, {
        method: 'POST', headers, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new Error(`${sub.name}: ${e.name === 'TimeoutError' ? 'no answer in ' + timeoutMs / 1000 + ' s' : 'network error'}`);
    }
    if (res.status === 401 || res.status === 403) {
      throw new UserError(`${sub.name}: The Graph refused the API key (HTTP ${res.status}). Check THE_GRAPH_API_KEY and that the key is allowed to query this subgraph.`);
    }
    let body = null;
    try { body = await res.json(); } catch { /* handled below */ }
    if (!res.ok || !body) throw new Error(`${sub.name}: HTTP ${res.status}${body?.errors ? ' ' + String(body.errors[0]?.message).slice(0, 200) : ''}`);
    if (body.errors?.length) throw new Error(`${sub.name}: ${String(body.errors[0].message).slice(0, 300)}`);
    if (!body.data) throw new Error(`${sub.name}: empty answer`);
    return { data: body.data, freshness: freshness(sub, body.data._meta, now) };
  };
}

function freshness(sub, meta, now) {
  if (!meta) return null;
  const t = meta.block?.timestamp;
  return {
    subgraph: sub.key,
    block: meta.block?.number ?? null,
    data_as_of: iso(t),
    minutes_behind: t ? Math.max(0, Math.round((now() / 1000 - Number(t)) / 60)) : null,
    indexing_errors: Boolean(meta.hasIndexingErrors),
  };
}
