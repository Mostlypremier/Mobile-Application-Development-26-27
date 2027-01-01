import { api } from '../api.js';
import { html, icon } from '../html.js';
import { CONTACT } from '../state.js';
import { field, openSheet } from '../ui.js';

const emptyTeam = html`
  <div class="roster" aria-hidden="true">
    ${['tank', 'damage', 'damage', 'support', 'support'].map((r) => html`<span class="slot open ${r}">${icon(r)}</span>`)}
  </div>`;

export const welcome = {
  title: 'Sign in', open: true,
  render: () => html`
    <div class="welcome">
      ${emptyTeam}
      <div class="stack">
        <h1>Fill the empty slots</h1>
        <p>Find Overwatch players who match your role, rank and the way you like to play.</p>
      </div>
      <form class="stack" data-form="login">
        ${field('username', 'Username', html`<input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>`)}
        ${field('password', 'Password', html`<input id="password" name="password" type="password" autocomplete="current-password" required>`)}
        <button class="btn primary block" type="submit">Sign in</button>
      </form>
      <div class="stack">
        <a class="btn block" href="#/register">Create an account</a>
        <p class="small muted">An unofficial fan project. Not made or endorsed by Blizzard Entertainment.</p>
      </div>
    </div>`,
};

export const register = {
  title: 'Create an account', open: true,
  render: () => html`
    <form class="stack" data-form="register" novalidate>
      <a class="back" href="#/welcome">${icon('back')}Sign in</a>
      <h1>Create an account</h1>
      ${field('username', 'Username', html`<input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="20" aria-describedby="username-hint">`, 'Everyone can see this. Letters, numbers and underscores.')}
      ${field('battletag', 'BattleTag', html`<input id="battletag" name="battletag" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Name#1234" aria-describedby="battletag-hint">`, 'Only friends and people in your groups can see this.')}
      ${field('password', 'Password', html`<input id="password" name="password" type="password" autocomplete="new-password" aria-describedby="password-hint">`, 'At least 10 characters. Do not reuse your Battle.net password.')}
      <div class="check"><input type="checkbox" id="agreed" name="agreed"><label for="agreed">I am 13 or over and have read the <a href="#/privacy" data-action="read-privacy">privacy notice</a></label></div>
      <button class="btn primary block" type="submit">Create account</button>
    </form>`,
};

const privacyText = () => html`
      <p>GroupUp is a student project that helps Overwatch players find a team. This is what it keeps and why.</p>
      <h2>What is stored</h2>
      <p>Your username, BattleTag, profile answers, profile picture, friends, groups, chat messages, thank-yous, blocks and reports. Your password is stored scrambled so that nobody can read it.</p>
      <h2>Who can see it</h2>
      <p>Signed-in players can see your profile. Your BattleTag is only shown to friends and, unless you turn it off, to people in a group with you. Chat is only shown to the group.</p>
      <h2>What is not collected</h2>
      <p>No location, contacts, adverts or tracking. Location data hidden inside JPEG photos is removed.</p>
      <h2>Your choices</h2>
      <p>You can download your data or delete your account at any time in Settings. Deleting removes everything above straight away, except that reports you made are kept without your name.</p>
      <h2>Questions</h2>
      <p>Write to ${CONTACT}. In the UK you can also complain to the Information Commissioner's Office.</p>`;

export const privacy = {
  title: 'Privacy notice', open: true,
  render: () => html`
    <article class="stack">
      <div><button class="btn" data-action="go-back">${icon('back')}Back</button></div>
      <h1>Privacy notice</h1>
      ${privacyText()}
    </article>`,
};

export const actions = {
  'go-back': () => history.back(),
  // Opens over the sign-up form, so the answers already typed are kept.
  'read-privacy': () => openSheet('Privacy notice', privacyText()),
};

export const forms = {
  async login(data, { signedIn }) {
    const { user } = await api.post('/api/auth/login', Object.fromEntries(data));
    await signedIn(user);
  },
  async register(data, { signedIn }) {
    const { user } = await api.post('/api/auth/register', { ...Object.fromEntries(data), agreed: data.has('agreed') });
    await signedIn(user, 'edit/new');
  },
};
