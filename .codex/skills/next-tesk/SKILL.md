---

name: next-task
description: Select and implement one sensible item from docs/BACKLOG.md end-to-end. Use when the user asks to choose the next backlog item, continue through the backlog, or independently decide what should be implemented next. Do not use when the user explicitly selects a specific requirement, asks only for analysis/planning, or asks for merge/release work.
------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

# Next Backlog Task

Follow `AGENTS.md`.

## Goal

Choose one sensible item from `docs/BACKLOG.md`, implement it completely, test it, deploy the development preview when applicable, update backlog tracking, report what changed, and stop.

Do not implement multiple unrelated backlog items.

Necessary prerequisites are allowed.

## 1. Initialize

Read:

* `AGENTS.md`
* `docs/BACKLOG.md`
* only the additional docs relevant to likely work

Run the AWS-access check required by the repository at session start:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

Do not use `-Ensure` unless AWS work is actually required and access is unavailable.

Inspect:

```text
git status
```

Preserve unrelated user changes.

## 2. Choose the Task

Do not blindly choose the lowest designator.

Consider:

1. important confirmed bugs,
2. foundational work that unlocks later features,
3. high-value self-contained features,
4. core UX improvements,
5. relevant QA/robustness work,
6. larger dependent features,
7. advanced features when ordinary backlog work is substantially complete.

Also consider:

* dependencies,
* user impact,
* implementation risk,
* partial existing implementation,
* existing architecture.

If an item is already fully implemented, verify it, move it to `COMPLETED.md`, and choose another item to actually implement.

Only ask the user if a genuine product decision cannot reasonably be inferred.

## 3. Announce Selection

Briefly state:

* what you selected,
* why it is the sensible next item.

Do not provide a long plan.

## 4. Prepare Git

Use a suitable feature branch.

If needed:

1. preserve unrelated work,
2. safely update `main`,
3. branch from current `main`.

Do not discard user changes.

## 5. Establish Baseline

For bugs, reproduce the issue where practical.

Run relevant existing tests when useful.

Understand current behavior before changing it.

## 6. Implement

Inspect only the relevant code.

Reuse existing:

* components,
* hooks,
* services,
* utilities,
* API patterns,
* state-management patterns,
* styling primitives.

Keep the diff focused.

Do not perform unrelated cleanup.

Use lightweight subagents for narrow exploration when useful.

## 7. Document the Resulting Code

Add or improve module/function/class documentation when needed.

Describe only current behavior, responsibility, assumptions, and invariants.

Do not mention backlog IDs or historical fixes in source documentation.

## 8. Add Regression Protection

For a bug:

1. reproduce where practical,
2. add a regression test,
3. fix,
4. verify.

For a feature, test:

* primary behavior,
* important state transitions,
* meaningful edge cases,
* nearby behavior likely to regress.

Follow `docs/testing.md` when more detail is needed.

## 9. Validate

Frontend:

```powershell
cd web
npm test
npm run build
```

Backend:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Run additional targeted checks when relevant.

Do not treat compilation alone as sufficient.

## 10. Verify the App

For user-facing changes, verify the actual development app.

Check relevant:

* mobile/narrow layouts,
* scrolling,
* navigation,
* loading,
* errors,
* permissions,
* persistence.

For song pages, ensure scrolling remains easy and the song remains visually dominant.

## 11. Commit

Review the diff.

Remove debug code, temporary logging, stale comments, and accidental unrelated changes.

Create coherent checkpoint/final commits.

Do not leave completed work only in the working tree.

## 12. Deploy Preview

For PWA changes, deploy the validated source to:

`https://raziber.github.io/chords-app-v5/dev/`

Use the repository's existing deployment workflow.

Do not deploy production.

For backend deployment, use the `backend-change` skill when necessary.

## 13. Update Tracking

Only after implementation and verification:

1. remove the completed requirement from `docs/BACKLOG.md`,
2. add it to `docs/COMPLETED.md`.

Record:

* date,
* original designator,
* title,
* concise user-visible result,
* relevant verification,
* commit hash when available.

Never reuse completed designators.

## 14. Stop Before Merge

Do not merge automatically.

The owner must test the preview and explicitly approve merge.

Do not deploy production.

## 15. Final Response

Use:

### Implemented

What was completed.

### What changed in the app

Tell the owner exactly:

* where to go,
* what to click/do,
* what should now happen.

This should make manual evaluation immediate.

### Verification

Tests, builds, checks, and manual verification performed.

### Regression coverage

What behavior is protected against regression.

### Preview

Development-preview URL and any short testing instructions.

### Git / tracking

Branch, commits, backlog removal, and completed-work entry.

### Notes

Only important caveats or unrelated issues.

Do not provide an exploration diary.

Do not start another backlog item.
