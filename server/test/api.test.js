import assert from 'node:assert/strict';
import { request } from 'node:http';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

let server, base, db, clock = Date.now();
before(async () => {
  db = openDatabase();
  server = createApp({
    db, webRoot: resolve(import.meta.dirname, '../../mobile/Resources/Raw/wwwroot'),
    limits: { auth: 1000, write: 1000 }, now: () => (clock += 1),
  });
  await new Promise((done) => server.listen(0, done));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); server.closeAllConnections(); db.close(); });

async function call(token, method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'X-Client': 'native', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, data: res.headers.get('content-type')?.includes('json') ? await res.json() : null, res };
}
let n = 0;
async function player(profile = {}) {
  const username = `player_${++n}`;
  const { data } = await call(null, 'POST', '/api/auth/register', { username, battletag: `Player#${1000 + n}`, password: 'long enough pw', agreed: true });
  const api = (method, path, body, headers) => call(data.token, method, path, body, headers);
  const res = await api('PATCH', '/api/me', { roles: ['tank', 'damage', 'support'], ...profile });
  assert.equal(res.status, 200);
  return { id: data.user.id, username, api };
}
const newGroup = { title: 'Test group', mode: 'comp5', role: 'tank', region: 'eu', style: 'chill' };
const makeGroup = async (p, over = {}) => {
  const r = await p.api('POST', '/api/groups', { ...newGroup, ...over });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
};

test('registering checks each field and names the one that is wrong', async () => {
  const good = { username: 'fresh', battletag: 'Fresh#1234', password: 'long enough pw', agreed: true };
  for (const [field, value] of [['username', 'a b'], ['battletag', 'nohash'], ['password', 'short'], ['agreed', false]]) {
    const r = await call(null, 'POST', '/api/auth/register', { ...good, [field]: value });
    assert.equal(r.status, 400);
    assert.equal(r.data.field, field);
  }
  assert.equal((await call(null, 'POST', '/api/auth/register', good)).status, 200);
  assert.equal((await call(null, 'POST', '/api/auth/register', { ...good, username: 'FRESH' })).status, 409);
});

test('sign in, sign out, and the token stops working', async () => {
  const p = await player();
  assert.equal((await call(null, 'POST', '/api/auth/login', { username: p.username, password: 'wrong password' })).status, 401);
  const ok = await call(null, 'POST', '/api/auth/login', { username: p.username, password: 'long enough pw' });
  const { token } = ok.data;
  assert.equal((await call(token, 'GET', '/api/me')).status, 200);
  await call(token, 'POST', '/api/auth/logout', {});
  assert.equal((await call(token, 'GET', '/api/me')).status, 401);
});

test('browsers get an HttpOnly cookie and never see the token', async () => {
  const p = await player();
  const r = await call(null, 'POST', '/api/auth/login', { username: p.username, password: 'long enough pw' }, { 'X-Client': 'web' });
  assert.equal(r.data.token, undefined);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
});

test('changes without the X-Client header are refused (CSRF)', async () => {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', body: '{}' });
  assert.equal(res.status, 403);
});

test('passwords and sessions are stored hashed', async () => {
  await player();
  const row = db.get('SELECT password FROM users LIMIT 1');
  assert.ok(!row.password.includes('long enough'));
  assert.match(db.get('SELECT token_hash FROM sessions LIMIT 1').token_hash, /^[0-9a-f]{64}$/);
});

