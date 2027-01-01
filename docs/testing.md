# Testing

## Done automatically

| What | How | Result on 1 January 2027 |
|---|---|---|
| API rules, permissions and Team Fit | `npm test` on Node 26 | 29 of 29 passed (the first 27 also passed on Node 22 and 24) |
| Two players from sign-up to thanks, in light and dark, including large text | `e2e/journey.py` in Edge | Passed |
| JavaScript side of the phone features, with a stand-in for the C# code | `e2e/bridge.py` in Edge | Passed |
| Bugs found earlier have not come back | `e2e/regressions.py` in Edge | 7 of 7 passed |
| Server with production settings (secure cookie, HTTPS-only header, sign-in limit) | Run with Node, using the same folder layout as the `Dockerfile` | Passed |
| The container itself | The `container` job in `.github/workflows/tests.yml` | **Not run yet**: Docker is not on this computer, so it first runs on GitHub |
| Android build (Debug) | `dotnet build` with .NET SDK 10.0.405 on Windows | Built with 0 errors and 0 warnings |
| Android build (Release, the one players install) | `dotnet publish`, then installed on the emulator | Built, installed and signed in |
| Text and control contrast | Calculated from the colours in `app.css` | Lowest text 4.88:1, lowest control 3.58:1 |

Problems these tests found, now fixed:

- After a picture over 2 MB was refused, the next request failed, because the server hung up mid-upload.
- At 150% text on a 320 pixel screen, the profile pages were too wide.

Found by reading the code on 1 January 2027. Each was reproduced with a failing test, then fixed:

- Sending a chat message could hide one that another player had sent a moment earlier.
- After tapping a button in the team list, such as Copy BattleTag, the list stopped showing new players.
- A player who became leader while typing a message never got the Finish session button.
- Errors inside a sheet, such as a failed invite, appeared behind it.
- Changing filters quickly could show the results of the older choice, and a filter that failed to load said nothing.
- Opening the privacy notice while signing up wiped the form.
- Malformed requests caused a server error (500) instead of a clear refusal.

Also fixed, with a test added:

- Blocking someone in your group did not hide your BattleTag from them.
- Inside the app, a picture that failed to load while offline stayed blank until the app was restarted.

## On a phone: partly done

First run on the `GroupUp` Android emulator on 1 January 2027, using the demo account. It has **not** been run on a real phone yet. Ticked items passed on the emulator.

- [x] The project builds
- [x] The app opens
- [x] Sign in, close the app fully and reopen it: still signed in
- [x] Choose a profile picture, and cancel choosing one
- [x] Copy a BattleTag and paste it in another app (Android Settings)
- [x] The keyboard does not cover the chat box (failed at first, passed after the fix below)
- [x] The back button goes back, closes an open sheet, then closes the app from Find
- [x] Turn on flight mode: a clear message appears, and the app recovers afterwards (by pressing Try again or tapping the tab)
- [x] Send an emoji in chat
- [ ] Complete "join a group" using only TalkBack
- [x] Set the phone's font size to its largest (Find, Groups, Friends and Profile, at 200%)

Problems found on the emulator, fixed and retested there on 1 January 2027:

- The keyboard covered the chat box, because the page did not shrink when it opened. `KeyboardInsets.cs` now shrinks it. Also checked in the Invite players sheet.
- In light mode, the status bar icons were white on a pale background. They now follow the light or dark theme.
- After a failed load, tapping the tab you were already on did nothing. It now reloads.
- At 200% text, the filter labels on Find were cut off.

- At 200% text, initials were cut off in their role shapes, the edge of the hidden "Skip to content" link showed, and a long BattleTag spilled out of its button.

At 200% text the number badges on the tabs cover part of the icon. The number and the tab name are still readable.

## Not done yet: with people

Five players is enough to find the main problems. Ask for consent, do not record BattleTags, and let people stop whenever they like.

Ask each person to think aloud while they:

1. create an account and profile
2. find a group that suits them and say why they chose it
3. join it and say hello
4. post their own group and invite someone
5. change who can see their BattleTag

| Person | Task | Finished? | Time | Where they hesitated | What they said |
|---|---|---|---|---|---|
| P1 | | | | | |

Then ask: did the fit score match your own judgement? What would stop you using this?
