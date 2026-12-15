# Chords

Chords is the supported app for phones, tablets, and desktop browsers. It is a static React PWA backed by the Chords AWS API: the browser calls API Gateway directly with a Google or Cognito ID token, and no application server is required.

## Release workflow

Edit `web/`, run the tests, then publish a build to the public GitHub Pages development path. Check the candidate at `https://raziber.github.io/chords-app-v5/dev/`. When that candidate is approved, publish the same source to the production path at `https://raziber.github.io/chords-app-v5/`. A request to "deploy" means the development path; production is updated only when explicitly requested.

The development preview uses the `chords-app-dev` AWS API and Lambda in `eu-north-1`; production uses `chords-app`. Both backends use the production catalog and library DynamoDB tables and content bucket, so changes to those data appear on both sites. Dev correction submissions remain separate until the production correction table is deployed.

The header shows the version from `web/package.json` on every screen. Keep `package-lock.json` in sync when changing it. Use the first number for releases worth celebrating, the second for ordinary improvements, and the third for bug fixes or small corrections. Preview and production each show the version of the build deployed there.

Install dependencies and validate changes:

```powershell
cd web
npm ci
npm test
```

Without both public `VITE_` values, the app deliberately runs in **Demo mode**. Demo search includes fictional songs with varied metadata, and library changes stay in that browser's localStorage.

When `VITE_COGNITO_ISSUER` and `VITE_COGNITO_CLIENT_ID` are configured, the browser uses Cognito's authorization-code flow and renewable session instead of direct Google ID tokens. Session credentials are stored in this browser; the API still identifies the library by the verified Google identity. The Cognito client must allow the deployed app URL as a callback.

## Build for the live service

The ignored root `local.properties` holds the public production AWS API URL and Google OAuth web client ID. Deploy the development preview with `scripts/deploy-preview.ps1` from the repository root. It reads the `chords-app-dev` stack's `ApiUrl`, verifies that its Lambda uses the shared production data mode, and rejects any different API URL. For a local build of the GitHub Pages development path, pass that dev `ApiUrl` explicitly:

```powershell
cd web
$devApiUrl = (aws cloudformation describe-stacks --stack-name chords-app-dev --region eu-north-1 --profile chords-app --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' --output text).Trim()
.\scripts\build-live.ps1 -BasePath /chords-app-v5/dev/ -ApiBaseUrl $devApiUrl
```

For production on GitHub Pages, `scripts/deploy-production.ps1` reads `ApiUrl`, `CognitoIssuer`, and `CognitoClientId` from the `chords-app` stack and passes them to the build together. The site must call the API whose authorizer trusts that Cognito client. Signing in with the production user pool while calling the dev API makes API Gateway reject every new ID token, and the app shows that 401 as an expired session.

```powershell
cd web
$productionApiUrl = (aws cloudformation describe-stacks --stack-name chords-app --region eu-north-1 --profile chords-app --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' --output text).Trim()
$issuer = (aws cloudformation describe-stacks --stack-name chords-app --region eu-north-1 --profile chords-app --query 'Stacks[0].Parameters[?ParameterKey==`CognitoIssuer`].ParameterValue' --output text).Trim()
$client = (aws cloudformation describe-stacks --stack-name chords-app --region eu-north-1 --profile chords-app --query 'Stacks[0].Parameters[?ParameterKey==`CognitoClientId`].ParameterValue' --output text).Trim()
.\scripts\build-live.ps1 -BasePath /chords-app-v5/ -ApiBaseUrl $productionApiUrl -CognitoIssuer $issuer -CognitoClientId $client
```

The script reads only `AWS_API_BASE_URL` and `GOOGLE_WEB_CLIENT_ID`, validates both, exposes them to `npm run build` as `VITE_` variables, and removes them from its process environment when the build finishes. It does not create a `.env` file or copy `local.properties` into source control. These are public browser configuration values; never add an AWS secret, Google client secret, or other credential to this build.

Publish the preview build's `dist/` under `dev/` on the `gh-pages` branch. Publish production only after approval, using the GitHub Pages build of the same source and preserving `dev/`. Both paths share the exact Google OAuth and CORS origin `https://raziber.github.io` (origins never include a path).

Publish the contents of `web/dist/` at the root of a `gh-pages` branch, then select **Deploy from a branch, gh-pages, /(root)** in the repository's Pages settings. No repository secret is needed: the build script reads the two public browser values from the ignored root `local.properties` on the build machine. A GitHub-hosted workflow would need those public values supplied through repository configuration, so this repository does not add one automatically.

## Install and platform support

The live app can be installed from Chrome or Edge on Android and desktop through the browser install control. On iPhone and iPad, open the live HTTPS site in Safari and choose **Share, Add to Home Screen**. The installed app opens in standalone mode, keeps navigation clear of device safe areas, and its service worker retains the app shell for offline reopening. Signed-in API requests are never cached.

The chromatic tuner requires microphone permission and a secure context (HTTPS, or `localhost` while developing). Offline mode only covers the app shell; searching, your live library, and chord data still need a connection.

## Content and service

The app searches the AWS catalog first, then asks the AWS Lambda integrations for Ultimate Guitar and Tab4U results. All matches appear in one deduplicated result list and open in the same reader. The browser never fetches either provider directly: Lambda validates and retrieves the provider page, then returns parsed content through API Gateway. Search results and the reader retain clear provider attribution and safe outbound source links.

There is no always-on web server. API Gateway invokes Lambda only for browser requests, and the Lambda cache avoids repeated provider retrieval when matching content is already stored.

Run `npm test` for the deterministic web checks.
