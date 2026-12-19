import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi } from './api.js';
import { HttpError, parseCookies } from './lib.js';
import { clientIp } from './ip-security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const SECURE = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'bc_session';
const ADMIN_SESSION_COOKIE = 'bc_admin_session';
const WEB_ORIGIN = process.env.WEB_ORIGIN || 'https://asamy1020-cmyk.github.io';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "script-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const BLOCKED = [
  /^\/server(\/|$)/i,
  /^\/data(\/|$)/i,
  /^\/node_modules(\/|$)/i,
  /^\/\./,
  /^\/(dockerfile|render\.ya?ml|package(-lock)?\.json|\.env[^/]*)(\/|$)/i,
];

const db = await openDb();
const api = createApi(db);

const rateBuckets = new Map();
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.reset) {
    bucket = { count: 0, reset: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) if (now > bucket.reset) rateBuckets.delete(key);
}, 60_000).unref();

function matchRoute(method, pathname) {
  const parts = pathname.split('/').filter(Boolean);
  for (const item of api.routes) {
    if (item.method !== method || item.parts.length !== parts.length) continue;
    const params = {};
    let matched = true;
    for (let index = 0; index < item.parts.length; index += 1) {
      const expected = item.parts[index];
      if (expected.startsWith(':')) {
        params[expected.slice(1)] = decodeURIComponent(parts[index]);
      } else if (expected !== parts[index]) {
        matched = false;
        break;
      }
    }
    if (matched) return { handler: item.handler, params };
  }
  return null;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return null;
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return null;
  const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType === 'application/x-www-form-urlencoded') {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  if (contentType === 'text/plain') return { raw };
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function securityHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    'Content-Security-Policy': CSP,
    ...extra,
  };
}

function corsHeaders(req) {
  if (req.headers.origin === WEB_ORIGIN) {
    return {
      'Access-Control-Allow-Origin': WEB_ORIGIN,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
      Vary: 'Origin',
    };
  }
  return {};
}

async function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = url.pathname;
  }
  if (pathname.includes('\0') || BLOCKED.some((pattern) => pattern.test(pathname))) {
    return notFound(res);
  }
  if (pathname === '/') pathname = '/index.html';

  const segments = pathname.split('/').filter(Boolean);
  let filePath = path.join(ROOT, ...segments);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) return notFound(res);

  let stat = null;
  try {
    stat = await fs.stat(filePath);
  } catch {
    stat = null;
  }
  if (stat?.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    try {
      stat = await fs.stat(filePath);
    } catch {
      stat = null;
    }
  }
  if (!stat?.isFile()) return notFound(res);

  const ext = path.extname(filePath).toLowerCase();
  const data = await fs.readFile(filePath);
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=300';
  res.writeHead(200, securityHeaders({ 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache }));
  if (req.method === 'HEAD') return res.end();
  res.end(data);
}

function notFound(res) {
  res.writeHead(404, securityHeaders({ 'Content-Type': 'text/html; charset=utf-8' }));
  res.end(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found | bein cash</title><style>body{font-family:system-ui,Arial,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#faf9ff;color:#1a1d2b}main{text-align:center;padding:30px}a{color:#7559ee}</style></head><body><main><h1>404</h1><p>This page does not exist.</p><a href="/">Back to bein cash</a></main></body></html>',
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const ip = clientIp(req);
  const secure = SECURE || req.headers['x-forwarded-proto'] === 'https';
  const origin = `${secure ? 'https' : 'http'}://${req.headers.host || 'localhost'}`;
  const cors = corsHeaders(req);

  try {
    if (!url.pathname.startsWith('/api/')) {
      return await serveStatic(req, res, url);
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, securityHeaders(cors));
      return res.end();
    }

    const isCallback = url.pathname.startsWith('/api/offerwalls/callback/');
    if (!rateLimit(isCallback ? `callback:${ip}` : `api:${ip}`, isCallback ? 3000 : 600, 60_000)) {
      throw new HttpError(429, 'Too many requests. Please slow down.', 'rate_limited');
    }

    if (!isCallback && req.method !== 'GET' && req.method !== 'HEAD') {
      const requestOrigin = req.headers.origin;
      if (requestOrigin) {
        let host = '';
        try {
          host = new URL(requestOrigin).host;
        } catch {
          host = '';
        }
        if (host !== req.headers.host && host !== new URL(WEB_ORIGIN).host) {
          throw new HttpError(403, 'Cross-origin request blocked', 'csrf');
        }
      }
    }

    const cookies = parseCookies(req.headers.cookie || '');
    const isAdminApi = url.pathname.startsWith('/api/admin/');
    const user = api.resolveSession(cookies[isAdminApi ? ADMIN_SESSION_COOKIE : SESSION_COOKIE]);

    if (/^\/api\/(?:admin\/)?auth\//.test(url.pathname) && req.method !== 'GET') {
      if (!rateLimit(`auth:${ip}`, 30, 10 * 60_000)) {
        throw new HttpError(429, 'Too many attempts. Please try again later.', 'rate_limited');
      }
    }
    if (url.pathname === '/api/withdrawals' && req.method === 'POST') {
      if (!rateLimit(`payout:${ip}:${user?.id || 'anon'}`, 8, 60 * 60_000)) {
        throw new HttpError(429, 'Too many payout requests. Please try again later.', 'rate_limited');
      }
    }

    const match = matchRoute(req.method, url.pathname);
    if (!match) throw new HttpError(404, 'Endpoint not found', 'not_found');

    const body =
      req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT' || req.method === 'DELETE'
        ? await readBody(req)
        : null;

    const setCookies = [];
    const ctx = {
      db,
      req,
      res,
      url,
      ip,
      origin,
      secure,
      user,
      body,
      cookies,
      setCookie: (cookie) => setCookies.push(cookie),
    };

    if (user && !isAdminApi && !isCallback && !['/api/health', '/api/social-links', '/api/auth/logout', '/api/auth/login', '/api/auth/register'].includes(url.pathname)) {
      await api.enforceMember(ctx);
    }
    const result = (await match.handler(ctx, match.params)) || {};
    if (result.raw !== undefined) {
      res.writeHead(result.status || 200, securityHeaders({
        ...cors,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(result.headers || {}),
      }));
      res.end(String(result.raw));
      return;
    }
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(result.headers || {}),
    };
    if (setCookies.length) headers['Set-Cookie'] = setCookies;
    res.writeHead(result.status || 200, securityHeaders({ ...cors, ...headers }));
    res.end(JSON.stringify(result.body ?? {}));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error('[error]', error);
    const payload = {
      error: status >= 500 ? 'Something went wrong on the server.' : error.message,
      code: error.code || 'error',
    };
    if (!res.headersSent) {
      res.writeHead(status, securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }));
    }
    res.end(JSON.stringify(payload));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`bein cash server running on http://localhost:${PORT}`);
  console.log(`database: ${process.env.DB_PATH || 'server/data/bein-cash.db'}`);
});

function shutdown() {
  try {
    db.close();
  } catch {
    /* ignore */
  }
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
