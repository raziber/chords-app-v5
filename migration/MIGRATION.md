# Offline Supabase backup migration

This directory migrates a gzip-compressed **plain PostgreSQL SQL dump** directly to DynamoDB and S3. It does not use Supabase credentials, a running Postgres server, the Android app, or a live Supabase project.

The importer reads only `auth.identities` (only `provider=google`, and only the `user_id` → Google JWT `sub`/`provider_id` association) and these `public` tables: `songs`, `song_strummings`, `playlists`, `playlist_items`, `chord_shape_catalog`, `app_playlists`, `app_playlist_items`, `ug_raw_song_snapshots`, and `collector_*`. It deliberately skips all other COPY blocks, including `auth.users`, sessions/tokens/MFA data, vault data, Storage, and unknown schemas. Do not add those tables casually.

## AWS table contract

Provision the seven DynamoDB tables named below before applying. Attribute names are intentional; the importer uses deterministic `PutRequest`s, so an interrupted import may be rerun safely.

| Table | Partition key | Sort key | Contents |
| --- | --- | --- | --- |
| `Songs` | `songId` (S) | — | Catalog metadata; `ArtistIndex(artistKey, artistSongKey)` |
| `SongAliases` | `aliasKey` (S) | — | Canonical source URL and UG-tab-id → preserved song UUID |
| `SongSearch` | `bucket` (S) | `searchKey` (S) | Prefix-search records (`bucket` is first two normalized characters) |
| `ChordShapes` | `shapeId` (S) | — | Physical shapes; `LookupIndex(lookupKey, shapeSortKey)` |
| `UserLibrary` | `userId` (S) | `libraryKey` (S) | Google-sub-owned playlists/items |
| `CatalogPlaylists` | `catalogPlaylistId` (S) | `catalogKey` (S) | App playlists/items |
| `IngestionState` | `ingestionKey` (S) | — | Snapshot/collector object manifests |

Create the AWS SAM resources in `aws/template.yaml` (rather than hand-provisioning a differing schema). Create a private S3 bucket through that template. Every migrated song is one complete gzip `ParsedSong` document at `songs/<preserved-supabase-song-uuid>/v2.json.gz`; its DynamoDB metadata `contentKey` matches the backend's cache-read contract. It contains raw content, parsed sections, chord shapes, versions, stats, and buffered `song_strummings`. UG raw snapshots and collector rows are also gzip JSON objects under deterministic keys. Enable SSE, block public access, and grant the migration principal only this bucket and these tables. This tool does not create infrastructure or log data.

`BatchWriteItem` requests contain at most 25 records and retry unprocessed records with capped exponential backoff. DynamoDB `PutRequest`s use stable keys and S3 keys are deterministic. The local checkpoint is written only after a successful batch. Resume re-streams the backup (safe for a 4.37-GB input) and skips checkpointed rows; it never seeks or decompresses the full dump to disk.

## Run

Use Python 3.11+ and a normal AWS profile/role. Nothing is written until `--apply` is present.

```powershell
py -m pip install -r migration/requirements.txt
py migration/supabase_backup_to_dynamodb.py --backup "D:\Dev\chords-app-v5\db_cluster-27-08-2026@12-14-07.backup.gz"
py migration/supabase_backup_to_dynamodb.py --backup "D:\Dev\chords-app-v5\db_cluster-27-08-2026@12-14-07.backup.gz" --stack-name chords-app --region il-central-1 --profile chords-migration --apply
```

The first command is the required dry run: it needs no AWS credentials or deployed stack. Inspect `migration-report.json`, especially `failures`, row counts, and S3-object count. A dry run never creates or advances `migration-checkpoint.json`, so it is always safe to follow with `--apply`. During apply, `--stack-name` resolves the physical table and bucket names from the SAM stack outputs; do not guess CloudFormation-generated names. Keep the apply checkpoint to resume an interrupted run. To deliberately start another independent attempt, use a different `--migration-id`, checkpoint, and report path. `--fail-fast` stops on the first malformed allowed row; otherwise failures are listed in the report and the process exits 1.

Only playlists whose Supabase UUID appears in a Google identity row are moved into `UserLibrary`; unmapped owners are reported and never replaced with email, auth UUID, metadata, or credentials. Migration preserves Supabase song UUIDs as DynamoDB `songId` (new runtime songs use deterministic URL IDs), and preserves safe song/playlist relationships.

## If this dump cannot be parsed

The supplied backup is expected to be a gzip-wrapped plain PostgreSQL 17 dump with `COPY ... FROM stdin` blocks. If the script reports an unsupported structure, provide **a new gzip-compressed plain SQL export**, not a custom/binary dump and not a database connection:

```powershell
pg_dump --format=plain --no-owner --no-privileges --inserts=false --file=supabase-export.sql YOUR_DATABASE
gzip -9 supabase-export.sql
```

It must contain COPY blocks for only the allowlisted data above plus `auth.identities`; redact or omit every other auth/vault/storage table. If obtaining a plain export is impossible, provide one UTF-8 JSONL file per allowlisted table with a schema/column manifest. Do not provide `auth.users`, access tokens, refresh tokens, MFA factors, OAuth client secrets, vault secrets, or Storage objects.

## Replaying existing UG catalog-builder data

The separate replay script uses `docs/fetches/db/songs.sqlite` and invokes the already deployed AWS ingestion Lambda directly. It sends the backend's IAM-only direct event `{operation:"ingest-song", tab_url, votes, page_data}`. This uses exactly the deployed fetch/parser/normalization/persistence route and needs neither the app nor Supabase. It has its own rowid checkpoint and exponential retries.

```powershell
py migration/replay_ug_catalog_to_lambda.py --songs-db docs/fetches/db/songs.sqlite --function-name chords-ingest-ug --region il-central-1 --profile chords-migration
```

Run its report before rerunning. The script never calls Supabase and does not modify the SQLite database.

## Tests

```powershell
py -m unittest discover -s migration/tests -v
```

The tests use a tiny gzipped COPY fixture plus fake DynamoDB/S3 clients; no AWS account is contacted.
