import { api, copyText } from '../api.js';
import { html, icon } from '../html.js';
import { ago, isFlex, modeName, rankRange, roleName, state } from '../state.js';
import { avatar, closeSheet, confirmSheet, face, groupCard, keepFocus, loadPictures, openSheet, openText, playerRow, reasonList, slotsOf, toast } from '../ui.js';

export const mine = {
  title: 'Your groups', tab: 'groups', every: 10_000,
  load: () => api.get('/api/groups/mine'),
  render({ groups, invites }) {
    const active = groups.filter((g) => !g.finished);
    const past = groups.filter((g) => g.finished);
    return html`
      <div class="stack-lg">
        <h1>Your groups</h1>
        ${invites.length > 0 && html`
          <section class="stack"><h2>Invites</h2>
            <ul class="stack">${invites.map((i) => html`
              <li class="panel stack">
                <p class="row">${avatar(i.from)}<span class="grow"><strong>${i.from.username}</strong> invited you to <strong>${i.group.title}</strong><br>
                  <span class="small muted">${modeName(i.group.mode)} · ${rankRange(i.group)}</span></span></p>
                <div class="wrap"><a class="btn primary" href="#/group/${i.group.id}">See group</a>
                  <button class="btn" data-action="decline-invite" data-id="${i.id}">Decline</button></div>
              </li>`)}</ul></section>`}
        <section class="stack">
          ${active.length ? html`<h2>Playing now</h2><ul class="stack">${active.map((g) => html`<li>${groupCard(g, { showFit: false })}</li>`)}</ul>`
            : html`<div class="panel empty"><h2>You are not in a group</h2><p>Groups you join or post show up here.</p><a class="btn" href="#/find">Find a group</a></div>`}
        </section>
        ${past.length > 0 && html`<section class="stack"><h2>Finished</h2><p class="small muted">Open one to thank the people you played with.</p>
          <ul class="stack">${past.map((g) => html`<li>${groupCard(g, { showFit: false })}</li>`)}</ul></section>`}
      </div>`;
  },
};

// ---------- one group ----------
const teamList = (g) => {
  const leader = g.leaderId === state.me.id;
  const slots = slotsOf(g);
  const open = slots.filter((s) => !s.member);
  return html`
    <ul class="rows">${slots.filter((s) => s.member).map(({ role, member }) => {
      const tag = g.battletags?.[member.id];
      const rank = state.config.RANKS[member.rank];
      return html`
        <li class="stack">
          <div class="row">
            <span class="slot ${role}">${face(member)}</span>
            <div class="grow">
              <a href="#/player/${member.id}"><strong>${member.username}</strong></a>${member.id === g.leaderId ? html` <span class="tag">Leader</span>` : ''}
              <p class="small muted">${rank}${g.isMember && !tag ? ' · BattleTag for friends only' : ''}</p>
            </div>
            <span class="role ${role}">${icon(role)}${roleName(role)}</span>
          </div>
          ${member.id !== state.me.id && !g.finished && (tag || leader) && html`
            <div class="wrap">
              ${tag && html`<button class="btn" data-action="copy-tag" data-tag="${tag}">${icon('copy')}<span><span class="sr">Copy BattleTag </span>${tag}</span></button>`}
              ${leader && html`<button class="btn danger" data-action="remove-member" data-id="${member.id}" data-name="${member.username}">Remove<span class="sr"> ${member.username}</span></button>`}
            </div>`}
          ${member.id !== state.me.id && g.finished && g.isMember && html`
            <fieldset><legend class="small">Thank ${member.username}</legend><div class="wrap">
              ${Object.entries(state.config.KUDOS).map(([kind, label]) => html`
                <button class="btn ${g.myKudos[member.id] === kind ? 'primary' : ''}" aria-pressed="${g.myKudos[member.id] === kind}" data-action="kudos" data-id="${member.id}" data-kind="${kind}">${label}</button>`)}
            </div></fieldset>`}
        </li>`;
    })}</ul>
    ${open.length > 0 && !g.finished && html`
      <div class="roster" aria-hidden="true">${open.map(({ role }) => html`<span class="slot open ${role}">${icon(role)}</span>`)}</div>
      <p class="small muted">Open: ${openText(g)}</p>`}`;
};

const joinButtons = (g) => {
  if (g.fit.reasons[0]?.text === 'Different platform to you') return html`<p>This group plays on ${state.config.PLATFORMS[g.platform]}. Your profile says ${state.config.PLATFORMS[state.me.platform]}.</p>`;
  const open = Object.keys(g.open).filter((r) => g.open[r] > 0).sort((a, b) => (b === g.fit.role) - (a === g.fit.role));
  if (!open.length) return html`<p>This group is full.</p>`;
  return html`<div class="wrap">${open.map((r, i) => html`
    <button class="btn ${i === 0 ? 'primary' : ''}" data-action="join" data-role="${r}">${icon(r)}${isFlex(g.mode) ? 'Join group' : `Join as ${roleName(r)}`}</button>`)}</div>`;
};

