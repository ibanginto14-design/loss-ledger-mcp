import { z } from 'zod';
import { META, UserError } from '../units.js';
import { SUBGRAPHS, BY_KEY } from '../catalog.js';

const KEYS = SUBGRAPHS.map(s => s.key);

const status = {
  name: 'data_status',
  title: 'What data is available and how fresh it is',
  description: 'Lists the 11 subgraphs behind this server (Morpho Blue, Morpho Vault V2, Aave V3 on 5 networks with Compound V3 on Ethereum, Aave deficit, Aave governance, token supply, dormant tokens), what each covers, and how far behind the chain each one is right now. Use it to check coverage or when an answer looks out of date.',
  input: {},
  async run(_args, ctx) {
    const rows = await Promise.all(SUBGRAPHS.map(async s => {
      try {
        await ctx.ask(s.key, `{ ${META} }`);
        return { subgraph: s.key, name: s.name, version: s.version, chain: s.chain, covers: s.covers, explorer: `https://thegraph.com/explorer/subgraphs/${s.id}?chain=arbitrum-one` };
      } catch (e) {
        return { subgraph: s.key, name: s.name, version: s.version, chain: s.chain, covers: s.covers, error: String(e.message).slice(0, 200) };
      }
    }));
    return { subgraphs: rows, notes: ['data_freshness below gives the last indexed block and how many minutes behind the chain each subgraph is.'] };
  },
};

const schema = {
  name: 'subgraph_schema',
  title: 'Schema of one subgraph, for custom queries',
  description: 'Returns the GraphQL schema of one of the 11 subgraphs, with comments on units and meaning, so you can write a custom query for query_subgraph when no other tool answers the question.',
  input: { subgraph: z.enum(KEYS) },
  async run({ subgraph }, ctx) {
    const s = BY_KEY[subgraph];
    return {
      subgraph, name: s.name, version: s.version,
      schema: await ctx.readSchema(s.schema),
      how_to_query: 'Each entity type has a plural list field (Market -> markets, VaultLoss -> vaultLosses; when singular and plural are equal, the list ends in _collection: protocolStats_collection) and a singular field taking id. Lists take first (max 1000), skip, orderBy, orderDirection and where. Filters use suffixes such as _gt, _gte, _lt, _in, _not, _contains_nocase, and field_ for a filter on a related entity. Add _meta { block { number timestamp } } to see how fresh the data is. Raw integers are strings in token base units; prefer the ...Normalized fields.',
    };
  },
};

const custom = {
  name: 'query_subgraph',
  title: 'Run a custom read-only GraphQL query',
  description: 'Runs a read-only GraphQL query against one of the 11 subgraphs, for questions the other tools do not cover. Call subgraph_schema first to see the entities and fields. Keep queries small: at most 1,000 rows per list.',
  input: {
    subgraph: z.enum(KEYS),
    query: z.string().min(3).max(8000),
    variables: z.record(z.string(), z.any()).optional(),
  },
  async run({ subgraph, query, variables }, ctx) {
    if (/^\s*(mutation|subscription)\b/i.test(query)) throw new UserError('Only queries are allowed.');
    const data = await ctx.ask(subgraph, query, variables || {});
    const text = JSON.stringify(data);
    if (text.length > 60000) return { truncated: true, note: 'The answer was larger than 60,000 characters. Ask for fewer rows or fields.', partial: text.slice(0, 60000) };
    return { data };
  },
};

export default [status, schema, custom];
