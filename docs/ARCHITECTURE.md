# Architecture

## Overview

Chords has two supported source trees:

* `web/` — static React/Vite PWA
* `aws/` — Node 22 AWS SAM backend

There is no traditional application server.

The browser calls API Gateway directly.

---

## Frontend

The frontend is a static PWA.

Main responsibilities include:

* search
* song/chord reader
* transposition
* tuner
* queue and navigation
* library
* playlists
* demo mode
* service-worker behavior

Authenticated requests use Google ID tokens.

### Demo Mode

Demo mode is intentionally local-only.

Demo data and demo library changes remain in browser storage and must not imply backend synchronization.

### Search

Search should:

* debounce user input
* cancel stale requests
* avoid stale responses replacing newer results
* keep useful existing results visible while replacement results are loading

### Song Reader

The reader contains user-visible behavior that should remain deterministic, especially:

* chord alignment
* chord parsing/rendering
* transposition

Changes to these areas should receive focused regression coverage.

### Tuner

The tuner uses browser microphone APIs.

Audio remains client-side.

There should be no server-side tuner/audio path.

### Service Worker

Authenticated API responses must not be cached by the service worker.

---

## Backend

The backend is an AWS SAM application using:

* API Gateway
* Lambda
* DynamoDB
* private S3

Main responsibilities include:

* catalog/search data
* signed-in user library data
* playlists
* chord-related data
* Ultimate Guitar collection/parsing

Backend tests should remain independent of deployed AWS infrastructure.

---

## Authentication and Identity

The browser sends Google authentication to the API.

User identity on the backend must come only from validated API Gateway claims.

Caller-supplied user IDs must never be trusted as proof of identity.

---

## Ultimate Guitar

Ultimate Guitar retrieval is backend-owned.

The browser must never fetch Ultimate Guitar pages directly.

The backend collector should:

* validate source URLs
* fetch only permitted static pages
* respect response-size limits
* respect timeouts
* return `UG_UNAVAILABLE` for challenged, blocked, malformed, or unavailable content
* never attempt challenge bypasses or anti-bot circumvention

Parsed-content behavior is versioned using:

`CONTENT_VERSION`

in:

`aws/src/domain/ug.js`

Bump this version when parser output meaningfully changes.

---

## Frontend Environments

Development preview:

`https://raziber.github.io/chords-app-v5/dev/`

Production:

`https://raziber.github.io/chords-app-v5/`

The `/dev/` frontend uses the `chords-app-dev` API and Lambda, while production uses `chords-app`. Both backends use the production catalog and library DynamoDB tables and content bucket. Dev correction submissions use a separate table until the production correction table is deployed.

Therefore `/dev/` previews backend changes while showing the same catalog and library data as production.

---

## Versioning

The visible application version comes from:

`web/package.json`

Keep the lockfile synchronized with version changes.

Use:

* major — standout/substantial release
* minor — ordinary feature improvement
* patch — bug fix or small correction

---

## Archived Systems

The previous native Android project is archived at:

`native-android-archive-2026-09-13`

Android, Gradle, Supabase, and old migration tooling are not part of the supported architecture.

---

## Documentation Principle

This file should remain high-level.

Detailed implementation behavior belongs near the implementation itself through:

* module-level documentation
* function/class/hook/service docstrings

Do not turn this file into a detailed map of every module.

The source code should remain understandable when opened directly.
