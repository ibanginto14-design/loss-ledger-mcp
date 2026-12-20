#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer, NAME, VERSION } from '../src/server.js';

const server = createServer();
await server.connect(new StdioServerTransport());
if (!process.env.THE_GRAPH_API_KEY && !process.env.GRAPH_API_KEY && !process.env.LOSS_LEDGER_ENDPOINTS) {
  console.error(`${NAME} ${VERSION}: THE_GRAPH_API_KEY is not set. Tools will ask for it. Get a free key at https://thegraph.com/studio/apikeys/`);
}
