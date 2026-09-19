---

name: backend-change
description: Implement, validate, or deploy changes to the AWS SAM backend in aws/. Use for Lambda, API Gateway, DynamoDB, S3, backend authentication, Ultimate Guitar collection/parsing, or SAM infrastructure work. Do not use for frontend-only work.
---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

# Backend Change Workflow

Follow `AGENTS.md`, `aws/README.md`, and `docs/deployment.md`.

## 1. Verify AWS Access

Run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

If AWS work is required and access is unavailable:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure
```

Only trigger browser sign-in when needed.

## 2. Preserve Backend Invariants

* Tests remain independent of deployed AWS.
* Identity comes from validated API Gateway claims.
* Never trust caller-supplied user IDs.
* Never expose credentials, tokens, auth headers, private configuration, or user data.

## 3. Ultimate Guitar Rules

If touching UG behavior:

* retrieval stays Lambda-owned,
* validate URLs,
* fetch permitted static pages only,
* honor limits/timeouts,
* never bypass challenges,
* return `UG_UNAVAILABLE` for unavailable/challenged/malformed pages.

If parser output changes meaningfully, bump `CONTENT_VERSION`.

## 4. Implement

Reuse existing backend patterns.

Keep infrastructure changes focused and reproducible.

Do not manually patch production state when a proper code/migration mechanism should be used.

## 5. Validate

Run:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Add focused regression tests for changed behavior.

## 6. Build / Deploy When Required

Build:

```powershell
sam build
```

Before deployment, review the change set for:

* resource deletion,
* replacement,
* IAM changes,
* DynamoDB changes,
* S3 changes,
* API changes.

Deploy only when needed and allowed:

```powershell
sam deploy
```

## 7. Verify

Verify changed backend behavior after deployment.

Use targeted checks without exposing private data.

## 8. Final Response

Report:

### Backend change

What changed.

### Verification

Tests/checks performed.

### Deployment

Whether AWS was deployed.

### Infrastructure impact

Meaningful resource/schema/config changes.

### Notes

Only important caveats.
