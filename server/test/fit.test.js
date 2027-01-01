import assert from 'node:assert/strict';
import { test } from 'node:test';
import { teamFit } from '../src/fit.js';

const player = {
  platform: 'pc', region: 'eu', style: 'chill', mic: true, roles: ['support'],
  ranks: { tank: 0, damage: 0, support: 4, open: 3 },
};
const group = (over = {}) => ({
  mode: 'comp5', platform: 'pc', region: 'eu', style: 'chill', micRequired: true, minRank: 3, maxRank: 5,
  members: [{ id: 1, role: 'tank', rank: 4 }], ...over,
});

test('a perfect match scores 100, and a friend makes up for a small mismatch', () => {
  assert.equal(teamFit(player, group()).score, 100);
  assert.equal(teamFit(player, group(), new Set([1])).score, 100);
  assert.equal(teamFit(player, group({ style: 'win' })).score, 85);
  assert.equal(teamFit(player, group({ style: 'win' }), new Set([1])).score, 90);
});
test('another platform rules a group out', () => {
  assert.equal(teamFit(player, group({ platform: 'console' })).score, 0);
});
test('a full role is not suggested', () => {
  const full = group({ members: [{ id: 1, role: 'support', rank: 4 }, { id: 2, role: 'support', rank: 4 }] });
  const fit = teamFit(player, full);
  assert.equal(fit.role, null);
  assert.ok(fit.score < 50);
});
test('it suggests the role whose rank is in range', () => {
  const both = { ...player, roles: ['tank', 'support'], ranks: { tank: 9, damage: 0, support: 4, open: 0 } };
  assert.equal(teamFit(both, group({ members: [] })).role, 'support');
});
test('open queue uses the open queue rank', () => {
  const fit = teamFit(player, group({ mode: 'comp6open', minRank: 4, maxRank: 5, members: [] }));
  assert.ok(fit.reasons.some((r) => !r.ok && /outside/.test(r.text)));
});
test('every score comes with reasons and stays between 0 and 100', () => {
  for (const mode of ['comp5', 'comp6open', 'quickplay', 'custom']) {
    for (const style of ['chill', 'win']) {
      const fit = teamFit(player, group({ mode, style, minRank: 0, maxRank: 0, members: [] }));
      assert.ok(fit.score >= 0 && fit.score <= 100);
      assert.ok(fit.reasons.length >= 3);
    }
  }
});
