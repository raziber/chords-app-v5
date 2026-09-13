# Chords web

A static React PWA for the Chords AWS API. It has no application server: the browser calls API Gateway directly with a Google ID token. Install dependencies with `npm install`, then run `npm run dev` for the demo experience.

The preview starts in clearly labelled **Demo mode** unless both public `VITE_` values are present. Demo search uses an original fictional song and library changes are stored only in that browser's localStorage; they never pretend to sync.

## Live AWS build

The repository's ignored `local.properties` already holds the Android application's public AWS API URL and Google OAuth web client ID. Build the web app with the same values:

```powershell
cd web
.\scripts\build-live.ps1
```

For GitHub Pages, which serves this repository at `/chords-app-v5/`, build with that base path:

```powershell
cd web
.\scripts\build-live.ps1 -BasePath /chords-app-v5/
```

The script reads only `AWS_API_BASE_URL` and `GOOGLE_WEB_CLIENT_ID`, validates both, exposes them to `npm run build` as the required `VITE_` variables, and removes them from its process environment when the build finishes. It does not create a `.env` file or copy `local.properties` into source control. These two values are browser configuration, so they are included in the built JavaScript; do not add an AWS secret, Google client secret, or any other credential to `local.properties` for this build.

Deploy the resulting `dist/` directory with the Sites workflow, or publish it as the GitHub Pages artifact. Before opening the deployed app, add its exact HTTPS origin to the Google OAuth web client's **Authorized JavaScript origins**. For the current Sites preview, that is `https://chords-web-preview-razib.raziber.chatgpt.site`; for GitHub Pages it is `https://raziber.github.io` (origins never include a path or trailing slash). Add each future preview or production origin separately. API Gateway must also allow the deployed origin through CORS.

For this prototype, publish the contents of `web/dist/` at the root of a `gh-pages` branch, then select **Deploy from a branch → gh-pages → /(root)** in the repository's Pages settings. No repository secret is needed: the build script reads the two public browser values from the ignored root `local.properties` on the build machine. A GitHub-hosted workflow would need those public values supplied through repository configuration, so this repository does not add one automatically.

This static browser app searches the AWS catalog first, then asks the AWS Lambda collector for Ultimate Guitar results. The browser never fetches Ultimate Guitar directly: Lambda retrieves the provider's static server-rendered page, parses and caches permitted song content in AWS, and returns the cached or collected song through API Gateway. Search results and the reader clearly attribute Ultimate Guitar content, and the reader keeps a safe outbound source link.

There is no always-on web server. API Gateway invokes Lambda only for browser requests, and the Lambda cache avoids repeated provider retrieval when matching content is already stored.

`npm test` checks chord transposition and collision-safe chord positioning. Browser microphone permission is required for the chromatic tuner. The service worker caches the app shell; authenticated API responses are not cached.
