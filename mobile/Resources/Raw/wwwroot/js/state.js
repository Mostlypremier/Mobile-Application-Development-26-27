// The little that several screens share: who is signed in, and the game's own lists.
export const state = { me: null, config: null, filters: { mode: '', role: '', region: '', style: '' } };

export const CONTACT = '2408829@students.ucreative.ac.uk'; // Shown in the privacy notice.

export const modeName = (id) => `${state.config.MODES[id].name}, ${state.config.MODES[id].detail}`;
export const roleName = (role) => (role === 'flex' ? 'Any role' : role[0].toUpperCase() + role.slice(1));
export const isFlex = (mode) => 'flex' in state.config.MODES[mode].slots;
export const isRanked = (mode) => state.config.MODES[mode].ranked;

export function rankRange({ minRank, maxRank }) {
  const { RANKS } = state.config;
  if (minRank && maxRank) return minRank === maxRank ? RANKS[minRank] : `${RANKS[minRank]} to ${RANKS[maxRank]}`;
  if (minRank) return `${RANKS[minRank]} and up`;
  if (maxRank) return `Up to ${RANKS[maxRank]}`;
  return 'Any rank';
}

export function ago(time) {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hr ago`;
  return `${Math.round(hours / 24)} days ago`;
}
