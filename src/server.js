import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TOOLS, runTool } from './tools/index.js';
import { createGraph } from './graph.js';
import { createPrices } from './prices.js';
import { UserError } from './units.js';

export const NAME = 'loss-ledger-mcp';
export const VERSION = '0.1.0';

const INSTRUCTIONS = `On-chain lending risk and loss data from 11 subgraphs on The Graph: Morpho Blue and Morpho Vault V2 (bad debt, liquidations, stuck markets, vault losses and who bore them), Aave V3 on Ethereum, Arbitrum, Base, Optimism and Polygon plus Compound V3 on Ethereum (positions near liquidation, liquidations, wallet risk), Aave V3 Ethereum bad debt and risk parameter changes, and Ethereum token mints, burns and dormant wallets.
Amounts are in units of the token named next to them; never add amounts of different tokens. Fields ending in _usd use today's DefiLlama price. Every answer ends with data_freshness: mention it when data is more than an hour behind. Use data_status for coverage, and subgraph_schema plus query_subgraph when no tool fits.`;

export function createServer({ env = process.env, fetch = globalThis.fetch, now = () => Date.now() } = {}) {
  let endpoints = {};
  if (env.LOSS_LEDGER_ENDPOINTS) {
    try { endpoints = JSON.parse(env.LOSS_LEDGER_ENDPOINTS); } catch { throw new Error('LOSS_LEDGER_ENDPOINTS must be JSON, like {"morpho-blue":"https://…"}'); }
  }
  const runtime = {
    graph: createGraph({ apiKey: (env.THE_GRAPH_API_KEY || env.GRAPH_API_KEY || '').trim() || null, endpoints, fetch, now }),
    prices: createPrices({ fetch, disabled: env.LOSS_LEDGER_NO_PRICES === '1', now }),
    now,
    readSchema: file => readFile(new URL('../schemas/' + file, import.meta.url), 'utf8'),
  };
  const server = new McpServer({ name: NAME, version: VERSION }, { instructions: INSTRUCTIONS });
  for (const tool of TOOLS) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input,
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true, title: tool.title },
    }, async args => {
      try {
        const result = await runTool(tool, args, runtime);
        return { content: [{ type: 'text', text: JSON.stringify(result) }] };
      } catch (e) {
        const msg = e instanceof UserError ? e.message : `Could not complete ${tool.name}: ${e.message}`;
        return { isError: true, content: [{ type: 'text', text: msg }] };
      }
    });
  }
  return server;
}
