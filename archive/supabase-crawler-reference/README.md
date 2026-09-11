# Supabase crawler reference (archived)

These files are preserved from the pre-AWS catalog-crawling experiment. They are
not part of the running Android app or deployed AWS backend.

Useful ideas to carry into the AWS crawler:

- list traversal with persistent SQLite progress;
- conservative throttling, bounded retries, and exponential backoff;
- queue files for multiple catalog lists;
- resumable local snapshots before an upload/ingestion step.

Do not run the archived upload script against the current app: it targets a
Supabase service-role API and schemas that are no longer active. The AWS crawler
should retain the acquisition/progress parts but send normalized snapshots to
the AWS ingestion API and S3/DynamoDB instead.

For existing local SQLite catalog data, use
`migration/replay_ug_catalog_to_lambda.py`; it already sends snapshots through
the deployed AWS ingestion path without Supabase.

The former uncommitted Supabase edge-function edits supported a JSON
`SUPABASE_SECRET_KEYS` environment value with a legacy service-role fallback.
They were intentionally not retained in the live Supabase functions because
that deployment path is inactive.
