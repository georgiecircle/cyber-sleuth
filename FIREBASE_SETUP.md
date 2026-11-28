# Turning on accounts (Firebase), step by step

Accounts are optional. Without them the site works and saves progress in your browser.
With them, your owned Digimon, tasks, subtasks and move lineups sync across devices.

Cost: the free "Spark" plan covers this easily. No credit card is needed for Auth + Firestore.

## 1. Create a Firebase project

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. **Create a project** (or "Add project"). Name it anything, e.g. `cyber-sleuth-companion`.
3. Turn **Google Analytics off** (you don't need it), then **Create project**.

## 2. Register a web app

1. On the project home page click the **`</>`** (Web) icon.
2. Nickname: `web`. Leave "Firebase Hosting" **unchecked** (GitHub Pages hosts the site).
3. Click **Register app**. You'll see a `firebaseConfig` block. Keep that tab open.

## 3. Paste the config into the site

Open `js/firebase-config.js` and replace every `PASTE_...` value with the matching value from the `firebaseConfig` block.
This config is **not a secret**: it only says which project to talk to. Step 6 (the rules) is what protects data.

## 4. Enable sign-in methods

1. Left menu: **Build -> Authentication -> Get started**.
2. **Sign-in method** tab:
   - **Email/Password** -> Enable -> Save.
   - **Google** -> Enable -> pick a support email -> Save.

## 5. Authorize your site's domain

1. Authentication -> **Settings** tab -> **Authorized domains**.
2. `localhost` is already there (for testing). **Add domain**: `YOUR-GITHUB-USERNAME.github.io`
   (If you use a custom domain, add that too.)

Skipping this is the most common reason Google sign-in fails with `unauthorized domain`.

## 6. Create the database and lock it down

1. Left menu: **Build -> Firestore Database -> Create database**.
2. Pick a location near you (it can't be changed later), choose **Start in production mode**, **Enable**.
3. Open the **Rules** tab, replace everything with the following, then **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Each signed-in user can read/write only their own document.
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

Anything not matched is denied by default, so nobody can read anyone else's data.

## 7. Test locally

ES modules don't run from `file://`, so serve the folder:

```
python3 -m http.server 8080
```

Open <http://localhost:8080>, go to **Sign in**, create an account, tick some Digimon as owned, then open the site in a private window, sign in again, and confirm the ticks are there.
In Firebase console -> Firestore you should see `users/<your uid>` with a `json` field.

## 8. Deploy to GitHub Pages

1. Create a GitHub repo and push this folder to the `main` branch (the folder's contents at the repo root, with `index.html` at the top).
2. Repo **Settings -> Pages -> Build and deployment -> Source: Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**.
3. After a minute the site is live at `https://YOUR-GITHUB-USERNAME.github.io/REPO-NAME/`.
4. Make sure step 5 included that exact `github.io` domain.

## 9. Optional hardening

- In Google Cloud Console -> APIs & Services -> Credentials, open the browser API key and add an **HTTP referrer restriction** for `https://YOUR-GITHUB-USERNAME.github.io/*` and `http://localhost:8080/*`.
- Authentication -> Settings -> **User actions**: you can disable account deletion/enumeration helpers you don't need.
- Firebase -> Usage and billing: leave on Spark. The free quota is far above what a fan site needs.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Accounts aren't switched on yet" on the Account page | `js/firebase-config.js` still has `PASTE_` values. |
| `unauthorized domain` | Step 5: add your `github.io` domain (or `localhost`). |
| `operation not allowed` | Step 4: enable that sign-in method. |
| Account works but "Sync error" shows | Step 6: rules not published, or the Firestore database wasn't created. |
| Popup blocked on Google sign-in | Allow popups for the site and retry. |
| Blank page locally | You opened `index.html` directly; use the local server in step 7. |
