// Mini-project extension: the Team Fit score.
//
// A pure function (no database, no network) that says how well a group suits a
// player AND why. Showing the reasons matters as much as the number: players
// can see what was compared and disagree with it.
import { MODES, RANKS, openSlots, rankFor } from './game.js';

// The first five add up to 100. Friends are a bonus on top, capped at 100.
export const WEIGHTS = { role: 35, rank: 25, region: 15, style: 15, mic: 10, friends: 5 };

const ROLE_NAME = { tank: 'Tank', damage: 'Damage', support: 'Support' };

/** Roles this player could fill right now, best first. */
export function rolesFor(user, group) {
  const open = openSlots(group.mode, group.members);
  if ('flex' in open) return open.flex > 0 ? ['flex'] : [];
  return user.roles.filter((r) => open[r] > 0);
}

export function inRankRange(user, group, slot) {
  if (!group.minRank && !group.maxRank) return true;
  const rank = rankFor(user, slot);
  return rank >= (group.minRank || 0) && rank <= (group.maxRank || RANKS.length - 1);
}

export function teamFit(user, group, friendIds = new Set()) {
  const reasons = [];
  let score = 0;
  const add = (ok, points, text) => {
    if (ok) score += points;
    reasons.push({ ok, text });
  };

  // PC and console players cannot group for Competitive, and mixing them is
  // rarely wanted elsewhere, so this rules a group out rather than costing points.
  if (user.platform !== group.platform) {
    return { score: 0, role: null, reasons: [{ ok: false, text: 'Different platform to you' }] };
  }

  const candidates = rolesFor(user, group);
  const role = candidates.find((r) => inRankRange(user, group, r)) ?? candidates[0] ?? null;
  add(Boolean(role), WEIGHTS.role, role ? (role === 'flex' ? 'Room for any role' : `Needs ${ROLE_NAME[role]}`) : 'None of your roles are open');

  if (group.minRank || group.maxRank) {
    const ok = Boolean(role) && inRankRange(user, group, role);
    add(ok, WEIGHTS.rank, ok ? 'Your rank is in range' : 'Your rank is outside their range');
  } else if (MODES[group.mode].ranked && role) {
    // No range set: compare with the average of ranked members instead.
    const ranks = group.members.map((m) => m.rank).filter(Boolean);
    const mine = rankFor(user, role);
    const gap = ranks.length && mine ? Math.abs(mine - ranks.reduce((a, b) => a + b, 0) / ranks.length) : 0;
    const points = Math.round(WEIGHTS.rank * Math.max(0, 1 - gap / 4));
    score += points;
    reasons.push({ ok: gap <= 1, text: gap <= 1 ? 'Close to your rank' : 'Ranks are further apart' });
  } else {
    score += WEIGHTS.rank;
  }

  add(user.region === group.region, WEIGHTS.region, user.region === group.region ? 'Your region' : 'Different region, expect higher ping');
  add(user.style === group.style, WEIGHTS.style, user.style === group.style ? 'Same playstyle' : 'Different playstyle');

  if (group.micRequired) add(user.mic, WEIGHTS.mic, user.mic ? 'You have a mic' : 'Mic required');
  else score += WEIGHTS.mic;

  const friends = group.members.filter((m) => friendIds.has(m.id)).length;
  if (friends) add(true, WEIGHTS.friends, friends === 1 ? 'A friend is in this group' : `${friends} friends are in this group`);

  return { score: Math.min(100, score), role, reasons };
}
