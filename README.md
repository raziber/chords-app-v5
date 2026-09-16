# Chords

Chords is a static React PWA for finding and reading guitar chords. It provides catalog and Ultimate Guitar search, a transposable chord reader, a browser microphone tuner, and a signed-in library with playlists.

The browser is served as static files from [`web/`](web/). It calls the on-demand AWS API directly; there is no application server to run. In demo mode the app uses fictional content and stores library changes in the current browser only.

## PWA release workflow

Edit the PWA source, validate it, and deploy to the public GitHub Pages `/dev/` path for review. Publish the approved source to the production root path only when production is explicitly requested. Both paths use the live AWS backend; the preview is a frontend release check, not a separate data environment. See [`web/README.md`](web/README.md) for the build and publishing details.

```powershell
cd web
npm ci
npm test
npm run build
```

For a live build, configure the public AWS API URL and Google OAuth web client ID as described in [`web/README.md`](web/README.md). These values are public browser configuration; never put credentials or client secrets in them.

## Backend

[`aws/`](aws/) is an AWS SAM application using API Gateway, Lambda, DynamoDB, and private S3. It serves the catalog, signed-in library, chord shapes, and an opt-in Ultimate Guitar collector. Lambda retrieves only permitted static provider pages, caches parsed content, and never asks the browser to fetch the provider directly. See [`aws/README.md`](aws/README.md) for the API, tests, and deployment steps.

Before AWS work, verify the configured profile:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

Use `-Ensure` only when AWS work is needed and the check reports unavailable access. It restores the current user's CLI/profile session without exposing identity details.

The prior native Android project is archived at the Git tag `native-android-archive-2026-09-13`.
