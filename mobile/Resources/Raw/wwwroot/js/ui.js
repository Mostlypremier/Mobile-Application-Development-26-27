// Pieces used on more than one screen.
import { html, icon } from './html.js';
import { pictureUrl } from './api.js';
import { ago, modeName, rankRange, roleName, state } from './state.js';

const $ = (selector, root = document) => root.querySelector(selector);

// ---------- pictures ----------
export const face = (player) => (player.avatar
  ? html`<img data-picture="${player.avatar}" data-initials="${player.username.slice(0, 2)}" alt="">`
  : html`<span aria-hidden="true">${player.username.slice(0, 2)}</span>`);
export const avatar = (player, size = '') => html`<span class="avatar ${size}">${face(player)}</span>`;

/** Fills in <img data-picture> after the markup is on the page. */
export function loadPictures(root) {
  for (const img of root.querySelectorAll('img[data-picture]')) {
    const showInitials = () => img.replaceWith(img.dataset.initials);
    img.onerror = showInitials; // damaged or missing picture
    pictureUrl(img.dataset.picture).then((url) => { if (url) img.src = url; else showInitials(); });
  }
}

/** Redraws part of the page, then puts the focus back on the same control if it is still there. */
export function keepFocus(root, redraw) {
  const name = (el) => JSON.stringify([el.tagName, el.id, el.getAttribute('href'), { ...el.dataset }]);
  const focused = root.contains(document.activeElement) && document.activeElement !== root ? name(document.activeElement) : null;
  redraw();
  if (focused) [...root.querySelectorAll('a, button, input, select, textarea')].find((el) => name(el) === focused)?.focus({ preventScroll: true });
}

// ---------- groups ----------
/** One entry per place in the team: { role, member } with member null when open. */
export function slotsOf(group) {
  const list = [];
  for (const [role, size] of Object.entries(state.config.MODES[group.mode].slots)) {
    const here = group.members.filter((m) => m.role === role);
    for (let i = 0; i < size; i++) list.push({ role, member: here[i] ?? null });
  }
  return list;
}

/** "2 damage, 1 support", or an empty string when the team is full. */
export const openText = (group) => Object.entries(group.open)
  .filter(([, n]) => n > 0).map(([role, n]) => `${n} ${roleName(role).toLowerCase()}`).join(', ');

const rosterText = (group) =>
  `${group.members.length} of ${group.capacity} players. ${openText(group) ? `Open: ${openText(group)}` : 'Full'}`;

export const roster = (group) => html`
  <div class="roster" role="img" aria-label="${rosterText(group)}">
    ${slotsOf(group).map(({ role, member }) => (member
      ? html`<span class="slot ${role}">${face(member)}</span>`
      : html`<span class="slot open ${role}">${icon(role)}</span>`))}
  </div>`;

export const reasonList = (reasons) => html`
  <ul class="reasons">
    ${reasons.map((r) => html`<li class="${r.ok ? 'yes' : 'no'}">${icon(r.ok ? 'yes' : 'no')}<span>${r.text}</span></li>`)}
  </ul>`;

export function groupCard(group, { showFit = true } = {}) {
  const reasons = [...group.fit.reasons].sort((a, b) => a.ok - b.ok).slice(0, 2);
  const free = group.capacity - group.members.length;
  return html`
    <a class="card" href="#/group/${group.id}">
      <div class="top">
        <div>
          <h3>${group.title}</h3>
          <p class="small muted">${modeName(group.mode)} · ${rankRange(group)}</p>
        </div>
        ${showFit
          ? html`<p class="fit"><b>${group.fit.score}%</b><span>fit</span></p>`
          : html`<span class="tag ${free && !group.finished ? 'signal' : ''}">${group.finished ? 'Finished' : free ? `${free} open` : 'Full'}</span>`}
      </div>
      ${roster(group)}
      ${showFit && reasonList(reasons)}
      <p class="small muted">${state.config.STYLES[group.style]} · ${state.config.REGIONS[group.region]}${group.micRequired ? ' · Mic needed' : ''} · ${ago(group.createdAt)}</p>
    </a>`;
}

