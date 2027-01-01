import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { createApi, SESSION_MS } from './api.js';
import { HttpError, fail, readJson } from './http.js';
import { rateLimiter } from './security.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const readCookie = (req, name) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

export function createApp({ db, webRoot, production = false, trustProxy = false, limits = {}, now }) {
  const { router, authenticate } = createApi(db, { now });
  const authLimit = rateLimiter(limits.auth ?? 30, 15 * 60_000);
  const writeLimit = rateLimiter(limits.write ?? 120, 60_000);

  const json = (res, status, value, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(value));
  };
  const cookie = (value, maxAge) =>
    `session=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${production ? '; Secure' : ''}`;

  async function handleApi(req, res, url) {
    const route = router.match(req.method, url.pathname);
    const client = req.headers['x-client'];
    // Another website cannot send this header without permission, so requiring
    // it on every change blocks cross-site request forgery.
    if (req.method !== 'GET' && !client) fail(403, 'Missing X-Client header');

    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
    if (route.options.auth && !authLimit(ip)) fail(429, 'Too many tries. Wait 15 minutes and try again.');

    const token = req.headers.authorization?.replace(/^Bearer /, '') ?? readCookie(req, 'session');
    const me = authenticate(token);
    if (!me && !route.options.public) fail(401, 'Please sign in');
    if (me && req.method !== 'GET' && !writeLimit(me.id)) fail(429, 'Slow down a little and try again in a minute');

    const body = route.options.raw || req.method === 'GET' ? {} : await readJson(req);
    const result = await route.handler({ req, me, token, body, params: route.params, query: url.searchParams });

    if (result.file) {
      res.writeHead(200, { 'Content-Type': result.file.type, 'Cache-Control': 'public, max-age=86400, immutable' });
      return res.end(result.file.data);
    }
    if (result.endSession) return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
    if (result.session) {
      // The MAUI app keeps the token in the phone's secure storage. Browsers get
      // an HttpOnly cookie instead, which page scripts cannot read.
      return client === 'native'
        ? json(res, 200, { token: result.session, user: result.user })
        : json(res, 200, { user: result.user }, { 'Set-Cookie': cookie(result.session, SESSION_MS / 1000) });
    }
    return json(res, 200, result);
  }

  async function handleStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Method not allowed');
    // MAUI supplies this script inside the app. In a browser it is just empty.
    if (url.pathname === '/_framework/hybridwebview.js') {
      res.writeHead(200, { 'Content-Type': TYPES['.js'] });
      return res.end();
    }
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return fail(400, 'Bad address'); }
    const file = normalize(join(webRoot, path === '/' ? 'index.html' : path));
    const type = TYPES[extname(file)];
    if (!file.startsWith(webRoot + sep) || path.includes('\0') || !type) fail(404, 'Not found');
    const data = await readFile(file).catch(() => fail(404, 'Not found'));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    return res.end(data);
  }

  return createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      // Joined as text, because an address starting with // would otherwise be read as another host.
      const url = URL.parse(`http://localhost${req.url}`) ?? fail(400, 'Bad address');
      await (url.pathname.startsWith('/api/') ? handleApi : handleStatic)(req, res, url);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      if (res.headersSent) return res.end();
      const known = error instanceof HttpError;
      json(res, known ? error.status : 500, { error: known ? error.message : 'Something went wrong on our side', field: error.field });
    }
  });
}
