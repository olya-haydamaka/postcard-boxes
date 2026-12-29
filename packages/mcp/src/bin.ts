#!/usr/bin/env node
// stdio MCP server: `claude mcp add postcard-boxes -- node packages/mcp/src/bin.ts` (Node ≥ 22.18 / 24 runs TypeScript directly)
import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.ts';

// the repository's version, as the changelog bumps it (so the print files' README and the server report the same)
const { version } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };
const { server } = createServer({ version });
await server.connect(new StdioServerTransport());
