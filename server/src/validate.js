import { KUDOS, MODES, PLATFORMS, RANKS, REGIONS, ROLES, STYLES } from './game.js';
import { fail } from './http.js';

const text = (value, field, { min = 0, max, label }) => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min) fail(400, min === 1 ? `${label} is needed` : `${label} must be at least ${min} characters`, field);
  if (s.length > max) fail(400, `${label} can be up to ${max} characters`, field);
  return s;
};
const oneOf = (value, options, field, label) =>
  typeof value === 'string' && Object.hasOwn(options, value) ? value : fail(400, `Choose a ${label}`, field);
const rank = (value, field) =>
  Number.isInteger(value) && value >= 0 && value < RANKS.length ? value : fail(400, 'Choose a rank from the list', field);

export function username(value) {
  const s = text(value, 'username', { min: 3, max: 20, label: 'Username' });
  if (!/^[A-Za-z0-9_]+$/.test(s)) fail(400, 'Username can use letters, numbers and underscores', 'username');
  return s;
}

export function password(value) {
  if (typeof value !== 'string' || value.length < 10) fail(400, 'Password must be at least 10 characters', 'password');
  if (value.length > 200) fail(400, 'Password can be up to 200 characters', 'password');
  return value;
}

export function battletag(value) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!/^\p{L}[\p{L}\p{M}\p{N}]{2,11}#\d{3,8}$/u.test(s)) fail(400, 'BattleTag should look like Name#1234', 'battletag');
  return s;
}

/** Only the fields that were sent are checked and returned. */
export function profile(body) {
  const out = {};
  if ('battletag' in body) out.battletag = battletag(body.battletag);
  if ('battletagVisibility' in body) {
    out.battletag_visibility = oneOf(body.battletagVisibility, { groups: 1, friends: 1 }, 'battletagVisibility', 'setting');
  }
  if ('bio' in body) out.bio = text(body.bio, 'bio', { max: 160, label: 'Bio' });
  if ('platform' in body) out.platform = oneOf(body.platform, PLATFORMS, 'platform', 'platform');
  if ('region' in body) out.region = oneOf(body.region, REGIONS, 'region', 'region');
  if ('style' in body) out.style = oneOf(body.style, STYLES, 'style', 'playstyle');
  if ('mic' in body) out.mic = body.mic ? 1 : 0;
  if ('roles' in body) {
    const roles = Array.isArray(body.roles) ? ROLES.filter((r) => body.roles.includes(r)) : [];
    if (!roles.length) fail(400, 'Choose at least one role', 'roles');
    out.roles = JSON.stringify(roles);
  }
  if ('ranks' in body) {
    const ranks = {};
    for (const key of [...ROLES, 'open']) ranks[key] = rank(body.ranks?.[key] ?? 0, `rank-${key}`);
    out.ranks = JSON.stringify(ranks);
  }
  return out;
}

export function group(body) {
  const mode = oneOf(body.mode, MODES, 'mode', 'mode');
  const ranked = MODES[mode].ranked;
  const minRank = ranked ? rank(body.minRank ?? 0, 'minRank') : 0;
  const maxRank = ranked ? rank(body.maxRank ?? 0, 'maxRank') : 0;
  if (minRank && maxRank && minRank > maxRank) fail(400, 'The lowest rank is above the highest rank', 'minRank');
  return {
    mode, minRank, maxRank,
    role: slot(mode, body.role),
    title: text(body.title, 'title', { min: 3, max: 60, label: 'Title' }),
    note: text(body.note ?? '', 'note', { max: 280, label: 'Note' }),
    platform: oneOf(body.platform, PLATFORMS, 'platform', 'platform'),
    region: oneOf(body.region, REGIONS, 'region', 'region'),
    style: oneOf(body.style, STYLES, 'style', 'playstyle'),
    micRequired: body.micRequired ? 1 : 0,
    inviteOnly: body.inviteOnly ? 1 : 0,
  };
}

/** Role queue needs a role; open queue always uses "flex". */
export function slot(mode, role) {
  const { slots } = MODES[mode];
  if ('flex' in slots) return 'flex';
  return oneOf(role, slots, 'role', 'role');
}

/** For values that are only compared, such as a sign-in. Anything but text counts as empty. */
export const plainText = (value) => (typeof value === 'string' ? value : '');
export const message = (value) => text(value, 'text', { min: 1, max: 300, label: 'Message' });
export const reason = (value) => text(value, 'reason', { min: 5, max: 500, label: 'Reason' });
export const kudos = (value) => oneOf(value, KUDOS, 'kind', 'thank-you');
export const id = (value) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fail(404, 'Not found');
};