const message = (m) => html`<li class="${m.userId === state.me.id ? 'mine' : ''}"><span class="who">${m.userId === state.me.id ? 'You' : m.username}</span>${m.text}</li>`;

const top = (g) => html`
  <section class="panel stack">
    <div class="head"><h2>Team</h2><span class="tag ${g.members.length < g.capacity && !g.finished ? 'signal' : ''}">${g.members.length} of ${g.capacity}</span></div>
    ${teamList(g)}
    ${g.invitedPlayers?.length > 0 && html`<p class="small muted">Invited: ${g.invitedPlayers.map((p) => p.username).join(', ')}</p>`}
    ${g.isMember && !g.finished && g.members.length < g.capacity && html`<button class="btn block" data-action="open-invite">${icon('plus')}Invite players</button>`}
  </section>`;

const endButtons = (g) => html`
  ${g.leaderId === state.me.id && html`<button class="btn" data-action="finish-group">Finish session</button>`}
  <button class="btn danger" data-action="leave-group">Leave group</button>`;

export const detail = {
  title: 'Group', tab: 'groups', every: 4000,
  async load(id) {
    const group = await api.get(`/api/groups/${id}`);
    return { group, messages: group.isMember ? await api.get(`/api/groups/${id}/messages`) : [] };
  },
  render({ group: g, messages }) {
    const { STYLES, REGIONS, PLATFORMS } = state.config;
    return html`
      <div class="stack">
        <a class="back" href="#/${g.isMember ? 'groups' : 'find'}">${icon('back')}${g.isMember ? 'Your groups' : 'Find'}</a>
        <h1>${g.title}</h1>
        <p class="muted">${modeName(g.mode)} · ${rankRange(g)}<br>${STYLES[g.style]} · ${REGIONS[g.region]} · ${PLATFORMS[g.platform]}${g.micRequired ? ' · Mic needed' : ''} · ${ago(g.createdAt)}</p>
        ${g.note && html`<p>${g.note}</p>`}
        ${g.finished && html`<p class="panel"><strong>This group has finished.</strong> Good games! Let people know what they did well.</p>`}
        ${!g.isMember && html`<section class="panel stack">
          <div class="head"><h2>${g.fit.score}% fit</h2>${g.invited ? html`<span class="tag signal">You are invited</span>` : ''}</div>
          ${reasonList(g.fit.reasons)}${joinButtons(g)}</section>`}
        <div id="team">${top(g)}</div>
        ${g.isMember && html`
          <section class="panel stack">
            <h2>Chat</h2>
            <ol class="chat" id="chat" tabindex="0" role="log" aria-label="Group chat">${messages.map(message)}</ol>
            <p class="muted small" id="chat-empty" ${messages.length ? html`hidden` : ''}>No messages yet. Say when you are ready to queue.</p>
            ${!g.finished && html`<form class="say" data-form="say">
              <label class="sr" for="text">Message</label><input id="text" name="text" maxlength="300" autocomplete="off" placeholder="Message the group">
              <button class="btn primary icon-only" type="submit">${icon('send')}<span class="sr">Send</span></button></form>`}
          </section>
          ${!g.finished && html`<div class="wrap" id="end-buttons">${endButtons(g)}</div>`}`}
      </div>`;
  },
  ready(root) { const chat = root.querySelector('#chat'); if (chat) chat.scrollTop = chat.scrollHeight; },

  // Updates the team and adds new messages without touching a half-typed one.
  async refresh(root, visit, isCurrent) {
    const { group: old, messages } = visit.data;
    const group = await api.get(`/api/groups/${old.id}`).catch((error) => { if (error.status === 404) return null; throw error; });
    if (!isCurrent()) return;
    if (!group || group.isMember !== old.isMember || group.finished !== old.finished) {
      if (!group) {
        toast(old.isMember ? 'You are no longer in that group' : 'That group is no longer available');
        location.hash = '#/groups';
        return;
      }
      const data = await detail.load(old.id);
      if (!isCurrent()) return;
      visit.data = data;
      redraw(root, visit);
      return;
    }
    if (JSON.stringify(group) !== JSON.stringify(old)) {
      visit.data.group = group;
      if (!group.isMember) return redraw(root, visit);
      const team = root.querySelector('#team');
      keepFocus(team, () => { team.innerHTML = top(group); });
      loadPictures(team);
      // The new leader needs the leader's buttons.
      const buttons = root.querySelector('#end-buttons');
      if (group.leaderId !== old.leaderId && buttons) keepFocus(buttons, () => { buttons.innerHTML = endButtons(group); });
    }
    if (group.isMember) {
      const fresh = await api.get(`/api/groups/${old.id}/messages?after=${messages.at(-1)?.id ?? 0}`);
      if (isCurrent()) addMessages(root, visit.data, fresh);
    }
  },
};

