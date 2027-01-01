// A very small router, so the server runs with no npm packages to install.
export class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}
export const fail = (status, message, field) => {
  throw new HttpError(status, message, field);
};

export function createRouter() {
  const routes = [];
  const add = (method) => (path, handler, options = {}) => {
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`);
    routes.push({ method, pattern, handler, options });
  };
  return {
    get: add('GET'), post: add('POST'), patch: add('PATCH'), put: add('PUT'), delete: add('DELETE'),
    match(method, path) {
      let wrongMethod = false;
      for (const r of routes) {
        const m = r.pattern.exec(path);
        if (!m) continue;
        if (r.method === method) return { ...r, params: m.groups ?? {} };
        wrongMethod = true;
      }
      return fail(wrongMethod ? 405 : 404, wrongMethod ? 'Method not allowed' : 'Not found');
    },
  };
}

export async function readBody(req, limit) {
  let chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
    else {
      // Keep reading without storing, so the phone finishes sending and gets a
      // clear error rather than a dropped connection. Hang up if it goes on.
      chunks = [];
      if (size > limit * 10) req.destroy();
    }
  }
  if (size > limit) fail(413, 'That is too large. Pictures can be up to 2 MB.');
  return Buffer.concat(chunks);
}

export async function readJson(req) {
  const body = await readBody(req, 20_000);
  if (!body.length) return {};
  try {
    const value = JSON.parse(body);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* falls through */ }
  return fail(400, 'The request was not valid JSON');
}
