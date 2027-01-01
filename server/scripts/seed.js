// Fills an EMPTY database with made-up players and groups for demos and testing.
// Every demo account uses the password below, so never run this in production.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = 'demo-password';
if (process.env.NODE_ENV === 'production') throw new Error('Do not seed demo accounts in production');

const here = dirname(fileURLToPath(import.meta.url));
const path = resolve(process.env.DB_PATH ?? resolve(here, '../data/groupup.db'));
mkdirSync(dirname(path), { recursive: true });
const db = openDatabase(path);
if (db.get('SELECT 1 FROM users')) {
  console.log('The database already has players in it, so nothing was added. Delete server/data to start again.');
  process.exit(0);
}

const hash = await hashPassword(PASSWORD);
const now = Date.now();
const players = [
  ['demo', 'DemoPlayer#1234', ['support', 'damage'], { tank: 0, damage: 3, support: 4, open: 4 }, 'improve', 'Ana and Kiriko mostly. Happy to shotcall.'],
  ['mossy', 'Mossy#21984', ['tank'], { tank: 4, damage: 0, support: 0, open: 4 }, 'improve', 'Reinhardt main. Evenings after 7.'],
  ['quietquill', 'QuietQuill#1182', ['support'], { tank: 0, damage: 0, support: 5, open: 4 }, 'chill', 'No pressure, just games.'],
  ['tidalwave', 'TidalWave#2260', ['damage'], { tank: 0, damage: 5, support: 0, open: 5 }, 'win', 'Hitscan. Climbing this season.'],
  ['pepperjack', 'PepperJack#1777', ['damage', 'tank'], { tank: 3, damage: 3, support: 0, open: 3 }, 'chill', ''],
  ['novabean', 'NovaBean#1429', ['tank', 'support'], { tank: 7, damage: 0, support: 7, open: 7 }, 'win', 'Scrim team looking for practice.'],
];
const ids = {};
db.transaction(() => {
  for (const [name, tag, roles, ranks, style, bio] of players) {
    ids[name] = Number(db.run(
      'INSERT INTO users (username, password, battletag, roles, ranks, style, bio, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      name, hash, tag, JSON.stringify(roles), JSON.stringify(ranks), style, bio, now).lastInsertRowid);
  }
  const group = (minutesAgo, leader, role, title, note, mode, style, mic, min, max, others = []) => {
    const at = now - minutesAgo * 60_000;
    const id = Number(db.run(
      `INSERT INTO groups (leader_id, title, note, mode, platform, region, style, mic_required, min_rank, max_rank, created_at)
       VALUES (?, ?, ?, ?, 'pc', 'eu', ?, ?, ?, ?, ?)`, ids[leader], title, note, mode, style, mic, min, max, at).lastInsertRowid);
    for (const [who, r] of [[leader, role], ...others]) {
      db.run('INSERT INTO members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)', id, ids[who], r, at);
    }
    return id;
  };
  group(4, 'mossy', 'tank', 'Steady climb, no blame', 'Playing until about 11. We talk through each loss, then queue again.', 'comp5', 'improve', 1, 3, 5, [['pepperjack', 'damage']]);
  group(11, 'quietquill', 'support', 'Cosy quick play', 'Trying heroes we never play.', 'quickplay', 'chill', 0, 0, 0);
  group(19, 'tidalwave', 'flex', 'Open queue push to Diamond', 'Swap roles when it helps the team.', 'comp6open', 'win', 1, 4, 6, [['mossy', 'flex'], ['quietquill', 'flex']]);
  const scrim = group(26, 'novabean', 'tank', 'High rank practice block', 'Warm up first, then five games.', 'comp6role', 'win', 1, 6, 9);
  db.run('INSERT INTO invites (group_id, from_id, to_id) VALUES (?, ?, ?)', scrim, ids.novabean, ids.demo);
  db.run('INSERT INTO friendships (requester, addressee, accepted) VALUES (?, ?, 1)', ids.demo, ids.mossy);
  db.run('INSERT INTO friendships (requester, addressee, accepted) VALUES (?, ?, 0)', ids.quietquill, ids.demo);
});
db.close();
console.log(`Added ${players.length} demo players and 4 groups. Sign in as "demo" with the password "${PASSWORD}".`);
