---
name: release
description: Merge an approved feature branch and optionally deploy an approved production release. Use only after the owner has explicitly approved merge and/or production release. Do not use for normal feature implementation or development-preview deployment.
---

# Release Workflow

Follow `AGENTS.md` and `docs/DEPLOYMENT.md`.

## 1. Determine Approval Scope

Determine whether approval covers:

* merge only,
* frontend production deployment,
* backend deployment,
* or all of them.

Do not infer production approval from preview approval.

## 2. Verify Repository State

Inspect `git status`.

Ensure:

* task work is committed,
* unrelated changes are preserved,
* source branch is known.

## 3. Revalidate

For a merge-only frontend release, run:

```powershell
cd web
npm test
npm run build
```

Backend when relevant:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Do not merge known-broken work.

For a combined frontend merge and production deployment, the production script performs the frontend tests and production build after rebasing. Use the script in step 7 instead of duplicating those commands manually.

## 4. Update Main and Rebase

Safely update `main`.

When releasing a feature branch, rebase the approved feature branch onto current
`main`. When releasing directly from `main`, update it with a fast-forward-only
pull.

Resolve conflicts carefully without discarding unrelated work.

Rerun affected tests after conflict resolution.

## 5. Merge

For merge-only approval, merge into `main` using:

```text
--ff-only
```

Finish with `main` checked out.

For combined frontend merge and production-deployment approval, do not merge manually. The production script in step 7 performs the rebase, fast-forward merge, and pushes.

## 6. Versioning

If a frontend release requires a version change, update `web/package.json` and the lockfile.

Use:

* major — standout/substantial release
* minor — normal feature release
* patch — fixes and small corrections

## 7. Production Deployment

Deploy only the production targets explicitly approved.

When the owner has explicitly approved frontend production deployment, run this
from the repository root while checked out on the approved, clean source branch.
The source may be `main` or a feature branch:

```powershell
.\scripts\deploy-production.ps1 -ConfirmProduction
```

The script:

* refuses to run from a dirty working tree,
* updates `main` directly or rebases a feature branch onto it,
* runs frontend tests and the production build,
* fast-forward merges when needed and pushes `main`,
* publishes the production build to `gh-pages`, preserving `/dev/`.

Do not use this script when approval covers only a merge or only part of that combined operation.

Frontend production URL:

`https://raziber.github.io/chords-app-v5/`

The script deploys only the frontend. For backend deployment, follow the `backend-change` skill separately and only when explicitly approved.

## 8. Verify Production

Verify the actual changed behavior after deployment.

Check the visible app version when applicable.

## 9. Final Response

Report:

### Merged

Source branch, target branch, resulting commit.

### Released

Version and deployed targets, if applicable.

### Verification

Tests and production checks.

### Notes

Only important caveats.
