import general from './general.js';
import morpho from './morpho.js';
import vaults from './vaults.js';
import aave from './aave.js';
import tokens from './tokens.js';
import { BY_KEY } from '../catalog.js';

export const TOOLS = [...general, ...morpho, ...vaults, ...aave, ...tokens];

// env: { graph, prices, now (ms), readSchema }
export async function runTool(tool, args, env) {
  const fresh = new Map();
  const ctx = {
    async ask(key, query, variables) {
      const r = await env.graph(BY_KEY[key], query, variables);
      if (r.freshness) fresh.set(key, r.freshness);
      return r.data;
    },
    prices: coins => env.prices(coins),
    nowSec: () => Math.floor(env.now() / 1000),
    readSchema: env.readSchema,
  };
  const result = await tool.run(args || {}, ctx);
  return { ...result, data_freshness: [...fresh.values()] };
}
