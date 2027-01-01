// Everything that describes Overwatch itself lives here, so a new season only
// means editing this file. Last checked: January 2027 (Season 6).

export const ROLES = ['tank', 'damage', 'support'];

// Index = the number stored in the database. 0 means "not ranked".
export const RANKS = [
  'Unranked', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald',
  'Diamond', 'Master', 'Grandmaster', 'Champion',
];

// "flex" slots can be filled by any role (open queue).
export const MODES = {
  comp5: { name: 'Competitive 5v5', detail: 'Role Queue', slots: { tank: 1, damage: 2, support: 2 }, ranked: true },
  comp6open: { name: 'Competitive 6v6', detail: 'Open Queue', slots: { flex: 6 }, ranked: true },
  comp6role: { name: 'Competitive 6v6', detail: 'Role Queue', slots: { tank: 2, damage: 2, support: 2 }, ranked: true },
  quickplay: { name: 'Quick Play', detail: '5v5', slots: { tank: 1, damage: 2, support: 2 }, ranked: false },
  stadium: { name: 'Stadium', detail: '5v5', slots: { tank: 1, damage: 2, support: 2 }, ranked: false },
  custom: { name: 'Arcade and custom', detail: 'Any role', slots: { flex: 6 }, ranked: false },
};

export const PLATFORMS = { pc: 'PC', console: 'Console' };
export const REGIONS = { eu: 'Europe', na: 'Americas', asia: 'Asia' };
export const STYLES = { chill: 'Relaxed', improve: 'Learning', win: 'Playing to win' };
export const KUDOS = { comms: 'Clear comms', teamwork: 'Great teamwork', positive: 'Kept it positive' };

export const config = { ROLES, RANKS, MODES, PLATFORMS, REGIONS, STYLES, KUDOS };

export const capacity = (mode) => Object.values(MODES[mode].slots).reduce((a, b) => a + b, 0);

/** Which slots are still free, e.g. { tank: 0, damage: 1, support: 2 }. */
export function openSlots(mode, members) {
  const open = { ...MODES[mode].slots };
  for (const m of members) open[m.role] -= 1;
  return open;
}

/** A player's rank for a slot. Flex slots use the separate open queue rank. */
export const rankFor = (user, slot) => user.ranks[slot === 'flex' ? 'open' : slot] ?? 0;
