# Chords

Chords is a static React PWA for finding, reading, organizing, and playing guitar chords.

It provides:

* catalog and Ultimate Guitar search,
* a transposable chord reader,
* browser-microphone tuner,
* queues and song navigation,
* signed-in library and playlists,
* demo-mode operation without server-side persistence.

The frontend is served as static files from [`web/`](web/). It calls the AWS API directly; there is no application server to run.

The backend lives in [`aws/`](aws/) and is an on-demand AWS SAM application.

---

# Repository Structure

```text
web/                  React + Vite PWA
aws/                  AWS SAM backend
font-width/           OpenType text width, with no drawing
docs/BACKLOG.md       Pending product work
docs/COMPLETED.md     Completed product requirements
skills/next-task/     Autonomous backlog-task workflow
scripts/              Repository automation / support scripts
AGENTS.md             Repository-wide coding-agent instructions
```

The prior native Android application is archived at the Git tag:

`native-android-archive-2026-09-13`

---

# Frontend / PWA

`web/` is a static React PWA.

Browsers call API Gateway directly using a Google ID token.

Demo mode uses fictional/demo content and stores library changes only in the current browser. Demo behavior does not synchronize to the backend.

For frontend-specific architecture, configuration, building, and publishing instructions, see:

[`web/README.md`](web/README.md)

## Validate the PWA

```powershell
cd web
npm ci
npm test
npm run build
```

---

# Development Preview

Validated PWA changes are published for review at:

`https://raziber.github.io/chords-app-v5/dev/`

The production site is:

`https://raziber.github.io/chords-app-v5/`

Production publishing requires explicit approval.

The sites use separate API and Lambda stacks, but share the production catalog and library DynamoDB tables and content bucket. Changes made in `/dev/` can affect the shared data. Correction submissions remain separate until the production correction table is deployed.

---

# Backend

[`aws/`](aws/) is a Node 22 AWS SAM application using:

* API Gateway
* Lambda
* DynamoDB
* private S3

It provides the catalog, signed-in library, chord data, and the opt-in Ultimate Guitar collector.

For backend architecture, API details, tests, and deployment instructions, see:

[`aws/README.md`](aws/README.md)

## AWS Access

Before AWS work, verify the configured AWS CLI/profile session:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

If AWS work is needed and access has expired:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure
```

## Validate the Backend

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

---

# Browser Configuration

Live frontend builds require the public AWS API URL and Google OAuth web client ID described in [`web/README.md`](web/README.md).

These are browser-visible configuration values, not secrets.

Never place credentials, OAuth client secrets, or private configuration in frontend environment variables.

---

# Product Work

Pending requirements:

[`docs/BACKLOG.md`](docs/BACKLOG.md)

Completed requirements:

[`docs/COMPLETED.md`](docs/COMPLETED.md)

Repository-wide agent rules:

[`AGENTS.md`](AGENTS.md)

Autonomous next-task workflow:

[`skills/next-task/SKILL.md`](skills/next-task/SKILL.md)
