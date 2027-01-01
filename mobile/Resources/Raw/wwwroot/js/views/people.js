import { api } from '../api.js';
import { html, icon } from '../html.js';
import { roleName, state } from '../state.js';
import { avatar, closeSheet, confirmSheet, loadPictures, openSheet, playerRow, toast } from '../ui.js';

const roles = (p) => p.roles.map(roleName).join(', ');

export const friends = {
  title: 'Friends', tab: 'friends', every: 15_000,
  load: () => api.get('/api/friends'),
  render: ({ friends: list, received, sent }) => html`
    <div class="stack-lg">
      <h1>Friends</h1>
      <form class="say" data-form="find-player" role="search">
        <label class="sr" for="q">Search by username</label><input id="q" name="q" autocapitalize="none" autocomplete="off" placeholder="Search by username">
        <button class="btn primary icon-only" type="submit">${icon('find')}<span class="sr">Search</span></button></form>
      <div id="results" class="stack" aria-live="polite"></div>
      ${received.length > 0 && html`<section class="panel stack"><h2>Friend requests</h2>
        <ul class="rows">${received.map((p) => playerRow(p, { detail: roles(p), action: html`
          <button class="btn primary" data-action="add-friend" data-id="${p.id}">Accept<span class="sr"> ${p.username}</span></button>
          <button class="btn icon-only" data-action="drop-friend" data-id="${p.id}">${icon('close')}<span class="sr">Decline ${p.username}</span></button>` }))}</ul></section>`}
      <section class="panel stack"><h2>Your friends</h2>
        ${list.length ? html`<ul class="rows">${list.map((p) => playerRow(p, { detail: `${p.battletag} · ${roles(p)}`, action: html`
            <button class="btn icon-only" data-action="copy-tag" data-tag="${p.battletag}">${icon('copy')}<span class="sr">Copy BattleTag for ${p.username}</span></button>` }))}</ul>`
          : html`<p class="muted">Search for someone you play with, or add people from a group.</p>`}
      </section>
      ${sent.length > 0 && html`<section class="panel stack"><h2>Waiting for a reply</h2>
        <ul class="rows">${sent.map((p) => playerRow(p, { action: html`<button class="btn" data-action="drop-friend" data-id="${p.id}">Cancel<span class="sr"> request to ${p.username}</span></button>` }))}</ul></section>`}
    </div>`,
};

// ---------- a player's profile (also used for your own) ----------
export const profileBody = (p) => {
  const { RANKS, PLATFORMS, REGIONS, STYLES, KUDOS } = state.config;
  const kudos = Object.entries(p.kudos);
  return html`
    <div class="row who-am-i">${avatar(p, 'large')}
      <div class="grow stack"><h1>${p.username}</h1>
        ${p.battletag
          ? html`<div><button class="btn" data-action="copy-tag" data-tag="${p.battletag}">${icon('copy')}<span><span class="sr">Copy BattleTag </span>${p.battletag}</span></button></div>`
          : html`<p class="small muted">BattleTag hidden. You can see it once you are friends${p.friendStatus === 'self' ? '' : ' or, if they allow it, in a group together'}.</p>`}
      </div></div>
    ${p.bio && html`<p>${p.bio}</p>`}
    <div class="wrap"><span class="tag">${PLATFORMS[p.platform]}</span><span class="tag">${REGIONS[p.region]}</span><span class="tag">${STYLES[p.style]}</span><span class="tag">${p.mic ? 'Uses a mic' : 'No mic'}</span></div>
    <section class="panel stack"><h2>Roles</h2>
      <ul class="rows">
        ${p.roles.map((r) => html`<li class="row"><span class="role ${r} grow">${icon(r)}${roleName(r)}</span><span>${RANKS[p.ranks[r] ?? 0]}</span></li>`)}
        <li class="row"><span class="role flex grow">${icon('flex')}Open queue</span><span>${RANKS[p.ranks.open ?? 0]}</span></li>
      </ul></section>
    <section class="panel stack"><h2>Thanks from team mates</h2>
      ${kudos.length ? html`<ul class="rows">${kudos.map(([kind, n]) => html`<li class="row"><span class="grow">${KUDOS[kind]}</span><strong>${n}</strong></li>`)}</ul>`
        : html`<p class="muted">None yet. Players can thank each other when a group finishes.</p>`}</section>`;
};

