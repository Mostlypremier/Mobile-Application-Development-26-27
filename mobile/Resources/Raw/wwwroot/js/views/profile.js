import { api, chooseAvatar, saveFile } from '../api.js';
import { html, icon } from '../html.js';
import { roleName, state } from '../state.js';
import { avatar, field, loadPictures, openSheet, options, picks, toast } from '../ui.js';
import { profileBody } from './people.js';

export const mine = {
  title: 'Profile', tab: 'profile',
  load: async () => (state.me = await api.get('/api/me')),
  render: (me) => html`
    <div class="stack">${profileBody(me)}
      <div class="wrap"><a class="btn primary" href="#/edit">Edit profile</a><a class="btn" href="#/settings">${icon('settings')}Settings</a></div></div>`,
};

const ROLES = { tank: 'Tank', damage: 'Damage', support: 'Support' };

export const edit = {
  title: 'Edit profile', tab: 'profile',
  load: async (param) => ({ me: (state.me = await api.get('/api/me')), isNew: param === 'new' }),
  render({ me, isNew }) {
    const { RANKS, PLATFORMS, REGIONS, STYLES } = state.config;
    const rank = (key, label) => html`<div data-rank="${key}">${field(`rank-${key}`, label, html`<select id="rank-${key}" name="rank-${key}">${options(RANKS, me.ranks[key] ?? 0)}</select>`)}</div>`;
    return html`
      <form class="stack-lg" data-form="profile" novalidate>
        <div class="stack">
          ${!isNew && html`<a class="back" href="#/profile">${icon('back')}Profile</a>`}
          <h1>${isNew ? 'How do you play?' : 'Edit profile'}</h1>
          ${isNew && html`<p>This is what we use to find groups that fit you. You can change it later.</p>`}
        </div>
        <div class="row who-am-i">${avatar(me, 'large')}<div class="grow wrap">
          <button class="btn" type="button" data-action="change-picture">${me.avatar ? 'Change picture' : 'Add a picture'}</button>
          ${me.avatar && html`<button class="btn" type="button" data-action="remove-picture">Remove</button>`}</div></div>
        <div id="roles-box">${picks('checkbox', 'roles', 'Roles you play', ROLES, me.roles)}</div>
        <div class="two">${Object.keys(ROLES).map((r) => rank(r, `${roleName(r)} rank`))}${rank('open', 'Open queue rank')}</div>
        ${picks('radio', 'style', 'Playstyle', STYLES, [me.style])}
        ${picks('radio', 'platform', 'Platform', PLATFORMS, [me.platform])}
        ${picks('radio', 'region', 'Region', REGIONS, [me.region])}
        <label class="check"><input type="checkbox" name="mic" ${me.mic ? html`checked` : ''}><span>I use a mic</span></label>
        ${field('battletag', 'BattleTag', html`<input id="battletag" name="battletag" value="${me.battletag}" autocapitalize="none" autocomplete="off" spellcheck="false">`)}
        ${picks('radio', 'battletagVisibility', 'Who can see your BattleTag', { groups: 'Friends and groups', friends: 'Friends only' }, [me.battletagVisibility])}
        ${field('bio', 'About you (optional)', html`<textarea id="bio" name="bio" maxlength="160">${me.bio}</textarea>`)}
        <button class="btn primary block" type="submit">${isNew ? 'Find groups' : 'Save'}</button>
      </form>`;
  },
  ready(root) {
    const update = () => {
      for (const box of root.querySelectorAll('[name=roles]')) root.querySelector(`[data-rank=${box.value}]`).hidden = !box.checked;
    };
    root.querySelector('#roles-box').addEventListener('change', update);
    update();
  },
};

export const settings = {
  title: 'Settings', tab: 'profile',
  load: () => api.get('/api/blocks'),
  render: (blocked) => html`
    <div class="stack-lg">
      <div><a class="back" href="#/profile">${icon('back')}Profile</a><h1>Settings</h1></div>
      <section class="panel stack"><h2>Your data</h2>
        <button class="btn" data-action="export">Download your data</button>
        <a class="btn" href="#/privacy">Read the privacy notice</a></section>
      <section class="panel stack"><h2>Blocked players</h2>
        ${blocked.length ? html`<ul class="rows">${blocked.map((p) => html`<li class="row">${avatar(p)}<strong class="grow">${p.username}</strong>
            <button class="btn" data-action="unblock" data-id="${p.id}">Unblock<span class="sr"> ${p.username}</span></button></li>`)}</ul>`
          : html`<p class="muted">You have not blocked anyone.</p>`}</section>
      <section class="panel stack"><h2>Account</h2>
        <button class="btn" data-action="sign-out">Sign out</button>
        <button class="btn danger" data-action="delete-account">Delete account</button></section>
      <p class="small muted">GroupUp is an unofficial fan project. It is not made or endorsed by Blizzard Entertainment. Overwatch and BattleTag are their trademarks.</p>
    </div>`,
};

/** Changes only the picture, so answers typed but not saved yet stay put. */
function showPicture(me) {
  state.me = me;
  const old = document.querySelector('form .avatar');
  old.outerHTML = avatar(me, 'large');
  document.querySelector('[data-action=change-picture]').textContent = me.avatar ? 'Change picture' : 'Add a picture';
  const remove = document.querySelector('[data-action=remove-picture]');
  if (me.avatar && !remove) document.querySelector('[data-action=change-picture]').insertAdjacentHTML('afterend', '<button class="btn" type="button" data-action="remove-picture">Remove</button>');
  if (!me.avatar) remove?.remove();
}

export const actions = {
  'change-picture': async () => {
    const me = await chooseAvatar();
    if (!me) return;
    showPicture(me);
    loadPictures(document.querySelector('form'));
    toast('Picture saved');
  },
  'remove-picture': async () => { showPicture(await api.delete('/api/me/avatar')); toast('Picture removed'); },
  export: async () => saveFile('groupup-data.json', JSON.stringify(await api.get('/api/me/export'), null, 2)),
  unblock: async ({ id }, { reload }) => { await api.delete(`/api/blocks/${id}`); await reload(); },
  'sign-out': async (_, { signedOut }) => { await api.post('/api/auth/logout'); signedOut(); },
  'delete-account': () => openSheet('Delete your account?', html`
    <p>This removes your profile, messages and friends for good. Any groups you lead pass to someone else.</p>
    <form class="stack" data-form="delete-account">
      ${field('password', 'Your password', html`<input id="password" name="password" type="password" autocomplete="current-password">`)}
      <button class="btn danger" type="submit">Delete account</button></form>`),
};

export const forms = {
  async profile(data, { go }) {
    const fields = Object.fromEntries(['style', 'platform', 'region', 'battletag', 'battletagVisibility', 'bio'].map((k) => [k, data.get(k)]));
    state.me = await api.patch('/api/me', {
      ...fields, mic: data.has('mic'), roles: data.getAll('roles'),
      ranks: Object.fromEntries(['tank', 'damage', 'support', 'open'].map((k) => [k, Number(data.get(`rank-${k}`))])),
    });
    const isNew = location.hash.endsWith('/new');
    go(isNew ? 'find' : 'profile');
    if (!isNew) toast('Profile saved');
  },
  async 'delete-account'(data, { signedOut }) {
    await api.delete('/api/me', { password: data.get('password') });
    signedOut();
    toast('Your account has been deleted');
  },
};
