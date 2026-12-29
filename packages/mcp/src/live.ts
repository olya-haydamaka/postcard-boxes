import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { Actor, Session } from '@boxes/commands';

/**
 * The live session: the MCP server serves the app itself on 127.0.0.1 and stays the single writer of the project,
 * so the person in the tab and the agent over MCP share one journal and one undo history. Because the page is served
 * from the same origin as the API, the site's CSP (connect-src 'self') covers it and no browser asks for local-network
 * access. Hardening: loopback only, Host header checked (DNS rebinding), a per-session token on every API call, no
 * CORS headers.
 */
export interface LiveSession {
  readonly url: string;
  readonly port: number;
  readonly token: string;
  close(): Promise<void>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};
const LOCAL_CSP = "default-src 'self'; img-src 'self' blob: data:; font-src 'self'; style-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PLACEHOLDER = '<!doctype html><meta charset="utf-8"><title>Box session</title><p>Live session is running. The web app is not built yet (npm run build in apps/web).</p>';
const MAX_BODY = 1 << 20;

function sameToken(a: string | undefined, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('body too large');
    chunks.push(c as Buffer);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value));
}

export async function openLive(session: Session, opts: { staticDir?: string; actor?: Actor } = {}): Promise<LiveSession> {
  const token = randomBytes(16).toString('hex');
  const actor: Actor = opts.actor ?? { kind: 'human', name: 'app' };
  const root = opts.staticDir && existsSync(opts.staticDir) ? resolve(opts.staticDir) : undefined;
  let port = 0;
  const events = new Set<ServerResponse>();
  const unsubscribe = session.subscribe((e) => {
    for (const res of events) res.write(`event: changed\ndata: ${JSON.stringify({ rev: e.rev, entry: e.entry })}\n\n`);
  });

  const server = createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? '';
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return json(res, 403, { error: 'wrong host' });
      const url = new URL(req.url ?? '/', `http://${host}`);
      if (url.pathname.startsWith('/api/')) {
        const given = (req.headers['x-session-token'] as string | undefined) ?? (url.pathname === '/api/events' ? url.searchParams.get('t') ?? undefined : undefined);
        if (!sameToken(given, token)) return json(res, 401, { error: 'missing or wrong session token' });
        if (req.method === 'GET' && url.pathname === '/api/state') {
          return json(res, 200, { rev: session.rev, project: session.project, layout: session.query('layout.get'), bom: session.query('bom.get'), history: session.query('history.list') });
        }
        if (req.method === 'POST' && url.pathname === '/api/dispatch') {
          const b = (await body(req)) as { name?: string; args?: unknown; txn?: string; dryRun?: boolean; baseRev?: number };
          if (typeof b.name !== 'string') return json(res, 400, { error: 'name required' });
          return json(res, 200, session.dispatch({ name: b.name, args: b.args, actor, ...(b.txn ? { txn: b.txn } : {}), ...(b.dryRun ? { dryRun: true } : {}), ...(b.baseRev !== undefined ? { baseRev: b.baseRev } : {}) }));
        }
        if (req.method === 'POST' && url.pathname === '/api/query') {
          const b = (await body(req)) as { name?: string; args?: unknown };
          if (typeof b.name !== 'string') return json(res, 400, { error: 'name required' });
          return json(res, 200, session.query(b.name, b.args ?? {}));
        }
        if (req.method === 'GET' && url.pathname === '/api/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
          res.write(`event: hello\ndata: ${JSON.stringify({ rev: session.rev })}\n\n`);
          events.add(res);
          req.on('close', () => events.delete(res));
          return;
        }
        return json(res, 404, { error: 'no such endpoint' });
      }
      if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' });
      const headers = { 'content-security-policy': LOCAL_CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
      if (!root) {
        res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
        return res.end(PLACEHOLDER);
      }
      const file = normalize(join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return json(res, 404, { error: 'not found' });
      res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    } catch (e) {
      json(res, 500, { error: e instanceof Error ? e.message : String(e) });
    }
  });

  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}/#t=${token}`,
    port,
    token,
    close: () =>
      new Promise<void>((ok) => {
        unsubscribe();
        for (const res of events) res.end();
        server.close(() => ok());
        // close() alone waits for every open connection, and a browser keeps spare ones that have sent nothing yet
        // (Node counts those as active until its 60 s headers timeout). The session is over: cut them all.
        server.closeAllConnections();
      }),
  };
}