test('BattleTag is hidden from strangers, shown to group mates, then only to friends', async () => {
  const [a, b] = [await player(), await player()];
  const seen = async () => (await b.api('GET', `/api/users/${a.id}`)).data.battletag;
  assert.equal(await seen(), null);
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  assert.match(await seen(), /^Player#/);
  await a.api('PATCH', '/api/me', { battletagVisibility: 'friends' });
  assert.equal(await seen(), null);
  await a.api('POST', '/api/friends', { userId: b.id });
  assert.equal(await seen(), null, 'a pending request is not enough');
  await b.api('POST', '/api/friends', { userId: a.id });
  assert.match(await seen(), /^Player#/);
});

test('a role slot cannot be filled twice, even at the same moment', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const g = await makeGroup(a, { mode: 'quickplay', role: 'damage' });
  const results = await Promise.all([b, c].map((p) => p.api('POST', `/api/groups/${g.id}/join`, { role: 'tank' })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});

test('joining respects rank range, mic and platform', async () => {
  const a = await player();
  const g = await makeGroup(a, { minRank: 3, maxRank: 5, micRequired: true });
  const join = (p) => p.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  assert.equal((await join(await player({ ranks: { support: 8 } }))).status, 403);
  assert.equal((await join(await player({ ranks: { support: 4 }, mic: false }))).status, 403);
  assert.equal((await join(await player({ ranks: { support: 4 }, platform: 'console' }))).status, 409);
  assert.equal((await join(await player({ ranks: { support: 4 } }))).status, 200);
});

test('invite only groups are hidden until you are invited', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a, { inviteOnly: true });
  assert.ok(!(await b.api('GET', '/api/groups')).data.some((x) => x.id === g.id));
  assert.equal((await b.api('GET', `/api/groups/${g.id}`)).status, 404);
  assert.equal((await a.api('POST', `/api/groups/${g.id}/invites`, { userId: b.id })).status, 200);
  assert.equal((await b.api('GET', '/api/summary')).data.invites, 1);
  assert.equal((await b.api('GET', '/api/groups/mine')).data.invites[0].group.id, g.id);
  assert.equal((await b.api('POST', `/api/groups/${g.id}/join`, { role: 'damage' })).status, 200);
  assert.equal((await b.api('GET', '/api/summary')).data.invites, 0);
});

test('declining an invite removes it, and nobody else can decline it', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const g = await makeGroup(a);
  await a.api('POST', `/api/groups/${g.id}/invites`, { userId: b.id });
  const invite = (await b.api('GET', '/api/groups/mine')).data.invites[0];
  await c.api('DELETE', `/api/invites/${invite.id}`);
  assert.equal((await b.api('GET', '/api/summary')).data.invites, 1);
  await b.api('DELETE', `/api/invites/${invite.id}`);
  assert.equal((await b.api('GET', '/api/summary')).data.invites, 0);
});

test('the leader can remove a player, who cannot rejoin without an invite', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  await c.api('POST', `/api/groups/${g.id}/join`, { role: 'damage' });
  assert.equal((await b.api('DELETE', `/api/groups/${g.id}/members/${c.id}`)).status, 403);
  assert.equal((await a.api('DELETE', `/api/groups/${g.id}/members/${b.id}`)).status, 200);
  assert.equal((await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' })).status, 403);
  await a.api('POST', `/api/groups/${g.id}/invites`, { userId: b.id });
  assert.equal((await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' })).status, 200);
});

test('leadership passes on when the leader leaves, and empty groups go', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  await a.api('POST', `/api/groups/${g.id}/leave`, {});
  assert.equal((await b.api('GET', `/api/groups/${g.id}`)).data.leaderId, b.id);
  await b.api('POST', `/api/groups/${g.id}/leave`, {});
  assert.equal((await b.api('GET', `/api/groups/${g.id}`)).status, 404);
});

test('chat is for members only', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a);
  const sent = await a.api('POST', `/api/groups/${g.id}/messages`, { text: ' <b>hi</b> ' });
  assert.equal(sent.data.text, '<b>hi</b>');
  assert.equal((await b.api('GET', `/api/groups/${g.id}/messages`)).status, 403);
  assert.equal((await b.api('POST', `/api/groups/${g.id}/messages`, { text: 'hey' })).status, 403);
  assert.equal((await a.api('GET', `/api/groups/${g.id}/messages?after=${sent.data.id}`)).data.length, 0);
});

test('kudos: only after finishing, only for group mates, once each', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  const thank = (p, to, kind = 'comms') => p.api('POST', `/api/groups/${g.id}/kudos`, { userId: to, kind });
  assert.equal((await thank(a, b.id)).status, 409);
  assert.equal((await b.api('POST', `/api/groups/${g.id}/finish`, {})).status, 403);
  await a.api('POST', `/api/groups/${g.id}/finish`, {});
  assert.equal((await thank(a, a.id)).status, 400);
  assert.equal((await thank(a, c.id)).status, 400);
  await thank(a, b.id);
  await thank(a, b.id, 'teamwork');
  assert.deepEqual((await c.api('GET', `/api/users/${b.id}`)).data.kudos, { teamwork: 1 });
});

