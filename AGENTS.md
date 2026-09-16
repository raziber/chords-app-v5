# AGENTS.md

`chords-app-v5` is a static consumer music PWA with an on-demand AWS backend. Keep the search, reader, tuner, and library simple, responsive, and pleasant on narrow screens. The supported source trees are `web/` and `aws/`.

## PWA

- `web/` is a Vite + React PWA. It has no application server: browsers call API Gateway directly with a Google ID token.
- Preserve clear demo mode. Demo data and library changes stay in browser storage and must not imply server sync.
- Search must debounce and cancel stale requests. Keep useful results visible during loading.
- The reader's chord alignment and transposition are user-facing behavior; cover deterministic changes with focused tests.
- The tuner requires browser microphone permission. Do not add a server-side audio path.
- Keep authenticated API responses out of the service-worker cache.
- Keep the app version visible on every screen. `web/package.json` is its source; keep the lockfile in sync. Use major for standout releases, minor for ordinary improvements, and patch for bug fixes and small corrections.

## AWS backend

- `aws/` is a Node 22 AWS SAM application: API Gateway, Lambda, DynamoDB, and private S3. Keep its tests independent of deployed infrastructure.
- The Ultimate Guitar collector is opt-in and Lambda-owned. Validate source URLs, fetch only static permitted pages, honor response limits/timeouts, and return `UG_UNAVAILABLE` for challenges, malformed content, or unavailable pages. Never make the browser fetch Ultimate Guitar directly or add challenge bypasses.
- Parsed-content behavior is version-gated by `CONTENT_VERSION` in `aws/src/domain/ug.js`; bump it when parser output changes.
- The API receives Google ID tokens. Trust only validated API Gateway claims for user identity; never trust a caller-supplied user ID.

## Security and scope

- Never commit or log tokens, AWS credentials, OAuth client secrets, private config, or user data. Public `VITE_` API URL and Google client ID values are browser configuration, not secrets.
- Treat provider licensing, attribution, and terms as product constraints.
- The old Android source is archived at `native-android-archive-2026-09-13`. Do not reintroduce Android, Gradle, Supabase, or migration tooling.

## Validation and deployment

- For PWA changes: `cd web; npm test; npm run build`.
- For backend changes: `cd aws; npm ci; npm test; npm run check; sam validate --lint`.
- At the first turn of each Codex session, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1`. If the sandbox denies access to the installed CLI or profile, rerun the check with the needed permission escalation. When AWS work is needed and access has expired, rerun with `-Ensure` and complete the browser sign-in if prompted. Do not prompt for sign-in during unrelated work.
- For PWA releases, deploy to the owner-only Sites preview by default. Publish the approved source to GitHub Pages only when production is explicitly requested. Both frontends use the live AWS backend. Follow `web/README.md` for their builds and hosting steps.
- Deploy the backend with `sam build` and `sam deploy` from `aws/` when the task requires it. Review AWS change sets before applying them.

## Git and preview workflow

- Work on a feature branch. If a task does not already have a branch, update `main`, branch from it, and do the work there. Preserve unrelated local changes and never overwrite user work while updating or branching.
- Make coherent checkpoint commits throughout the work; do not leave completed work only in the working tree.
- After completing and validating PWA work, always redeploy it to the owner-only preview at `https://chords-web-preview-razib.raziber.chatgpt.site` so the owner can review it.
- Do not publish to the public GitHub Pages site at `https://raziber.github.io/chords-app-v5/` unless the owner explicitly approves production deployment.
- Do not merge completed work until the owner has tested the preview and explicitly requests the merge.
- When a merge is approved, update `main`, rebase the feature branch onto it, merge into `main` with `--ff-only`, and finish with `main` checked out.
