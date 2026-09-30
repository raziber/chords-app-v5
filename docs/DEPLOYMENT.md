# Deployment

This document defines the deployment environments and release safety rules for the Chords app.

It is operational documentation. Repository-wide behavioral rules remain in `AGENTS.md`.

---

## Frontend Environments

### Development Preview

URL:

`https://raziber.github.io/chords-app-v5/dev/`

This is the default review environment for frontend/PWA changes.

After a PWA change has:

* been implemented,
* passed relevant tests,
* passed `npm run build`,
* been committed,

it should normally be deployed to `/dev/` so the owner can test it.

The exact frontend build and publishing procedure is documented in:

`web/README.md`

### Development Backend

The `/dev/` frontend uses the isolated SAM stack `chords-app-dev` in `eu-north-1`. It has its own API, Lambda, DynamoDB tables, and S3 bucket. Its data is separate from production. The production frontend continues to use the live `chords-app` backend.

When a change includes backend work, deploy and verify it on `chords-app-dev` before publishing the frontend. Use that stack's `ApiUrl` output when running the preview deployment. Never deploy backend changes to the live `chords-app` stack without explicit approval.

---

## Production Frontend

URL:

`https://raziber.github.io/chords-app-v5/`

Do not deploy to the production root unless the owner explicitly approves production deployment.

Successful tests do not constitute approval.

Successful `/dev/` review does not automatically constitute production approval.

Merge approval and production-deployment approval should be treated as separate unless the owner clearly requests both.

---

## Frontend Validation Before Preview Deployment

Run:

```powershell
cd web
npm test
npm run build
```

Additional targeted tests should be run when relevant.

Do not deploy a known-broken build to `/dev/`.

---

## Frontend Versioning

`web/package.json` is the app-version source of truth.

Keep the lockfile synchronized whenever the package version changes.

Use:

* **major** — standout or substantial product releases
* **minor** — ordinary feature improvements
* **patch** — bug fixes and small corrections

Do not bump the version merely because development work occurred.

Version changes should correspond to an actual release when appropriate.

The app version must remain visible in the UI.

---

# AWS Access

Before AWS-related work, verify access with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

This check may be run at session initialization as required by repository workflow.

If AWS work is actually required and the check reports unavailable or expired access, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure
```

Complete browser authentication if prompted.

Do not trigger AWS sign-in unnecessarily for frontend-only work.

If the environment blocks access to the installed AWS CLI or configured profile, use the necessary permission escalation rather than changing the project's AWS configuration.

---

# Backend Validation

Before deploying backend changes:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Backend tests should remain independent of deployed infrastructure.

---

# Backend Build and Deployment

When deployment is required:

```powershell
cd aws
sam build
sam deploy
```

Use the existing SAM configuration and repository workflow.

Do not invent a parallel deployment mechanism.

---

## Review AWS Changes Before Applying

Review the generated SAM/CloudFormation change set before applying it.

Pay particular attention to:

* resource deletion,
* resource replacement,
* IAM changes,
* API Gateway changes,
* DynamoDB changes,
* S3 changes,
* Lambda configuration changes,
* unexpected infrastructure creation.

Do not apply an unexpected destructive change.

If the change set does not match the intended task, stop and investigate.

---

# Production Safety

Treat the live AWS backend and production frontend as protected environments.

Do not:

* deploy production without explicit approval,
* delete or replace production resources casually,
* mutate production data unnecessarily,
* expose credentials or private configuration,
* manually modify production state when the change should be reproducible from code,
* bypass existing migration/update mechanisms,
* disable security controls merely to simplify deployment.

Schema or persistent-data changes should be:

* deliberate,
* reproducible,
* backward-compatible where practical,
* tested before production use where practical.

---

# Frontend Preview Workflow

Install the local PowerShell convenience commands once:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-deploy-commands.ps1
```

New PowerShell sessions can then run `deploy-dev` or `deploy-prod` from any
working directory. `deploy-prod` supports a clean `main` branch as well as the
feature-branch merge workflow. Both commands use the checked-in deployment
scripts and retain their validation and production-confirmation safeguards.

For Bash terminals, install the repository's command directory in `PATH`:

```bash
bash scripts/install-deploy-commands.sh
source ~/.bashrc
```

Then run `deploy-dev` or `deploy-prod` from any directory. These entrypoints
call the same PowerShell workflows, so Bash environments also need `pwsh`.
When validating a feature against an isolated backend, pass its API URL to the
development deployment, for example `deploy-dev -ApiBaseUrl https://...` in
PowerShell or `scripts/deploy-dev -ApiBaseUrl https://...` in Bash. Without an
override, builds continue to use `AWS_API_BASE_URL` from `local.properties`.

For a backend change, use the existing `chords-app-dev` stack and the Google
web client ID from ignored `local.properties`. Review the SAM change set before
applying it, then retrieve its API URL with:

```bash
aws cloudformation describe-stacks \
  --stack-name chords-app-dev \
  --region eu-north-1 \
  --profile chords-app \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue | [0]' \
  --output text
```

Pass that URL to the preview deployment so the published frontend and backend
stay on the same development stack.

For normal PWA work:

1. Implement on a feature branch.
2. Add/update relevant tests.
3. Run frontend validation.
4. Review the final diff.
5. Commit coherent work.
6. Deploy the branch/source to `/dev/`.
7. Tell the owner exactly how to test the change.
8. Wait for explicit approval before merge.
9. Do not deploy production unless explicitly approved.

---

# Production Release Workflow

Production release work should use:

`skills/release/SKILL.md`

That workflow covers:

* final validation,
* updating `main`,
* rebasing the feature branch,
* `--ff-only` merge,
* versioning where appropriate,
* production deployment,
* post-deployment verification.

---

# Backend Change Workflow

AWS/backend implementation and deployment work should use:

`skills/backend-change/SKILL.md`

That workflow covers:

* AWS access,
* backend invariants,
* Ultimate Guitar restrictions,
* validation,
* SAM build,
* change-set review,
* deployment,
* post-deployment verification.

---

# Rollback Principle

If a deployment introduces a serious regression:

* prefer reverting to the last known-good source state,
* use the repository's normal deployment mechanism,
* preserve evidence needed to diagnose the failure,
* do not apply undocumented production-only patches unless absolutely necessary.

Any emergency change should be brought back into source control immediately so the repository remains the source of truth.