test('blocking hides both players from each other', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a);
  await a.api('POST', '/api/friends', { userId: b.id });
  await a.api('PUT', `/api/blocks/${b.id}`, {});
  assert.equal((await b.api('GET', `/api/users/${a.id}`)).status, 404);
  assert.equal((await b.api('GET', `/api/groups/${g.id}`)).status, 404);
  assert.equal((await b.api('POST', `/api/groups/${g.id}/join`, { role: 'damage' })).status, 404);
  assert.equal((await b.api('GET', `/api/users?q=${a.username}`)).data.filter((u) => u.id === a.id).length, 0);
  assert.equal((await b.api('GET', '/api/friends')).data.received.length, 0);
});

test('avatars: real images only, and EXIF is removed', async () => {
  const p = await player();
  assert.equal((await p.api('PUT', '/api/me/avatar', Buffer.from('<svg onload=alert(1)></svg>'))).status, 415);
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 12]), Buffer.from('GPS-SECRET')]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), exif, Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 0xff, 0xd9])]);
  const r = await p.api('PUT', '/api/me/avatar', jpeg);
  assert.equal(r.status, 200);
  const image = await fetch(base + r.data.avatar);
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.ok(!bytes.includes('GPS-SECRET'));
  assert.ok(bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9])));
  assert.equal((await p.api('PUT', '/api/me/avatar', Buffer.alloc(3 * 1024 * 1024))).status, 413);
});

test('export holds the player\'s data; deleting needs the password and removes it', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  await a.api('POST', `/api/groups/${g.id}/messages`, { text: 'mine' });
  const data = (await a.api('GET', '/api/me/export')).data;
  assert.equal(data.messages[0].text, 'mine');
  assert.ok(!JSON.stringify(data).includes('password'));
  assert.equal((await a.api('DELETE', '/api/me', { password: 'nope' })).status, 403);
  assert.equal((await a.api('DELETE', '/api/me', { password: 'long enough pw' })).status, 200);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM messages WHERE user_id = ?', a.id).n, 0);
  assert.equal((await b.api('GET', `/api/groups/${g.id}`)).data.leaderId, b.id, 'the group carries on');
});

test('three groups at once is the limit', async () => {
  const p = await player();
  for (let i = 0; i < 3; i++) await makeGroup(p);
  assert.equal((await p.api('POST', '/api/groups', newGroup)).status, 409);
});

test('static files cannot be used to read the rest of the disk', async () => {
  for (const path of ['/../../../../GroupUp.csproj', '/%2e%2e/%2e%2e/%2e%2e/%2e%2e/GroupUp.csproj', '/..%2f..%2f..%2f..%2fserver%2fsrc%2fdb.js', '/%']) {
    assert.ok([400, 404].includes((await fetch(base + path)).status), path);
  }
});

test('sign-in tries are limited', async () => {
  const limited = createApp({ db, webRoot: '/nowhere', limits: { auth: 3 } });
  await new Promise((done) => limited.listen(0, done));
  const url = `http://localhost:${limited.address().port}/api/auth/login`;
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await fetch(url, { method: 'POST', headers: { 'X-Client': 'web' }, body: '{}' })).status);
  limited.close(); limited.closeAllConnections();
  assert.deepEqual(codes, [401, 401, 401, 429]);
});

test('groups finish by themselves after 12 hours', async () => {
  const p = await player();
  const g = await makeGroup(p);
  clock += 13 * 60 * 60 * 1000;
  assert.equal((await p.api('GET', `/api/groups/${g.id}`)).data.finished, true);
});

test('odd requests get a clear refusal, not a server error', async () => {
  const text = (value) => ({ toString: value });
  assert.equal((await call(null, 'POST', '/api/auth/login', { username: text(1), password: text(1) })).status, 401);
  const status = await new Promise((done) => {
    request({ port: server.address().port, path: '//' }, (res) => { res.resume(); done(res.statusCode); }).end();
  });
  assert.equal(status, 404);
});

test('blocking a group mate hides your BattleTag from them', async () => {
  const [a, b] = [await player(), await player()];
  const g = await makeGroup(a);
  await b.api('POST', `/api/groups/${g.id}/join`, { role: 'support' });
  const seen = async () => (await b.api('GET', `/api/groups/${g.id}`)).data.battletags[a.id];
  assert.ok(await seen());
  await a.api('PUT', `/api/blocks/${b.id}`);
  assert.equal(await seen(), null);
});
