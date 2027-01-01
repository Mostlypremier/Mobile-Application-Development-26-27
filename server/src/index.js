import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase } from './db.js';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const dbPath = resolve(process.env.DB_PATH ?? resolve(here, '../data/groupup.db'));
const webRoot = resolve(process.env.WEB_ROOT ?? resolve(here, '../../mobile/Resources/Raw/wwwroot'));

mkdirSync(dirname(dbPath), { recursive: true });
const db = openDatabase(dbPath);
const server = createApp({
  db, webRoot,
  production: process.env.NODE_ENV === 'production',
  trustProxy: process.env.TRUST_PROXY === '1',
  limits: { auth: Number(process.env.AUTH_LIMIT ?? 30) }, // sign-in tries per address every 15 minutes
});

server.listen(port, () => console.log(`GroupUp is running at http://localhost:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { db.close(); process.exit(0); }) && server.closeAllConnections());
}
