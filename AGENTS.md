# Agent Instructions

`chords-app-v5` is a static React/Vite PWA in `web/` with a Node 22 AWS SAM backend in `aws/`.

Keep the product simple, responsive, and pleasant on narrow screens.

For deeper context, read only when relevant:

* `README.md`
* `web/README.md`
* `aws/README.md`
* `docs/architecture.md`
* `docs/testing.md`
* `docs/deployment.md`

Use repository skills for procedural workflows:

* `skills/next-task/SKILL.md`
* `skills/release/SKILL.md`
* `skills/backend-change/SKILL.md`

---

## Core Rules

* Preserve unrelated user changes.
* Inspect `git status` before modifying the repository.
* Reuse existing architecture before creating new abstractions.
* Keep diffs focused on the requested task.
* Avoid unrelated refactors, dependency upgrades, formatting, or cleanup.
* Do not merge or deploy production without explicit approval.
* Never commit or log credentials, tokens, secrets, private config, or user data.

---

## Frontend Invariants

`web/` is a static PWA. The browser calls API Gateway directly with Google authentication.

Preserve these behaviors:

* Demo data and demo library changes stay browser-local.
* Demo mode must not imply backend synchronization.
* Search debounces input and cancels stale requests.
* Existing useful search results remain visible while replacement results load.
* Reader chord alignment and transposition remain deterministic.
* Tuner audio stays in the browser.
* Do not add a server-side tuner/audio path.
* Authenticated API responses must not be stored in the service-worker cache.

The app version must remain visible.

`web/package.json` is the version source of truth; keep the lockfile synchronized.

Versioning:

* major — standout/substantial releases
* minor — ordinary improvements
* patch — fixes and small corrections

---

## Backend Invariants

`aws/` uses API Gateway, Lambda, DynamoDB, private S3, and AWS SAM.

* Backend tests must not depend on deployed AWS infrastructure.
* Trust only validated API Gateway claims for user identity.
* Never trust caller-supplied user IDs as identity.

Ultimate Guitar collection is backend-owned:

* never fetch UG directly from the browser,
* validate source URLs,
* fetch only permitted static pages,
* honor response limits/timeouts,
* never bypass provider challenges or anti-bot systems,
* return `UG_UNAVAILABLE` for challenged, malformed, blocked, or unavailable pages.

Parser output is versioned by `CONTENT_VERSION` in `aws/src/domain/ug.js`.

Bump it when parser output meaningfully changes.

Treat provider licensing, attribution, and terms as product constraints.

---

## Archived Systems

The old Android project is archived at:

`native-android-archive-2026-09-13`

Do not reintroduce Android, Gradle, Supabase, or old migration tooling unless explicitly requested.

---

## Documentation

Prefer documentation close to the code.

Non-trivial modules should have concise module-level documentation explaining their responsibility and important invariants.

Important or non-obvious functions, classes, hooks, and services should document relevant:

* responsibility,
* inputs/outputs,
* side effects,
* assumptions,
* invariants.

Document only the **current implementation**.

Do not put in code comments/docstrings:

* backlog IDs,
* bug IDs,
* implementation history,
* previous behavior,
* "added for..." / "fixed because..." comments.

Historical information belongs in Git history and `docs/COMPLETED.md`.

---

## Testing

Changed behavior should receive regression coverage when practical.

For confirmed bugs, prefer:

1. reproduce,
2. add a regression test,
3. fix,
4. verify the test passes.

For features, test primary behavior and important nearby regression risks.

Reader parsing/alignment/transposition changes require focused tests.

Search changes must preserve debounce and stale-request cancellation.

Standard frontend validation:

`cd web; npm test; npm run build`

Standard backend validation:

`cd aws; npm ci; npm test; npm run check; sam validate --lint`

See `docs/testing.md` for details.

---

## Git

* Work on a feature branch.
* Preserve unrelated local changes.
* Never discard user work.
* Make coherent checkpoint commits.
* Do not leave completed work only in the working tree.
* Do not force-push or rewrite shared history without explicit approval.
* Do not merge without owner approval.

Use the relevant skill for detailed Git workflow.

---

## Preview / Production

Development preview:

`https://raziber.github.io/chords-app-v5/dev/`

Production:

`https://raziber.github.io/chords-app-v5/`

Validated PWA work should normally be deployed to `/dev/` for review.

Both frontends use the live AWS backend.

Never publish production without explicit approval.

---

## Efficiency

The user does not pay for extra usage credits.

Prefer targeted repository exploration.

Use cheaper/lightweight subagents when available for narrow tasks such as:

* locating files,
* tracing references,
* finding tests,
* identifying reusable components.

Do not duplicate repository exploration across agents.

Reserve stronger reasoning for architecture, difficult debugging, security, database work, complex state, and subtle regressions.

Prefer:

**targeted exploration → focused implementation → targeted verification**