const friendButton = (p) => ({
  none: html`<button class="btn primary" data-action="add-friend" data-id="${p.id}">Add friend</button>`,
  sent: html`<button class="btn" data-action="drop-friend" data-id="${p.id}">Cancel request</button>`,
  received: html`<button class="btn primary" data-action="add-friend" data-id="${p.id}">Accept request</button>`,
  friends: html`<button class="btn" data-action="unfriend" data-id="${p.id}" data-name="${p.username}">Remove friend</button>`,
}[p.friendStatus]);

export const player = {
  title: 'Player', tab: 'friends',
  load: (id) => api.get(`/api/users/${id}`),
  render: (p) => html`
    <div class="stack">
      <div><button class="btn" data-action="go-back">${icon('back')}Back</button></div>
      ${profileBody(p)}
      ${p.friendStatus !== 'self' && html`
        <div class="wrap">${friendButton(p)}<button class="btn" data-action="invite-player" data-id="${p.id}" data-name="${p.username}">Invite to group</button></div>
        <div class="wrap"><button class="btn danger" data-action="block" data-id="${p.id}" data-name="${p.username}">Block</button>
          <button class="btn danger" data-action="report" data-id="${p.id}" data-name="${p.username}">Report</button></div>`}
    </div>`,
};

export const actions = {
  'add-friend': async ({ id }, { reload }) => {
    const p = await api.post('/api/friends', { userId: Number(id) });
    closeSheet();
    await reload();
    toast(p.friendStatus === 'friends' ? `You and ${p.username} are friends` : `Request sent to ${p.username}`);
  },
  'drop-friend': async ({ id }, { reload }) => { await api.delete(`/api/friends/${id}`); await reload(); },
  unfriend: async ({ id, name }, { reload }) => {
    if (!(await confirmSheet(`Remove ${name}?`, 'You will stop seeing each other\'s BattleTags.', 'Remove friend'))) return;
    await api.delete(`/api/friends/${id}`);
    await reload();
  },
  'invite-player': async ({ id, name }) => {
    const groups = (await api.get('/api/groups/mine')).groups.filter((g) => !g.finished && g.members.length < g.capacity);
    openSheet(`Invite ${name}`, groups.length
      ? html`<ul class="stack">${groups.map((g) => html`<li><button class="btn block" data-action="send-invite" data-group="${g.id}" data-id="${id}" data-name="${name}">${g.title}</button></li>`)}</ul>`
      : html`<p>You need a group with a free place first.</p><a class="btn primary" href="#/new">Post a group</a>`);
  },
  block: async ({ id, name }, { go }) => {
    if (!(await confirmSheet(`Block ${name}?`, 'You will not see each other or each other\'s groups. They are not told. You can undo this in Settings.', `Block ${name}`))) return;
    await api.put(`/api/blocks/${id}`);
    toast(`Blocked ${name}`);
    go('friends');
  },
  report: ({ id, name }) => openSheet(`Report ${name}`, html`
    <form class="stack" data-form="report"><input type="hidden" name="userId" value="${id}">
      <div class="field"><label for="reason">What happened?</label><textarea id="reason" name="reason" maxlength="500"></textarea></div>
      <button class="btn primary" type="submit">Send report</button></form>`),
};

export const forms = {
  async 'find-player'(form) {
    const q = form.get('q').trim();
    if (q.length < 2) throw new Error('Type at least 2 letters');
    const found = await api.get(`/api/users?q=${encodeURIComponent(q)}`);
    const box = document.getElementById('results');
    box.innerHTML = found.length
      ? html`<div class="panel stack"><h2>Players</h2><ul class="rows">${found.map((p) => playerRow(p, { detail: roles(p), action: p.friendStatus === 'friends' ? html`<span class="tag">Friend</span>` : friendButton(p) }))}</ul></div>`
      : html`<p class="panel">No players found starting with “${q}”.</p>`;
    loadPictures(box);
  },
  async report(form) {
    await api.post('/api/reports', { userId: Number(form.get('userId')), reason: form.get('reason') });
    closeSheet();
    toast('Report sent. Thank you.');
  },
};
