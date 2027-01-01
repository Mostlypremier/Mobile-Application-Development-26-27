import { api, isNative } from './api.js';
import { html, icon } from './html.js';
import { state } from './state.js';
import { clearErrors, closeSheet, keepFocus, loadPictures, sheet, sheetError, showError, toast } from './ui.js';
import * as account from './views/account.js';
import * as find from './views/find.js';
import * as group from './views/group.js';
import * as people from './views/people.js';
import * as profile from './views/profile.js';

// A view is { title, load?, render, every?, refresh?, tab?, open? }:
//   load(param)      gets its data
//   render(data)     returns the markup
//   every            milliseconds between automatic updates
//   refresh(...)     updates part of the page; without it the page is redrawn
const views = {
  welcome: account.welcome, register: account.register, privacy: account.privacy,
  find: find.list, new: find.create,
  groups: group.mine, group: group.detail,
  friends: people.friends, player: people.player,
  profile: profile.mine, edit: profile.edit, settings: profile.settings,
};
const actions = { ...account.actions, ...find.actions, ...group.actions, ...people.actions, ...profile.actions };
const forms = { ...account.forms, ...find.forms, ...group.forms, ...people.forms, ...profile.forms };
const { changes } = find;

const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
let current = {};
let counts = { invites: 0, requests: 0 };

// ---------- navigation ----------
export const go = (path) => {
  if (location.hash === `#/${path}`) return show();
  location.hash = `#/${path}`;
  return undefined;
};

