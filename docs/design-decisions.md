# Design decisions

Why the app is built the way it is. Each entry names the choice, the alternative and the cost.

## Audience and need

Overwatch players who queue alone and want team mates who fill the missing roles, are near their rank and want the same kind of game. This is an assumption until you test it with real players (see `testing.md`).

## Technical choices

| Choice | Instead of | Why | Cost |
|---|---|---|---|
| JavaScript interface in a MAUI `HybridWebView` | XAML pages | Uses both technologies in the brief. The same interface runs in a browser, so it can be tested automatically and used as a web version | Feels slightly less native. Must behave in each phone's web engine |
| C# sends all server requests | `fetch()` in the page | The sign-in token stays in the phone's secure storage. A script problem in the page could not read it | Each phone feature needs a method in `AppBridge.cs` |
| Node.js with no npm packages | Express and a database package | Nothing to install or keep patched, and it all fits in files you can explain | A small router had to be written. Node labels its built-in SQLite experimental |
| SQLite | PostgreSQL or Firebase | One file, no account, enough for this size | One server at a time |
| Checking for updates every few seconds | WebSockets or push | Simple, and recovers by itself after a lost connection | Messages can take up to 4 seconds. No alerts while the app is closed |

## Interface

- **The roster strip is the main idea.** A player's first question is "is there room for me?", so each card draws the team with its gaps.
- **Roles never rely on colour alone.** Each has a colour, a shape and an icon: shield for Tank, square with a crosshair for Damage, circle with a heart for Support.
- **Team Fit explains itself.** Mismatches are listed first, because they are what a player needs to know before joining.
- **Nothing is removed without asking.** Leaving, removing, blocking, finishing and deleting all ask first.

## Team Fit

| Compared | Points |
|---|---|
| One of your roles is open | 35 |
| Your rank is in range, or close to the team's | 25 |
| Same region | 15 |
| Same playstyle | 15 |
| Mic, if the group needs one | 10 |
| A friend is in the group | 5 bonus, up to 100 in total |

A different platform scores 0. The weights are a judgement, not a research finding. Asking players to rank these would be a good evaluation task.

## Accessibility

Aimed at WCAG 2.2 level AA. Text contrast is at least 4.5:1 and control outlines at least 3:1, in light and dark. Main controls are at least 44 pixels tall. Pages work at 320 pixels wide with text at 150%. Page changes, errors and chat are announced to screen readers, and animation stops if the phone asks for less motion. None of this replaces a check with TalkBack or VoiceOver.

## Privacy and security

| Risk | What the app does |
|---|---|
| BattleTags collected by strangers | Hidden unless you are friends or in a group together, decided on the server. Can be limited to friends |
| Location hidden in photos | The phone and browser leave it out, and the server strips it from JPEGs again |
| Stolen database | Passwords are hashed with scrypt. Sign-in tokens are stored only as hashes |
| Password guessing | 30 tries every 15 minutes per network address |
| Script injection (XSS) | All text is escaped by default, and a content security policy blocks outside and inline scripts |
| Another site acting as you (CSRF) | SameSite cookie, plus a header other sites cannot send |
| SQL injection | Every query uses placeholders |
| Harassment | Block, report, removal from groups, invite-only groups |
| Data rights (UK GDPR) | Download and delete in the app. Only needed data is collected |

## Known limits

- There is no password reset, because that needs an email service.
- BattleTags are checked for shape but not ownership. Battle.net sign-in could confirm them.
- Reports are saved in the `reports` table, but there is no moderator screen.
- There are no push notifications.
