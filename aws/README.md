# Chords AWS backend

`aws/` is the on-demand backend for the Chords static PWA. AWS API Gateway validates Google or configured Cognito ID tokens and invokes a Node 22 Lambda. DynamoDB stores metadata, search indexes, chord shapes, and signed-in libraries; private, versioned S3 stores parsed song content.

## Ultimate Guitar collector

The collector is an opt-in Lambda capability used by the web app after catalog search. It searches Ultimate Guitar's static server-rendered pages, accepts only Chords, Tabs, Bass Tabs, and Ukulele Chords, then validates and caches a strict `https://tabs.ultimate-guitar.com/tab/...` source URL before ingestion.

It never bypasses Cloudflare or other provider controls. Challenges, failed or oversized responses, and incomplete page data return `502 UG_UNAVAILABLE`. Browsers do not fetch Ultimate Guitar directly. Cached content is reused until the parser `CONTENT_VERSION` changes.

## API

Every route requires an ID token in the `Authorization: Bearer` header. API Gateway validates issuer and audience. With direct Google sign-in, Lambda uses the validated `sub` for library ownership. When Cognito is configured, Lambda requires a verified Google identity in the Cognito ID token and uses its Google user ID, preserving existing library ownership.

The optional Cognito user pool supports renewable sessions. `EnableCognito` creates the pool, domain, and public client; `GoogleClientSecret` configures the Google identity provider and must be supplied securely, never committed or printed. Only set `CognitoIssuer` and `CognitoClientId` after the provider is configured and the matching frontend is ready. The development deployment uses `scripts/review-dev-backend.ps1` to retain shared data references.

- `POST /songs/search` searches the catalog. With `ug_only: true`, it invokes the collector search.
- `POST /songs/ingest` accepts a validated `tab_url`; with `collect: true`, it collects and caches an available source on a cache miss.
- `POST /songs/stubs`, `GET /songs/{songId}`, and `GET /songs/by-source` manage song records.
- `GET|PUT|DELETE /songs/{songId}/personal` stores a song version in the authenticated user's private library partition; `POST /songs/{songId}/corrections` submits that version to the pending correction table.
- `GET /artists/{artistKey}/songs` and `GET /chord-shapes` retrieve related data.
- `GET /library`, `POST /playlists`, `PATCH|DELETE /playlists/{playlistId}`, and `PUT|DELETE /playlists/{playlistId}/songs/{songId}` manage the signed-in library. The `/items/{songId}` spelling remains supported for compatibility.

## Test and deploy

Requirements: Node.js 22, AWS SAM CLI, and deployment permissions for the `chords-app` AWS profile.

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
sam build
sam deploy
```

The existing deployment reads the ignored `samconfig.toml`. For a first deployment, copy `samconfig.toml.example` to that file, set the public Google web client ID, and use `sam deploy --guided`. Keep AWS credentials, OAuth client secrets, and user data out of this repository. After deployment, configure the PWA with the `ApiUrl` output and authorize its exact HTTPS origin in the Google OAuth web client and API CORS configuration.

## AWS access preflight

From the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

The default check is noninteractive and does not print account identity. If AWS work requires a repair, use `-Ensure`; it installs AWS CLI v2 for the current user only when missing, starts profile login only when required, and rechecks access.
