# Autonomous dev Lambda code deployment (manual dispatch only)

The owner prefers the existing model: dev and production APIs use shared
production data. This workflow does NOT isolate, copy, query, or modify
the data configuration. It only deploys code to the existing development
Lambda after review and validation of the exact commit. The deployed dev Lambda still has
production-data read/write access through its existing runtime role.
Consequently an unsafe code change may access or change live records,
despite the CI role having no direct data-store or production-function
permissions. Treat every code application as a production-data-sensitive
change. The owner has authorized routine development code deployment without per-run approval; manual dispatch only, never push or merge-triggered. Deliberate deletion, migrations, production deployment, and unexpected or materially risky live-data changes require separate approval.

## One-time setup

Create a separate GitHub environment `chords-dev-code-apply` with deployment
branches restricted to main (no tags), without a required reviewer. Protect workflow and application source changes on main; do not authorize other branches or arbitrary pull-request code, or other workflows with this environment. Only the trusted owner account can dispatch the workflow; its authorized assistant may dispatch on its behalf for routine code-only development work. Do not bypass branch restrictions.

Reuse existing AWS GitHub OIDC provider. Create a dedicated role
`ChordsDevCodeApply` with trust scoped exactly to this repo/environment:

```json
{
  "Version":"2012-10-17",
  "Statement":[{
    "Effect":"Allow",
    "Principal":{"Federated":"arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"},
    "Action":"sts:AssumeRoleWithWebIdentity",
    "Condition":{"StringEquals":{
      "token.actions.githubusercontent.com:aud":"sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub":"repo:raziber/chords-app-v5:environment:chords-dev-code-apply"
    }}
  }]
}
```

Role has ONE inline policy, no attached managed policies, no data access,
IAM roles/policy changes, sts:AssumeRole, CloudFormation, Lambda Invoke,
Lambda configuration-update, standalone version-publication or alias APIs, or
GetFunction (which exposes the code package URL). The UpdateFunctionCode API
itself has other parameters (such as Publish and Architectures); IAM action
scoping alone cannot guarantee those are omitted. The reviewed workflow sends
only the ZIP, fresh revision and --no-publish, and verifies existing ARM64
configuration. This is another reason the exact protected workflow, SHA and
explicit main-only dispatch are essential. Replace DEV_FUNCTION_ARN with the
exact existing unqualified ARN independently verified from CloudFormation's
logical ApiFunction resource. Do not wildcard account/function/region.

```json
{
  "Version":"2012-10-17",
  "Statement":[{
    "Sid":"UpdateAndVerifyExactDevCode",
    "Effect":"Allow",
    "Action":[
      "lambda:UpdateFunctionCode",
      "lambda:GetFunctionConfiguration"
    ],
    "Resource":"DEV_FUNCTION_ARN",
    "Condition":{"StringEquals":{"aws:RequestedRegion":"eu-north-1"}}
  }]
}
```

GetFunctionConfiguration is required for optimistic revision/hash checks and
the Lambda waiter. IAM cannot restrict returned fields within this action;
the workflow queries only runtime/package/revision/hash/status fields, does
not print configuration, and does not fetch secrets. Confirm actual dev
configuration contains no sensitive plaintext values that would make this
read access unacceptable before approving the role. Simulate IAM permissions
for dev update/config and negative controls against exact production Lambda,
other functions, UpdateFunctionConfiguration, PublishVersion, InvokeFunction,
CloudFormation update, IAM PassRole and representative prod DynamoDB/S3.
Expected: only the two actions on exact dev ARN allowed. Verify resource
policies separately. The previous ChordsDevPreviewRead role remains unchanged.

Set only environment variables (identifiers; do not commit them):
- AWS_ACCOUNT_ID: actual verified account number
- AWS_ROLE_ARN: ARN of ChordsDevCodeApply
- DEV_FUNCTION_ARN: exact stack-verified Lambda function ARN, unqualified

The one-time role and environment setup and this code-only change are separate from application deployment. Merge of this setup does not trigger a deployment. Revoke trust or disable the environment if automation is paused.

## Deployment flow and review

1. Review source changes including any ingestion, auth, library, playlist,
   correction, database and S3 behavior, and reject action that could
   unexpectedly touch live data. No schema/data migration in this workflow.
2. Owner or authorized assistant opens manual workflow on main with exact
   approved commit SHA and current dev Lambda CodeSha256. Attest that the
   previous known code package/rollback path is verified, otherwise stop.
3. Build uses GitHub's ARM64 runner / Node22. The existing SAM template's
   CodeUri is AWS package root, handler src/handler.handler, runtime nodejs22.x,
   architecture arm64 and package type Zip. The packager uses exact
   package-lock dependencies; tests and syntax check run without AWS
   credentials. It packages only tracked application source and public
   dependencies, verifies the handler export, ZIP integrity and direct-upload
   size. No local configuration, tests, SAM state or secrets in package.
   No native platform/install script dependencies currently observed; future
   native modules or build lifecycle scripts require explicit packaging review.
   The public repository's Actions artifact is not a place for secrets.
4. Build publishes immutable ZIP in this run, records commit SHA and ZIP
   digest in summary. The separate apply job runs only if the credential-free build, tests, handler and artifact integrity checks passed. The dispatcher must review the exact code changes and confirm the rollback baseline before initiating the workflow.
5. Apply job does not check out code or execute repository build scripts.
   Downloads only artifact ID from that build; verifies ZIP hash before AWS
   credentials. Obtains 15-minute temporary OIDC credentials from the restricted development environment after successful build. Verifies exact dev ARN pattern and runtime/layout/status and
   old code hash; passes fresh RevisionId to prevent concurrent update.
   Updates only code of existing unqualified dev Lambda ($LATEST), with
   --no-publish (no aliases or new versions); waits for successful status and
   confirms returned deployed CodeSha256 matches exact reviewed ZIP.
   Nothing touches function config, auth, stack, data stores, API, or prod
   function. No direct data API calls. Successful hash verification is not
   a behavioral test: owner should verify dev UI and read-only behavior,
   avoid synthetic writes into live data without separate approval.

## Rollback prerequisite

The dev Lambda currently has only $LATEST, so do not assume version rollback.
Before first deployment, obtain the current
deployed code package privately via existing authenticated AWS access
(`lambda:GetFunction` returns a time-limited download URL; never expose this
URL or package to public logs/artifacts). Verify its SHA256 matches current
CodeSha256; store in private authorized local location. Do not automatically
publish a version or add backup permissions. For subsequent deployments,
retain previous verified workflow ZIP privately if needed and record commit
and CodeSha256. Public Actions artifacts have retention limits (30 days in
proposal), so not a durable backup. Exact rollback can use reviewed
manual UpdateFunctionCode with known original ZIP and fresh revision,
or dispatch a reviewed revert to prior known Git source. Rebuilding may
produce different ZIP bytes; do not claim byte-for-byte recovery. Never roll
back by copying or reverting production data. If exact prior code cannot be
recovered, stop and obtain the owner's decision before deploying.

No workflow is triggered by merging the setup itself. Routine deployments may proceed without per-run owner approval once setup and rollback baseline are verified; stop for destructive or unexpected changes.