async function show({ quiet = false } = {}) {
  let [name, param] = location.hash.replace(/^#\//, '').split('/');
  if (!Object.hasOwn(views, name)) name = state.me ? 'find' : 'welcome';
  const view = views[name];
  if (!state.me && !view.open) return go('welcome');
  if (state.me && (name === 'welcome' || name === 'register')) return go('find');

  const visit = (current = quiet ? current : { name, param, view });
  // Each load gets a number, so a slow reply cannot overwrite a newer one.
  const turn = (visit.turn = (visit.turn ?? 0) + 1);
  const outdated = () => visit !== current || turn !== visit.turn;
  if (!quiet) {
    closeSheet();
    main.innerHTML = html`<p class="loading">Loading</p>`;
    drawTabs();
  }
  try {
    const data = await view.load?.(param);
    if (outdated()) return undefined; // the player has moved on
    visit.data = data;
    draw(quiet);
  } catch (error) {
    if (outdated()) return undefined;
    if (quiet) return void (state.me && toast(error.message));
    main.innerHTML = html`<div class="empty"><h1 tabindex="-1">That didn't load</h1><p>${error.message}</p>
      <button class="btn" data-action="retry">Try again</button><a href="#/find">Back to Find</a></div>`;
    main.querySelector('h1').focus();
  }
  return undefined;
}

function draw(quiet) {
  const { view, data } = current;
  const top = main.scrollTop;
  const fill = () => {
    main.innerHTML = view.render(data);
    loadPictures(main);
    view.ready?.(main, data);
  };
  if (quiet) keepFocus(main, fill);
  else fill();
  document.title = `${view.title} · GroupUp`;
  if (quiet) main.scrollTop = top;
  else {
    main.scrollTop = 0;
    // Tells screen readers that the page has changed.
    const heading = main.querySelector('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }
}

function drawTabs() {
  tabs.hidden = !state.me;
  const items = [['find', 'Find', 0], ['groups', 'Groups', counts.invites], ['friends', 'Friends', counts.requests], ['profile', 'Profile', 0]];
  tabs.innerHTML = html`<ul>${items.map(([id, label, count]) => html`
    <li><a href="#/${id}" ${(current.view?.tab ?? '') === id ? html`aria-current="page"` : ''}>${icon(id)}<span>${label}</span>
      ${count > 0 && html`<span class="count">${count}<span class="sr"> new</span></span>`}</a></li>`)}</ul>`;
}

// ---------- automatic updates ----------
const isTyping = () => main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);

async function update() {
  const visit = current;
  if (document.hidden || !state.me || !visit.view?.every || !visit.data) return;
  if (Date.now() - (visit.updated ?? 0) < visit.view.every) return;
  visit.updated = Date.now();
  const { turn } = visit;
  const isCurrent = () => visit === current && turn === visit.turn;
  try {
    if (visit.view.refresh) return void (await visit.view.refresh(main, visit, isCurrent));
    const data = await visit.view.load(visit.param);
    if (!isCurrent() || sheet.open || isTyping() || JSON.stringify(data) === JSON.stringify(visit.data)) return;
    visit.data = data;
    draw(true);
  } catch { /* try again next time */ }
}
async function updateCounts() {
  if (document.hidden || !state.me) return;
  try {
    const next = await api.get('/api/summary');
    if (JSON.stringify(next) !== JSON.stringify(counts)) { counts = next; drawTabs(); }
  } catch { /* try again next time */ }
}

// ---------- events ----------
const context = { go, get data() { return current.data; }, reload: () => Promise.all([show({ quiet: true }), updateCounts()]), signedIn, signedOut };

document.addEventListener('click', async (event) => {
  // A link to the page you are already on changes nothing in the address, so load it again here.
  const link = event.target.closest('a[href]');
  if (link && link.getAttribute('href') === location.hash) { event.preventDefault(); return show(); }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const name = button.dataset.action;
  if (name === 'skip') { event.preventDefault(); return main.focus(); }
  if (name === 'retry') return show();
  if (name === 'close-sheet') return closeSheet();
  if (button.disabled) return;
  if (button.matches('a')) event.preventDefault();
  button.disabled = true;
  // An open sheet covers the usual message, so problems in a sheet are shown inside it.
  try { await actions[name](button.dataset, context); } catch (error) { (sheet.open && sheet.contains(button) ? sheetError : toast)(error.message); } finally { button.disabled = false; }
});
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const button = form.querySelector('[type=submit]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  clearErrors(form);
  try { await forms[form.dataset.form](new FormData(form), context, form); } catch (error) { showError(form, error); } finally { if (button) button.disabled = false; }
});
document.addEventListener('change', (event) => changes[event.target.dataset.change]?.(event.target, context));
// Once a field is being corrected its error has done its job.
document.addEventListener('input', (event) => {
  if (event.target.getAttribute('aria-invalid')) clearErrors(event.target.form);
});
sheet.addEventListener('click', (event) => { if (event.target === sheet) closeSheet(); });
window.addEventListener('hashchange', () => show());
// The page shrinks when the keyboard opens. Keep the box being typed in on the screen.
window.addEventListener('resize', () => {
  if (document.activeElement?.matches('input, textarea')) document.activeElement.scrollIntoView({ block: 'nearest' });
});
document.addEventListener('visibilitychange', () => { update(); updateCounts(); });
window.addEventListener('signed-out', () => { if (state.me) { signedOut(); toast('Please sign in again'); } });

// The Android back button, passed on by MainPage.xaml.cs.
window.addEventListener('HybridWebViewMessageReceived', (event) => {
  if (event.detail?.message !== 'back') return;
  if (sheet.open) closeSheet();
  else if (!state.me ? current.name !== 'welcome' : current.name !== 'find') history.length > 1 ? history.back() : go('find');
  else window.HybridWebView.InvokeDotNet('CloseApp');
});

// ---------- start ----------
async function signedIn(user, next = 'find') {
  state.me = user;
  await updateCounts();
  go(next);
}
function signedOut() {
  state.me = null;
  counts = { invites: 0, requests: 0 };
  go('welcome');
}

async function start() {
  try {
    state.config ??= await api.get('/api/config');
    state.me = await api.get('/api/me').catch((error) => { if (error.status === 401) return null; throw error; });
  } catch (error) {
    main.innerHTML = html`<div class="empty"><h1>GroupUp is offline</h1><p>${error.message}</p><button class="btn primary" id="again">Try again</button></div>`;
    document.getElementById('again').onclick = start;
    return;
  }
  document.documentElement.classList.toggle('native', isNative());
  await updateCounts();
  show();
}
setInterval(update, 1000);
setInterval(updateCounts, 15_000);
start();
