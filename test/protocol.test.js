import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('the server starts over stdio and lists 17 read-only tools', async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: [new URL('../bin/loss-ledger-mcp.js', import.meta.url).pathname], env: { PATH: process.env.PATH }, stderr: 'pipe' });
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 17);
    for (const t of tools) assert.equal(t.annotations.readOnlyHint, true);
    const noKey = await client.callTool({ name: 'aave_risk', arguments: { network: 'base' } });
    assert.equal(noKey.isError, true);
    assert.match(noKey.content[0].text, /THE_GRAPH_API_KEY/);
    const bad = await client.callTool({ name: 'morpho_market', arguments: { market_id: '0x12' } });
    assert.match(bad.content[0].text, /64 hex/);
    const schema = await client.callTool({ name: 'subgraph_schema', arguments: { subgraph: 'morpho-vaults' } });
    assert.match(JSON.parse(schema.content[0].text).schema, /type Vault @entity/);
  } finally {
    await client.close();
  }
});