function redraw(root, visit) {
  root.innerHTML = detail.render(visit.data);
  loadPictures(root);
  detail.ready(root);
}
function addMessages(root, data, fresh) {
  const known = new Set(data.messages.map((m) => m.id));
  const added = fresh.filter((m) => !known.has(m.id));
  const chat = root.querySelector('#chat');
  if (!added.length || !chat) return;
  const atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
  data.messages.push(...added);
  chat.insertAdjacentHTML('beforeend', added.map(message).join(''));
  root.querySelector('#chat-empty').hidden = true;
  if (atEnd || added.some((m) => m.userId === state.me.id)) chat.scrollTop = chat.scrollHeight;
}

// ---------- inviting ----------
function inviteList(group, players) {
  const invited = new Set(group.invitedPlayers.map((p) => p.id));
  const inGroup = new Set(group.members.map((m) => m.id));
  return players.filter((p) => !inGroup.has(p.id)).map((p) => {
    const wrongPlatform = p.platform !== group.platform;
    return playerRow(p, {
      detail: wrongPlatform ? `Plays on ${state.config.PLATFORMS[p.platform]}` : p.roles.map(roleName).join(', '),
      action: invited.has(p.id) ? html`<span class="tag">Invited</span>`
        : !wrongPlatform && html`<button class="btn" data-action="send-invite" data-group="${group.id}" data-id="${p.id}" data-name="${p.username}">Invite<span class="sr"> ${p.username}</span></button>`,
    });
  });
}

export const actions = {
  'decline-invite': async ({ id }, { reload }) => { await api.delete(`/api/invites/${id}`); await reload(); },
  join: async ({ role }, { data, reload }) => {
    await api.post(`/api/groups/${data.group.id}/join`, { role });
    await reload();
    toast('You are in. Say hi in the chat.');
  },
  'copy-tag': async ({ tag }) => { await copyText(tag); toast(`Copied ${tag}`); },
  'open-invite': async (_, { data }) => {
    const { friends } = await api.get('/api/friends');
    const rows = inviteList(data.group, friends);
    openSheet('Invite players', html`
      <form class="say" data-form="invite-search" role="search">
        <label class="sr" for="invite-q">Search by username</label><input id="invite-q" name="q" autocapitalize="none" autocomplete="off" placeholder="Search by username">
        <button class="btn icon-only" type="submit">${icon('find')}<span class="sr">Search</span></button></form>
      <h3 id="invite-title">Friends</h3>
      <ul class="rows" id="invite-results">${rows.length ? rows : html`<li class="muted">${friends.length ? 'All your friends are already in this group.' : 'You have no friends on GroupUp yet.'} Search for a player above.</li>`}</ul>`);
  },
  'send-invite': async ({ group, id, name }, { reload }) => {
    await api.post(`/api/groups/${group}/invites`, { userId: Number(id) });
    closeSheet();
    await reload();
    toast(`Invited ${name}`);
  },
  'remove-member': async ({ id, name }, { data, reload }) => {
    const groupId = data.group.id;
    if (!(await confirmSheet(`Remove ${name}?`, 'They can only come back if you invite them.', `Remove ${name}`))) return;
    await api.delete(`/api/groups/${groupId}/members/${id}`);
    await reload();
  },
  'leave-group': async (_, { data, go }) => {
    const alone = data.group.members.length === 1;
    const groupId = data.group.id;
    if (!(await confirmSheet('Leave this group?', alone ? 'You are the only one here, so the group will be deleted.' : 'Your place opens up for someone else.', 'Leave group'))) return;
    await api.post(`/api/groups/${groupId}/leave`);
    go('groups');
  },
  'finish-group': async (_, { data, reload }) => {
    const groupId = data.group.id;
    if (!(await confirmSheet('Finish this session?', 'The chat closes and everyone can thank each other. This cannot be undone.', 'Finish session'))) return;
    await api.post(`/api/groups/${groupId}/finish`);
    await reload();
  },
  kudos: async ({ id, kind }, { data, reload }) => {
    await api.post(`/api/groups/${data.group.id}/kudos`, { userId: Number(id), kind });
    await reload();
    toast('Thanks sent');
  },
};

export const forms = {
  async say(form, { data }, element) {
    const text = form.get('text').trim();
    if (!text) return;
    await api.post(`/api/groups/${data.group.id}/messages`, { text });
    element.reset();
    // Fetch rather than add only this message: someone else's may have arrived just before it.
    const fresh = await api.get(`/api/groups/${data.group.id}/messages?after=${data.messages.at(-1)?.id ?? 0}`).catch(() => []);
    if (!element.isConnected) return; // the player has moved on
    addMessages(document.getElementById('main'), data, fresh);
    element.querySelector('input').focus();
  },
  async 'invite-search'(form, { data }, element) {
    const q = form.get('q').trim();
    if (q.length < 2) throw new Error('Type at least 2 letters');
    const rows = inviteList(data.group, await api.get(`/api/users?q=${encodeURIComponent(q)}`));
    const sheet = element.closest('dialog');
    sheet.querySelector('#invite-title').textContent = 'Players';
    const results = sheet.querySelector('#invite-results');
    results.innerHTML = rows.length ? rows.join('') : html`<li class="muted">No players found with that name.</li>`;
    loadPictures(results);
  },
};
