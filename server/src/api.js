import { randomUUID } from 'node:crypto';
import { MODES, capacity, config, openSlots, rankFor } from './game.js';
import { inRankRange, teamFit } from './fit.js';
import { createRouter, fail, readBody } from './http.js';
import { checkPassword, hashPassword, hashToken, newToken, sniffImage, stripJpegMetadata } from './security.js';
import * as check from './validate.js';

export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const GROUP_LIFETIME_MS = 12 * 60 * 60 * 1000;
const MAX_ACTIVE_GROUPS = 3;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export function createApi(db, { now = Date.now } = {}) {
  const api = createRouter();

  // ---------- helpers ----------

  const parseUser = (row) => row && { ...row, roles: JSON.parse(row.roles), ranks: JSON.parse(row.ranks), mic: Boolean(row.mic) };
  const findUser = (id) => parseUser(db.get('SELECT * FROM users WHERE id = ?', id));

  const isBlocked = (a, b) =>
    Boolean(db.get('SELECT 1 FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)', a, b, b, a));

  /** 'none' | 'friends' | 'sent' | 'received' */
  function friendStatus(me, other) {
    const row = db.get(
      'SELECT * FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)', me, other, other, me);
    if (!row) return 'none';
    if (row.accepted) return 'friends';
    return row.requester === me ? 'sent' : 'received';
  }

  const friendIds = (me) => new Set(db.all(
    'SELECT CASE WHEN requester = ? THEN addressee ELSE requester END AS id FROM friendships WHERE accepted = 1 AND (requester = ? OR addressee = ?)',
    me, me, me).map((r) => r.id));

  const shareActiveGroup = (a, b) => Boolean(db.get(
    `SELECT 1 FROM members x JOIN members y ON x.group_id = y.group_id JOIN groups g ON g.id = x.group_id
     WHERE x.user_id = ? AND y.user_id = ? AND g.finished = 0`, a, b));

  const avatarUrl = (row) => (row.avatar ? `/api/avatars/${row.avatar}` : null);
  const card = (row) => ({ id: row.id, username: row.username, avatar: avatarUrl(row) });

  /** The one place that decides what one player may see about another. */
  function viewUser(me, user) {
    const self = me === user.id;
    const status = self ? 'self' : friendStatus(me, user.id);
    // Blocking someone hides your BattleTag from them even while you are still in the same group.
    const showTag = self || status === 'friends'
      || (user.battletag_visibility === 'groups' && !isBlocked(me, user.id) && shareActiveGroup(me, user.id));
    const kudos = Object.fromEntries(
      db.all('SELECT kind, COUNT(*) AS n FROM kudos WHERE to_id = ? GROUP BY kind', user.id).map((r) => [r.kind, r.n]));
    return {
      ...card(user),
      battletag: showTag ? user.battletag : null,
      bio: user.bio, platform: user.platform, region: user.region, style: user.style,
      mic: user.mic, roles: user.roles, ranks: user.ranks, kudos, friendStatus: status,
      ...(self && { battletagVisibility: user.battletag_visibility }),
    };
  }

  const finishOldGroups = () =>
    db.run('UPDATE groups SET finished = 1 WHERE finished = 0 AND created_at < ?', now() - GROUP_LIFETIME_MS);

  function loadGroup(row) {
    const members = db.all(
      `SELECT u.id, u.username, u.avatar, u.ranks, m.role FROM members m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.joined_at, u.id`, row.id)
      .map((m) => ({ ...card(m), role: m.role, rank: rankFor({ ranks: JSON.parse(m.ranks) }, m.role) }));
    return {
      id: row.id, leaderId: row.leader_id, title: row.title, note: row.note, mode: row.mode,
      platform: row.platform, region: row.region, style: row.style, micRequired: Boolean(row.mic_required),
      minRank: row.min_rank, maxRank: row.max_rank, inviteOnly: Boolean(row.invite_only),
      finished: Boolean(row.finished), createdAt: row.created_at, members,
      capacity: capacity(row.mode), open: openSlots(row.mode, members),
    };
  }

  const isMember = (group, id) => group.members.some((m) => m.id === id);
  const findInvite = (groupId, userId) => db.get('SELECT * FROM invites WHERE group_id = ? AND to_id = ?', groupId, userId);

  /** Loads a group, or fails as if it did not exist when the player may not see it. */
  function requireGroup(rawId, me) {
    finishOldGroups();
    const row = db.get('SELECT * FROM groups WHERE id = ?', check.id(rawId));
    if (!row) fail(404, 'That group no longer exists');
    const group = loadGroup(row);
    if (!isMember(group, me.id)) {
      const hidden = (group.inviteOnly && !findInvite(group.id, me.id)) || group.finished || group.members.some((m) => isBlocked(me.id, m.id));
      if (hidden) fail(404, 'That group is not available');
    }
    return group;
  }
  function requireMember(rawId, me) {
    const group = requireGroup(rawId, me);
    if (!isMember(group, me.id)) fail(403, 'Join the group first');
    return group;
  }
  function requireLeader(rawId, me) {
    const group = requireMember(rawId, me);
    if (group.leaderId !== me.id) fail(403, 'Only the group leader can do that');
    return group;
  }
  const requireActive = (group) => (group.finished ? fail(409, 'This group has finished') : group);

  function requireVisibleUser(rawId, me) {
    const user = findUser(check.id(rawId));
    if (!user || isBlocked(me.id, user.id)) fail(404, 'Player not found');
    return user;
  }

  const activeCount = (id) => db.get(
    'SELECT COUNT(*) AS n FROM members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ? AND g.finished = 0', id).n;

  function addMember(group, me, slot, { invited = false } = {}) {
    if (isMember(group, me.id)) fail(409, 'You are already in this group');
    if (me.platform !== group.platform) fail(409, 'This group is on a different platform to you');
    if (activeCount(me.id) >= MAX_ACTIVE_GROUPS) fail(409, `You can be in ${MAX_ACTIVE_GROUPS} groups at once. Leave one first.`);
    if (!(group.open[slot] > 0)) fail(409, 'That slot has just been taken');
    if (!invited) {
      if (group.inviteOnly) fail(403, 'This group is invite only');
      if (db.get('SELECT 1 FROM removals WHERE group_id = ? AND user_id = ?', group.id, me.id)) fail(403, 'The leader removed you from this group');
      if (!inRankRange(me, group, slot)) fail(403, 'Your rank for that role is outside the range this group set');
      if (group.micRequired && !me.mic) fail(403, 'This group needs a mic. You can turn yours on in your profile.');
    }
    db.run('INSERT INTO members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)', group.id, me.id, slot, now());
    db.run('DELETE FROM invites WHERE group_id = ? AND to_id = ?', group.id, me.id);
  }

  /** Leaving hands the group to the longest-standing member, or deletes it if empty. */
  function leave(group, userId) {
    db.run('DELETE FROM members WHERE group_id = ? AND user_id = ?', group.id, userId);
    const next = group.members.find((m) => m.id !== userId);
    if (!next) db.run('DELETE FROM groups WHERE id = ?', group.id);
    else if (group.leaderId === userId) db.run('UPDATE groups SET leader_id = ? WHERE id = ?', next.id, group.id);
  }

  function startSession(userId) {
    const token = newToken();
    db.run('DELETE FROM sessions WHERE expires_at < ?', now());
    db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', hashToken(token), userId, now() + SESSION_MS);
    return token;
  }

  const authenticate = (token) => {
    if (!token) return null;
    const row = db.get('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?', hashToken(token), now());
    return row ? findUser(row.user_id) : null;
  };

  function groupForViewer(group, me, friends) {
    return {
      ...group,
      isMember: isMember(group, me.id),
      invited: Boolean(findInvite(group.id, me.id)),
      fit: teamFit(me, group, friends ?? friendIds(me.id)),
    };
  }

  // ---------- accounts ----------

  api.get('/api/config', () => config, { public: true });
  api.get('/api/health', () => ({ ok: true }), { public: true });

  api.post('/api/auth/register', async ({ body }) => {
    const username = check.username(body.username);
    const battletag = check.battletag(body.battletag);
    const password = check.password(body.password);
    if (body.agreed !== true) fail(400, 'Please confirm your age and the privacy notice', 'agreed');
    const taken = () => db.get('SELECT 1 FROM users WHERE username = ?', username) && fail(409, 'That username is taken', 'username');
    taken();
    const hash = await hashPassword(password);
    taken(); // someone may have registered it while the password was hashing
    const { lastInsertRowid } = db.run(
      `INSERT INTO users (username, password, battletag, roles, ranks, created_at) VALUES (?, ?, ?, '["support"]', '{}', ?)`,
      username, hash, battletag, now());
    const id = Number(lastInsertRowid);
    return { session: startSession(id), user: viewUser(id, findUser(id)) };
  }, { public: true, auth: true });

  api.post('/api/auth/login', async ({ body }) => {
    const row = db.get('SELECT * FROM users WHERE username = ?', check.plainText(body.username).trim());
    const ok = await checkPassword(check.plainText(body.password), row?.password);
    if (!row || !ok) fail(401, 'Username or password is not right');
    return { session: startSession(row.id), user: viewUser(row.id, parseUser(row)) };
  }, { public: true, auth: true });

  api.post('/api/auth/logout', ({ token }) => {
    db.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
    return { endSession: true };
  });

  api.get('/api/me', ({ me }) => viewUser(me.id, me));

  api.patch('/api/me', ({ me, body }) => {
    const changes = check.profile(body);
    if (changes.platform && changes.platform !== me.platform && activeCount(me.id)) fail(409, 'Leave your groups before changing platform', 'platform');
    // Column names come from validate.js, never from the request.
    for (const [column, value] of Object.entries(changes)) db.run(`UPDATE users SET ${column} = ? WHERE id = ?`, value, me.id);
    return viewUser(me.id, findUser(me.id));
  });

  api.delete('/api/me', async ({ me, body }) => {
    const row = db.get('SELECT password FROM users WHERE id = ?', me.id);
    if (!(await checkPassword(check.plainText(body.password), row?.password))) fail(403, 'That password is not right', 'password');
    db.transaction(() => {
      const rows = db.all('SELECT g.* FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ?', me.id);
      for (const g of rows) leave(loadGroup(g), me.id);
      db.run('DELETE FROM users WHERE id = ?', me.id);
    });
    return { endSession: true };
  }, { auth: true });

  api.get('/api/me/export', ({ me }) => ({
    exportedAt: new Date(now()).toISOString(),
    profile: viewUser(me.id, me),
    createdAt: new Date(me.created_at).toISOString(),
    friends: [...friendIds(me.id)].map((id) => findUser(id).username),
    groups: db.all(
      'SELECT g.title, g.mode, m.role, g.created_at FROM members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ?', me.id),
    messages: db.all('SELECT group_id, text, created_at FROM messages WHERE user_id = ?', me.id),
    kudosGiven: db.all('SELECT u.username, k.kind FROM kudos k JOIN users u ON u.id = k.to_id WHERE k.from_id = ?', me.id),
    blocked: db.all('SELECT u.username FROM blocks b JOIN users u ON u.id = b.blocked WHERE b.blocker = ?', me.id).map((r) => r.username),
    reportsMade: db.all('SELECT u.username, r.reason, r.created_at FROM reports r JOIN users u ON u.id = r.reported WHERE r.reporter = ?', me.id),
  }));

  api.put('/api/me/avatar', async ({ me, req }) => {
    let data = await readBody(req, MAX_AVATAR_BYTES);
    const type = sniffImage(data);
    if (!type) fail(415, 'Choose a JPEG, PNG or WebP picture');
    if (type === 'image/jpeg') data = stripJpegMetadata(data);
    const id = randomUUID();
    db.transaction(() => {
      db.run('DELETE FROM avatars WHERE user_id = ?', me.id);
      db.run('INSERT INTO avatars (id, user_id, type, data) VALUES (?, ?, ?, ?)', id, me.id, type, data);
      db.run('UPDATE users SET avatar = ? WHERE id = ?', id, me.id);
    });
    return viewUser(me.id, findUser(me.id));
  }, { raw: true });

  api.delete('/api/me/avatar', ({ me }) => {
    db.run('DELETE FROM avatars WHERE user_id = ?', me.id);
    db.run('UPDATE users SET avatar = NULL WHERE id = ?', me.id);
    return viewUser(me.id, findUser(me.id));
  });

  // Public so <img> works; the address is random and changes with every upload.
  api.get('/api/avatars/:id', ({ params }) => {
    const row = db.get('SELECT type, data FROM avatars WHERE id = ?', params.id);
    return row ? { file: row } : fail(404, 'Not found');
  }, { public: true });

  // ---------- players and friends ----------

  api.get('/api/users', ({ me, query }) => {
    const q = (query.get('q') ?? '').trim();
    if (q.length < 2) return [];
    const like = `${q.replace(/[\\%_]/g, '\\$&')}%`;
    return db.all(
      `SELECT * FROM users WHERE username LIKE ? ESCAPE '\\' AND id != ?
       AND id NOT IN (SELECT blocked FROM blocks WHERE blocker = ? UNION SELECT blocker FROM blocks WHERE blocked = ?)
       ORDER BY username LIMIT 20`, like, me.id, me.id, me.id)
      .map((row) => viewUser(me.id, parseUser(row)));
  });

  api.get('/api/users/:id', ({ me, params }) => viewUser(me.id, requireVisibleUser(params.id, me)));

  api.get('/api/friends', ({ me }) => {
    const rows = db.all(
      `SELECT u.*, f.requester, f.accepted FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester = ? THEN f.addressee ELSE f.requester END
       WHERE f.requester = ? OR f.addressee = ? ORDER BY u.username`, me.id, me.id, me.id);
    const pick = (test) => rows.filter(test).map((r) => viewUser(me.id, parseUser(r)));
    return {
      friends: pick((r) => r.accepted),
      received: pick((r) => !r.accepted && r.requester !== me.id),
      sent: pick((r) => !r.accepted && r.requester === me.id),
    };
  });

  api.post('/api/friends', ({ me, body }) => {
    const other = requireVisibleUser(body.userId, me);
    if (other.id === me.id) fail(400, 'You cannot add yourself');
    const status = friendStatus(me.id, other.id);
    if (status === 'received') db.run('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?', other.id, me.id);
    else if (status === 'none') db.run('INSERT INTO friendships (requester, addressee) VALUES (?, ?)', me.id, other.id);
    return viewUser(me.id, other);
  });

  // Declines a request, cancels one, or removes a friend.
  api.delete('/api/friends/:id', ({ me, params }) => {
    const id = check.id(params.id);
    db.run('DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)', me.id, id, id, me.id);
    return { ok: true };
  });

  api.get('/api/blocks', ({ me }) => db.all(
    'SELECT u.* FROM blocks b JOIN users u ON u.id = b.blocked WHERE b.blocker = ? ORDER BY u.username', me.id).map(card));

  api.put('/api/blocks/:id', ({ me, params }) => {
    const other = findUser(check.id(params.id)) ?? fail(404, 'Player not found');
    if (other.id === me.id) fail(400, 'You cannot block yourself');
    db.transaction(() => {
      db.run('INSERT OR IGNORE INTO blocks (blocker, blocked) VALUES (?, ?)', me.id, other.id);
      db.run('DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)', me.id, other.id, other.id, me.id);
      db.run('DELETE FROM invites WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me.id, other.id, other.id, me.id);
    });
    return { ok: true };
  });

  api.delete('/api/blocks/:id', ({ me, params }) => {
    db.run('DELETE FROM blocks WHERE blocker = ? AND blocked = ?', me.id, check.id(params.id));
    return { ok: true };
  });

  api.post('/api/reports', ({ me, body }) => {
    const other = findUser(check.id(body.userId)) ?? fail(404, 'Player not found');
    db.run('INSERT INTO reports (reporter, reported, reason, created_at) VALUES (?, ?, ?, ?)', me.id, other.id, check.reason(body.reason), now());
    return { ok: true };
  });

  // ---------- groups ----------

  api.get('/api/groups', ({ me, query }) => {
    finishOldGroups();
    const where = ['finished = 0', 'invite_only = 0', 'platform = ?', 'id NOT IN (SELECT group_id FROM members WHERE user_id = ?)'];
    const args = [me.platform, me.id];
    for (const key of ['mode', 'region', 'style']) {
      const value = query.get(key);
      if (value) { where.push(`${key} = ?`); args.push(value); }
    }
    const friends = friendIds(me.id);
    const role = query.get('role');
    return db.all(`SELECT * FROM groups WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 100`, ...args)
      .map(loadGroup)
      .filter((g) => g.members.length < g.capacity)
      .filter((g) => !role || g.open[role] > 0 || g.open.flex > 0)
      .filter((g) => !g.members.some((m) => isBlocked(me.id, m.id)))
      .map((g) => groupForViewer(g, me, friends))
      .sort((a, b) => b.fit.score - a.fit.score || b.createdAt - a.createdAt);
  });

  api.get('/api/groups/mine', ({ me }) => {
    finishOldGroups();
    const rows = db.all(
      `SELECT g.* FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ?
       ORDER BY g.finished, g.created_at DESC LIMIT 20`, me.id);
    const invites = db.all(
      `SELECT i.id AS invite_id, u.id AS uid, u.username, u.avatar, g.* FROM invites i JOIN groups g ON g.id = i.group_id
       JOIN users u ON u.id = i.from_id WHERE i.to_id = ? AND g.finished = 0 ORDER BY i.id DESC`, me.id);
    return {
      groups: rows.map((r) => groupForViewer(loadGroup(r), me)),
      invites: invites.map((r) => ({
        id: r.invite_id, from: card({ id: r.uid, username: r.username, avatar: r.avatar }), group: groupForViewer(loadGroup(r), me),
      })),
    };
  });

  api.post('/api/groups', ({ me, body }) => {
    const g = check.group({ ...body, platform: me.platform });
    return db.transaction(() => {
      if (activeCount(me.id) >= MAX_ACTIVE_GROUPS) fail(409, `You can be in ${MAX_ACTIVE_GROUPS} groups at once. Leave one first.`);
      const { lastInsertRowid } = db.run(
        `INSERT INTO groups (leader_id, title, note, mode, platform, region, style, mic_required, min_rank, max_rank, invite_only, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        me.id, g.title, g.note, g.mode, g.platform, g.region, g.style, g.micRequired, g.minRank, g.maxRank, g.inviteOnly, now());
      db.run('INSERT INTO members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)', lastInsertRowid, me.id, g.role, now());
      return groupForViewer(requireGroup(Number(lastInsertRowid), me), me);
    });
  });

  api.get('/api/groups/:id', ({ me, params }) => {
    const group = groupForViewer(requireGroup(params.id, me), me);
    if (group.isMember) {
      group.battletags = Object.fromEntries(group.members.map((m) => [m.id, viewUser(me.id, findUser(m.id)).battletag]));
      group.invitedPlayers = db.all('SELECT u.* FROM invites i JOIN users u ON u.id = i.to_id WHERE i.group_id = ?', group.id).map(card);
      group.myKudos = Object.fromEntries(
        db.all('SELECT to_id, kind FROM kudos WHERE group_id = ? AND from_id = ?', group.id, me.id).map((r) => [r.to_id, r.kind]));
    }
    return group;
  });

  api.post('/api/groups/:id/join', ({ me, params, body }) => db.transaction(() => {
    const group = requireActive(requireGroup(params.id, me));
    addMember(group, me, check.slot(group.mode, body.role), { invited: Boolean(findInvite(group.id, me.id)) });
    return groupForViewer(requireGroup(group.id, me), me);
  }));

  api.post('/api/groups/:id/leave', ({ me, params }) => db.transaction(() => {
    leave(requireActive(requireMember(params.id, me)), me.id);
    return { ok: true };
  }));

  // Ends the session and opens up kudos for everyone who played.
  api.post('/api/groups/:id/finish', ({ me, params }) => {
    const group = requireActive(requireLeader(params.id, me));
    db.transaction(() => {
      db.run('UPDATE groups SET finished = 1 WHERE id = ?', group.id);
      db.run('DELETE FROM invites WHERE group_id = ?', group.id);
    });
    return { ok: true };
  });

  api.delete('/api/groups/:id/members/:userId', ({ me, params }) => {
    const group = requireActive(requireLeader(params.id, me));
    const userId = check.id(params.userId);
    if (userId === me.id) fail(400, 'Use Leave group instead');
    if (!isMember(group, userId)) fail(404, 'That player is not in the group');
    db.transaction(() => {
      leave(group, userId);
      db.run('INSERT OR IGNORE INTO removals (group_id, user_id) VALUES (?, ?)', group.id, userId);
    });
    return { ok: true };
  });

  api.post('/api/groups/:id/invites', ({ me, params, body }) => {
    const group = requireActive(requireMember(params.id, me));
    const other = requireVisibleUser(body.userId, me);
    if (isMember(group, other.id)) fail(409, `${other.username} is already in this group`);
    if (group.members.length >= group.capacity) fail(409, 'This group is full');
    if (other.platform !== group.platform) fail(409, `${other.username} plays on a different platform`);
    if (group.members.some((m) => isBlocked(m.id, other.id))) fail(409, `${other.username} cannot be invited to this group`);
    const removed = db.get('SELECT 1 FROM removals WHERE group_id = ? AND user_id = ?', group.id, other.id);
    if (removed && group.leaderId !== me.id) fail(403, 'Only the leader can invite someone back');
    db.run('DELETE FROM removals WHERE group_id = ? AND user_id = ?', group.id, other.id);
    db.run('INSERT OR IGNORE INTO invites (group_id, from_id, to_id) VALUES (?, ?, ?)', group.id, me.id, other.id);
    return { ok: true };
  });

  api.delete('/api/invites/:id', ({ me, params }) => {
    db.run('DELETE FROM invites WHERE id = ? AND to_id = ?', check.id(params.id), me.id);
    return { ok: true };
  });

  api.get('/api/groups/:id/messages', ({ me, params, query }) => {
    const group = requireMember(params.id, me);
    return db.all(
      `SELECT * FROM (SELECT m.id, m.text, m.created_at AS createdAt, u.id AS userId, u.username FROM messages m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? AND m.id > ? ORDER BY m.id DESC LIMIT 100) ORDER BY id`, group.id, Number(query.get('after')) || 0);
  });

  api.post('/api/groups/:id/messages', ({ me, params, body }) => {
    const group = requireActive(requireMember(params.id, me));
    const text = check.message(body.text);
    const { lastInsertRowid } = db.run('INSERT INTO messages (group_id, user_id, text, created_at) VALUES (?, ?, ?, ?)', group.id, me.id, text, now());
    return { id: Number(lastInsertRowid), text, createdAt: now(), userId: me.id, username: me.username };
  });

  api.post('/api/groups/:id/kudos', ({ me, params, body }) => {
    const group = requireMember(params.id, me);
    if (!group.finished) fail(409, 'You can thank players once the group has finished');
    const to = check.id(body.userId);
    if (to === me.id || !isMember(group, to)) fail(400, 'Choose someone you played with');
    db.run('INSERT INTO kudos (group_id, from_id, to_id, kind) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET kind = excluded.kind',
      group.id, me.id, to, check.kudos(body.kind));
    return { ok: true };
  });

  api.get('/api/summary', ({ me }) => ({
    invites: db.get('SELECT COUNT(*) AS n FROM invites i JOIN groups g ON g.id = i.group_id WHERE i.to_id = ? AND g.finished = 0', me.id).n,
    requests: db.get('SELECT COUNT(*) AS n FROM friendships WHERE addressee = ? AND accepted = 0', me.id).n,
  }));

  return { router: api, authenticate };
}
