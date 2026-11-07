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

For interface layouts, prefer normal document flow and responsive flexbox or grid containers. Use spacing, alignment, and sizing instead of fixed coordinates to arrange related content so it adapts to different text lengths and screen sizes. Use absolute or fixed positioning when it serves a clear purpose, such as overlays, menus, or a full-card click target; preserve accessible, independent controls.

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

* Increment the app version for every product change, and keep `web/package-lock.json` synchronized.
* major — substantial changes that feel like a standout release
* minor — worthwhile improvements that are meaningful but not a major release
* patch — small fixes and refinements
* Choose the smallest version level that fairly describes the change; this is a scope scale, not a quality judgment.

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

For project work, start or reuse the `web/` Vite development server so the owner can review changes with live reload at `http://localhost:5173/`. Check whether the correct server is already running before starting another, leave it running when practical, and report any access or startup limitations.

Development preview:

`https://raziber.github.io/chords-app-v5/dev/`

Production:

`https://raziber.github.io/chords-app-v5/`

The owner is the only developer, and `/dev/` is their personal preview. After implementing and validating a PWA change, deploy it to `/dev/` promptly as part of completing the task; do not wait for a separate deploy request or ask for approval. Report the preview URL and any verification limits.

The `/dev/` frontend uses the `chords-app-dev` API and Lambda in `eu-north-1`; production uses `chords-app`. Both backends use the production catalog, library, playlist, search, and related DynamoDB tables and content bucket so data stays in sync. The dev correction table remains separate until the production correction table is deployed. Keep the API stacks separate and deploy dev backend changes with `scripts/review-dev-backend.ps1` so its data references remain shared.

When a feature changes both frontend and backend, validate and deploy the backend to `chords-app-dev` first, then deploy `/dev/` configured with that stack's `ApiUrl` output. Never deploy backend changes to the live `chords-app` stack without explicit approval. Production frontend deployment remains approval-gated.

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


<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- Before starting a task, check whether a relevant AWS skill is available. Load the skill with retrieve_skill and prefer its guidance over general knowledge.

### Help level

- help_level: HIGH

- help_level (required): LOW, MEDIUM, or HIGH. While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion

<!-- END AWS Agent Toolkit rules -->
