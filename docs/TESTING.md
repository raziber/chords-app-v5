# Testing

## Goal

Testing should protect user-visible behavior and important system invariants without becoming tightly coupled to implementation details.

Prefer:

**targeted tests first → broader validation when justified**

Do not run expensive unrelated test suites without reason.

---

## Frontend Validation

Standard frontend validation:

```powershell
cd web
npm test
npm run build
```

Use targeted tests during development when practical.

Run the full relevant frontend validation before considering PWA work complete.

---

## Backend Validation

Standard backend validation:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Backend tests should not require deployed AWS infrastructure.

---

## Bug Fixes

For confirmed bugs, prefer this workflow:

1. reproduce the bug where practical
2. add a regression test that captures the desired behavior
3. implement the fix
4. verify the test passes
5. run nearby relevant tests

The test should describe the desired current behavior.

Avoid historical names such as:

* `test_bug_123`
* `test_old_login_bug`

Prefer behavior-oriented names.

---

## New Features

For new features, test the important behavior rather than every implementation detail.

Cover where relevant:

* primary happy path
* important state transitions
* meaningful edge cases
* permissions
* persistence
* loading/error behavior
* nearby existing behavior likely to regress

Do not create large test suites for trivial UI details.

---

## Reader Regression Coverage

Changes affecting the song reader require special care.

Focused tests should cover relevant:

* chord alignment
* chord parsing
* transposition
* rendering transformations
* preservation of lyrics/chord relationships

These are core user-facing behaviors and regressions may be subtle.

---

## Search Regression Coverage

Search changes should preserve:

* input debounce
* stale-request cancellation
* prevention of stale responses replacing newer results
* useful existing results remaining visible while replacement results load

If changing shared search infrastructure, test multiple search entry points where applicable.

---

## Queue and Navigation

Changes to queue/navigation should test relevant:

* next/previous behavior
* queue order
* queue persistence
* queue replacement
* route changes
* back-navigation behavior
* missing/unavailable queue entries

---

## Authentication

Changes around authentication should test relevant:

* valid existing session behavior
* refresh/recovery behavior
* preservation of current app context
* permission boundaries
* avoidance of unnecessary login prompts

Never depend on caller-supplied user IDs as backend identity.

---

## Playlist Permissions

When changing playlist sharing or permissions, test:

* allowed reads
* denied reads
* allowed edits
* denied edits
* ownership behavior
* link-access behavior
* stale permission state where relevant

---

## Manual UI Verification

Automated tests do not replace checking the actual UI.

For user-facing work, verify the development preview where practical.

Check relevant:

* desktop layout
* narrow/mobile layout
* scrolling
* navigation
* loading states
* empty states
* errors
* authentication
* permissions
* persistence

---

## Song Page UX

For song-page changes, explicitly verify:

* song content remains visually dominant
* vertical space is not unnecessarily consumed
* scrolling remains reliable
* controls do not interfere with normal vertical gestures
* font/chord-display changes do not unexpectedly move the user far from their current position

Scrolling is the primary touch interaction on the song page.

---

## Responsive Testing

For layout-affecting changes, test at least:

* narrow phone-sized viewport
* wider desktop viewport

Test intermediate layouts when the change touches responsive breakpoints.

---

## Loading and Async State

For asynchronous UI, test where relevant:

* initial loading
* successful response
* empty response
* request failure
* repeated actions
* overlapping/stale requests

Avoid regressions where stale async results overwrite current state.

---

## Regression Scope

Run broader testing when changing shared infrastructure such as:

* routing
* authentication
* global state
* API clients
* reusable list components
* shared song rendering
* service-worker behavior
* backend domain logic

Use targeted testing when the change is isolated.

---

## Development Preview

For PWA changes, after automated validation succeeds, deploy to:

`https://raziber.github.io/chords-app-v5/dev/`

Then verify the actual changed behavior.

The preview uses a separate API and Lambda with the production catalog and library DynamoDB tables and content bucket, so changes to that data appear on both sites. Correction submissions remain separate until the production correction table is deployed.

---

## Completion Standard

Testing is sufficient when:

* changed behavior is covered appropriately
* important regression risks were checked
* relevant test suites pass
* build/check validation passes
* important UI behavior was manually verified when practical

Compilation alone is not sufficient.