export const playerRow = (player, { detail, action } = {}) => html`
  <li class="row">
    ${avatar(player)}
    <div class="grow">
      <a href="#/player/${player.id}"><strong>${player.username}</strong></a>
      ${detail && html`<p class="small muted">${detail}</p>`}
    </div>
    ${action}
  </li>`;

// ---------- forms ----------
export const options = (map, selected) =>
  Object.entries(map).map(([value, label]) => html`<option value="${value}" ${String(value) === String(selected) ? html`selected` : ''}>${label}</option>`);

export const field = (name, label, control, hint) => html`
  <div class="field">
    <label for="${name}">${label}</label>
    ${hint && html`<p class="small muted" id="${name}-hint">${hint}</p>`}
    ${control}
  </div>`;

export const picks = (type, name, legend, items, chosen) => html`
  <fieldset id="${name}">
    <legend>${legend}</legend>
    <div class="picks">
      ${Object.entries(items).map(([value, label]) => html`
        <label class="pick"><input type="${type}" name="${name}" value="${value}" ${chosen.includes(value) ? html`checked` : ''}><span>${label}</span></label>`)}
    </div>
  </fieldset>`;

/** Shows the server's message beside the field it is about, and moves there. */
export function showError(form, error) {
  clearErrors(form);
  const target = error.field && form.querySelector(`#${error.field}, [name="${error.field}"]`);
  const note = Object.assign(document.createElement('p'), { className: 'error', id: 'form-error', textContent: error.message });
  note.setAttribute('role', 'alert');
  if (!target) return form.querySelector('[type=submit]').before(note);
  // Read out the error as well as any hint the field already has.
  target.dataset.hint ??= target.getAttribute('aria-describedby') ?? '';
  target.setAttribute('aria-describedby', `form-error ${target.dataset.hint}`.trim());
  if (target.tagName !== 'FIELDSET') target.setAttribute('aria-invalid', 'true');
  (target.closest('.field, .check') ?? target).append(note);
  return (target.tagName === 'FIELDSET' ? target.querySelector('input') : target).focus();
}
export function clearErrors(form) {
  form.querySelectorAll('.error').forEach((n) => n.remove());
  form.querySelectorAll('[data-hint]').forEach((n) => {
    if (n.dataset.hint) n.setAttribute('aria-describedby', n.dataset.hint);
    else n.removeAttribute('aria-describedby');
  });
  form.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid'));
}

// ---------- messages to the player ----------
let toastTimer;
export function toast(text) {
  const box = $('#toast');
  clearTimeout(toastTimer);
  box.textContent = text;
  toastTimer = setTimeout(() => { box.textContent = ''; }, 3500);
}

export const sheet = $('#sheet');
export function openSheet(title, content) {
  sheet.innerHTML = html`
    <div class="stack">
      <div class="head"><h2 id="sheet-title">${title}</h2>
        <button class="btn icon-only" data-action="close-sheet">${icon('close')}<span class="sr">Close</span></button></div>
      ${content}
    </div>`;
  loadPictures(sheet);
  if (!sheet.open) sheet.showModal();
}
/** A problem with a button in the open sheet. */
export function sheetError(text) {
  sheet.querySelector('.sheet-error')?.remove();
  const note = Object.assign(document.createElement('p'), { className: 'error sheet-error', textContent: text });
  note.setAttribute('role', 'alert');
  sheet.querySelector('.head').after(note);
}
export const closeSheet = () => sheet.open && sheet.close();

/** Asks before anything that cannot be undone. Resolves true or false. */
export function confirmSheet(title, text, label) {
  openSheet(title, html`<p>${text}</p>
    <button class="btn danger block" data-answer="yes">${label}</button>`);
  return new Promise((done) => {
    const finish = (answer) => { sheet.onclick = null; sheet.onclose = null; closeSheet(); done(answer); };
    sheet.onclick = (e) => { if (e.target.closest('[data-answer]')) finish(true); };
    sheet.onclose = () => finish(false);
  });
}
