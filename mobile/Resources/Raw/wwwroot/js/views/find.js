import { api } from '../api.js';
import { html, icon } from '../html.js';
import { isFlex, isRanked, modeName, state } from '../state.js';
import { field, groupCard, options, picks } from '../ui.js';

const filter = (key, label, map) => html`
  <label class="sr" for="filter-${key}">${label}</label>
  <select id="filter-${key}" data-change="filter" name="${key}">${options({ '': `${label}: any`, ...map }, state.filters[key])}</select>`;
const modes = () => Object.fromEntries(Object.keys(state.config.MODES).map((id) => [id, modeName(id)]));

export const list = {
  title: 'Find a group', tab: 'find', every: 15_000,
  load() {
    const query = new URLSearchParams(Object.entries(state.filters).filter(([, v]) => v));
    return api.get(`/api/groups?${query}`);
  },
  render(groups) {
    const filtered = Object.values(state.filters).some(Boolean);
    return html`
      <div class="stack">
        <div class="head"><h1>Find a group</h1><a class="btn primary" href="#/new">${icon('plus')}Post</a></div>
        <div class="filters" role="group" aria-label="Filters">
          ${filter('role', 'Role', { tank: 'Tank', damage: 'Damage', support: 'Support' })}
          ${filter('mode', 'Mode', modes())}
          ${filter('style', 'Playstyle', state.config.STYLES)}
          ${filter('region', 'Region', state.config.REGIONS)}
        </div>
        ${groups.length
          ? html`<p class="small muted">${groups.length} open on ${state.config.PLATFORMS[state.me.platform]}, best fit first</p>
              <ul class="stack">${groups.map((g) => html`<li>${groupCard(g)}</li>`)}</ul>`
          : html`<div class="panel empty">
              <h2>${filtered ? 'Nothing matches those filters' : 'No open groups right now'}</h2>
              <p>${filtered ? 'Try clearing them, or post the group you are looking for.' : 'Post the first one and other players can join you.'}</p>
              ${filtered ? html`<button class="btn" data-action="clear-filters">Clear filters</button>` : html`<a class="btn" href="#/new">Post a group</a>`}
            </div>`}
      </div>`;
  },
};

const ranks = (any) => ({ ...state.config.RANKS, 0: any });

export const create = {
  title: 'Post a group', tab: 'find',
  render() {
    const { me, config } = state;
    return html`
      <form class="stack-lg" data-form="create" novalidate>
        <div><a class="back" href="#/find">${icon('back')}Find</a><h1>Post a group</h1></div>
        ${field('title', 'Title', html`<input id="title" name="title" maxlength="60" placeholder="Relaxed climb tonight">`)}
        ${field('mode', 'Mode', html`<select id="mode" name="mode" data-change="mode">${options(modes(), 'comp5')}</select>`)}
        <div data-for="roles">${picks('radio', 'role', 'Your role', { tank: 'Tank', damage: 'Damage', support: 'Support' }, [me.roles[0]])}</div>
        <div class="two" data-for="ranked">
          ${field('minRank', 'Lowest rank', html`<select id="minRank" name="minRank">${options(ranks('Any'), 0)}</select>`)}
          ${field('maxRank', 'Highest rank', html`<select id="maxRank" name="maxRank">${options(ranks('Any'), 0)}</select>`)}
        </div>
        ${picks('radio', 'style', 'Playstyle', config.STYLES, [me.style])}
        ${picks('radio', 'region', 'Region', config.REGIONS, [me.region])}
        ${field('note', 'Note (optional)', html`<textarea id="note" name="note" maxlength="280" placeholder="How long you are playing, what you want to practise"></textarea>`)}
        <div>
          <label class="check"><input type="checkbox" name="micRequired"><span>Mic needed</span></label>
          <label class="check"><input type="checkbox" name="inviteOnly"><span>Invite only<br><span class="small muted">Hidden from Find. Only players you invite can join.</span></span></label>
        </div>
        <button class="btn primary block" type="submit">Post group</button>
      </form>`;
  },
  ready: (root) => changes.mode(root.querySelector('#mode')),
};

export const actions = {
  'clear-filters': (_, { go }) => { for (const key of Object.keys(state.filters)) state.filters[key] = ''; go('find'); },
};

export const changes = {
  filter(select, { reload }) {
    state.filters[select.name] = select.value;
    reload().then(() => document.getElementById(select.id)?.focus({ preventScroll: true }));
  },
  // Only ask for what the chosen mode uses.
  mode(select) {
    const form = select.form;
    form.querySelector('[data-for=roles]').hidden = isFlex(select.value);
    form.querySelector('[data-for=ranked]').hidden = !isRanked(select.value);
  },
};

export const forms = {
  async create(data, { go }) {
    const group = await api.post('/api/groups', {
      ...Object.fromEntries(data),
      minRank: Number(data.get('minRank')), maxRank: Number(data.get('maxRank')),
      micRequired: data.has('micRequired'), inviteOnly: data.has('inviteOnly'),
    });
    go(`group/${group.id}`);
  },
};
