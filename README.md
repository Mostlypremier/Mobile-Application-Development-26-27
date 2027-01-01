# GroupUp

A mobile app that helps Overwatch players find a team. Built with .NET MAUI (C#), JavaScript, HTML, CSS and SQLite.

Players can:

- create a profile with a username, BattleTag, picture, roles and ranks
- post a looking-for-group (LFG) listing, or find one and join it
- add friends, and invite friends or other players to a group
- chat in the group and copy each other's BattleTags
- control who sees their BattleTag, block, report, download their data and delete their account

**Mini-project extension: Team Fit.** Each group gets a score for how well it suits you, with the reasons shown (role, rank, region, playstyle, mic, friends). When a group finishes, players can thank each other, and the thanks appear on their profiles.

![Find, group, invite and profile screens](docs/screenshots/overview.png)

## Run it in VS Code

### 1. See it in a browser (about 2 minutes)

You only need [Node.js](https://nodejs.org) 22.13 or newer.

```
cd server
npm run seed      # adds demo players
npm start
```

Open <http://localhost:3000> and sign in as `demo` with the password `demo-password`. To be a second player, open a private window and sign in as `mossy` with the same password.

Node may print a warning that SQLite is experimental. You can ignore it.

### 2. Run it on Android

1. Install the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0).
2. In a terminal, run `dotnet workload install maui` (on Linux: `maui-android`).
3. Open this folder in VS Code and accept the suggested extensions, **.NET MAUI** and **C# Dev Kit**. The MAUI extension's walkthrough helps you install the Java JDK, the Android SDK and an emulator.
4. Start the server (step 1) and leave it running.
5. Start an emulator, or plug in a phone with USB debugging on. For a phone, also run the task **Phone: connect to local server**.
6. Press `F5` and choose **Mobile app**, or run the task **Mobile: run on Android**.

To run on an iPhone or its simulator you need a Mac with Xcode.

### Tests

```
cd server && npm test                   # API and Team Fit
python e2e/journey.py                   # two players in a real browser, start to finish
python e2e/bridge.py                    # the JavaScript side of the phone features
python e2e/regressions.py               # bugs found before have not come back
```

The last three need `pip install playwright`, `playwright install chromium` and a freshly seeded server started with `AUTH_LIMIT=1000`. To use a browser you already have, set `CHROME` to the path of Chrome or Edge instead of installing Chromium.

## How it fits together

```
 Phone                                              Server
┌──────────────────────────────────────┐          ┌─────────────────────┐
│ .NET MAUI app (C#)                   │  HTTPS   │ Node.js API         │
│  AppBridge: requests, secure storage,│ ───────► │  rules, permissions,│
│  photo picker, clipboard, sharing    │          │  Team Fit           │
│        ▲                             │          │        │            │
│        ▼                             │          │        ▼            │
│ HybridWebView: JavaScript interface  │          │ SQLite database     │
└──────────────────────────────────────┘          └─────────────────────┘
```

| Where | What |
|---|---|
| `mobile/AppBridge.cs` | Everything JavaScript can ask the phone to do |
| `mobile/MainPage.xaml` | The one native page, holding the HybridWebView |
| `mobile/Resources/Raw/wwwroot/` | The interface. `js/app.js` starts it and `js/views/` has one file per area |
| `server/src/api.js` | Every API route and who may use it |
| `server/src/fit.js` | The Team Fit score |
| `server/src/game.js` | Modes, ranks and roles. Edit this when a new Overwatch season changes them |
| `docs/` | Design decisions, test record and deployment |

## Before you submit or publish

- The contact address in the privacy notice is `CONTACT` in `mobile/Resources/Raw/wwwroot/js/state.js`.
- The app ID is `com.groupup.s2408829`, set in `mobile/GroupUp.csproj` and `mobile/Platforms/iOS/Entitlements.plist`. Keep it the same once people have installed the app.
- Never run `npm run seed` on your live server. The demo password is public.

GroupUp is an unofficial fan project. It is not made or endorsed by Blizzard Entertainment. The Fira Sans font is used under the SIL Open Font License.
