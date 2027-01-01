# Deployment

There are two parts: the server, which needs to be online, and the Android app, which is told the server's address when it is built.

## 1. Put the server online

Push this project to GitHub, then connect the repository to any host that can run a `Dockerfile`, gives you an `https://` address and offers a **persistent disk**.

- Attach the disk at `/data`. Without it, every account is lost when the server restarts.
- The container starts as root only to give the `node` user access to the disk, then runs the server as `node`. If your host does not allow that, make `/data` writable by user 1000.
- Run one copy only, because the database is a single file.
- If the host sets `PORT`, the server uses it. Everything else is set in the `Dockerfile`.
- `TRUST_PROXY=1` is for hosts that put a proxy in front of your server, as most do. If yours does not, set it to `0`.
- If a whole class will sign in from one network, raise `AUTH_LIMIT` from 30.

Check it by opening `https://your-address/api/health`. You should see `{"ok":true}`. The address on its own opens the web version of the app, which is a useful link to submit.

To try the same setup locally:

```
docker build -t groupup .
docker run -p 3000:3000 -e NODE_ENV=development -v groupup-data:/data groupup
```

## 2. Build the Android app

**On GitHub, with nothing to install:** add a repository variable called `API_URL` holding your `https://` address (Settings > Secrets and variables > Actions > Variables). The build stops if it is missing. Open the Actions tab, choose **Android app** and press **Run workflow**. Download `GroupUp-android` when it finishes.

**On your computer:**

```
dotnet publish mobile/GroupUp.csproj -f net10.0-android -c Release -p:AndroidPackageFormats=apk -p:ApiUrl=https://your-address
```

The file ending in `-Signed.apk` is under `mobile/bin/Release/net10.0-android/publish/`. Copy it to a phone and open it. Android asks for permission to install apps from outside the Play Store.

These builds are signed with a temporary test key. That is fine for a demo, but a new GitHub build may need the old app removed first, and the Play Store needs your own key.

## Looking at reports

```
node -e "const {DatabaseSync}=require('node:sqlite');console.table(new DatabaseSync(process.env.DB_PATH).prepare('SELECT r.id,u.username,r.reason FROM reports r JOIN users u ON u.id=r.reported').all())"
```

Run this in your host's console.
