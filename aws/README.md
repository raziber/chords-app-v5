# Chords AWS backend

This directory is a deployable AWS SAM application. It replaces the runtime
database and edge-function responsibilities that were previously in Supabase.
The normal backend does not connect to Supabase. Offline migration tooling can
invoke the Lambda directly and therefore does not need a running Android app.

## Boundaries

The ingestion path is deliberately split into small pieces:

1. Android's hidden WebView obtains hydrated `window.UGAPP.store.page.data`
   snapshots when its runtime flow needs them. For the licensed, opt-in HTTP
   collector (`ug_only:true` search and `collect:true` ingestion), Lambda fetches
   Ultimate Guitar's static SSR page and extracts `store.page.data`. It does not
   bypass Cloudflare challenges: challenge, non-success, or incomplete responses
   return `502 UG_UNAVAILABLE`.
2. `src/domain/ug.js` parses that snapshot with the same section, chord-position,
   chord-shape, strumming, versions, and stats behavior as the existing edge
   function.
3. `src/domain/ingestion.js` normalizes the song and builds a deterministic,
   side-effect-free persistence plan.
4. `src/adapters/aws-repository.js` writes aliases and song metadata to DynamoDB,
   full content to private S3 as deterministic gzip JSON, and updates search and
   chord-shape indexes.

`createIngestionService(repository)` is the programmatic entry point. Interactive
and bulk callers use the same service. A cache probe requires only `tab_url`; a
miss/stale result is HTTP 409 with `CACHE_MISS`/`STALE_CONTENT`, after which the
caller retries with `page_data`. The opt-in HTTP collector performs that retry
itself from the static SSR snapshot; Android can continue to supply its hydrated
snapshot through the normal ingestion request.

For an IAM-authorized offline job, invoke the Lambda directly with:

```json
{
  "operation": "ingest-song",
  "tab_url": "https://tabs.ultimate-guitar.com/tab/...",
  "votes": 123,
  "page_data": { "tab": {}, "tab_view": {} }
}
```

## Data model

All tables use on-demand billing, encryption, point-in-time recovery, and retain
policies. The HTTP API is throttled to 10 requests/second with a burst of 20;
IAM-authorized bulk Lambda invocation bypasses that interactive limit.

- `Songs`: `songId` partition key. The ID is a deterministic hash of canonical
  source URL. `ArtistIndex` uses `artistKey` + `artistSongKey` for paginated
  artist-to-songs queries. The row contains queryable metadata and an S3 key,
  never the potentially >400 KB parsed payload.
- `SongAliases`: `aliasKey` partition key for canonical source-URL and UG-tab-ID
  aliases. Conditional transaction writes prevent an alias from being reassigned.
- `SongSearch`: `bucket` + `searchKey`. Title/artist word-boundary suffixes allow
  prefix queries after selecting the first-two-character bucket.
- `ChordShapes`: deterministic `shapeId`; `LookupIndex` groups normalized chord,
  instrument, and tuning. Duplicate observations increment `seen_count`.
- `UserLibrary`: `userId` + `libraryKey`; playlist and playlist-item records are
  colocated per authenticated Google `sub`. This makes a full library one query
  and ownership unforgeable at the API boundary.
- `CatalogPlaylists`: reserved for public/editorial and crawler-created lists,
  separate from user ownership and traffic.
- `IngestionState`: durable status records for retry/reporting by future bulk jobs.
- `ContentBucket`: private, encrypted, versioned S3 objects retained if the stack
  is deleted.

## HTTP contract

Every route requires a Google ID token in `Authorization: Bearer ...`. API Gateway
validates issuer and audience; Lambda uses only the validated `sub` for user data.

- `POST /songs/search` — `{query,page,next_token?,limit?}`. With `ug_only:true`, Lambda performs a licensed Ultimate Guitar title search and returns `{results,hasMore,source:"ug"}`; it accepts Chords, Tabs, Bass Tabs, and Ukulele Chords only.
- `POST /songs/ingest` — `{tab_url,votes?,page_data?}`. With `collect:true`, it probes the existing cache first, then on a miss or stale entry fetches only a strict `https://tabs.ultimate-guitar.com/tab/...` URL and ingests its SSR snapshot. It does not bypass Cloudflare challenges; unavailable or incomplete UG responses return `502` with `UG_UNAVAILABLE`.
- `POST /songs/stubs` — `{source_url,title,artist}`
- `GET /songs/{songId}` and `GET /songs/by-source?source_url=...`
- `GET /artists/{normalizedArtist}/songs?next_token=...`
- `GET /chord-shapes?chord_name=...&tuning=...&source_url=...`
- `GET /library`
- `POST /playlists`, `PATCH|DELETE /playlists/{playlistId}`
- `PUT|DELETE /playlists/{playlistId}/songs/{songId}`

The legacy `/playlists/{playlistId}/items/{songId}` spelling is also accepted.
Responses retain the Android DTO snake_case field names.

## Build and deploy

Requirements: Node.js 22, AWS SAM CLI, an AWS profile/credentials with
CloudFormation deployment permissions, and the Google OAuth web client ID used by
the Android sign-in flow.

```powershell
cd aws
npm ci
npm test
sam validate --lint
sam build
sam deploy --guided --parameter-overrides GoogleClientId=YOUR_CLIENT_ID
```

Copy `samconfig.toml.example` to the ignored `samconfig.toml` if you want checked
local defaults. Never put AWS credentials or OAuth client secrets in this tree.
After deployment, configure the Android API base URL from the `ApiUrl` stack
output.

## AWS access preflight

From the repository root, check the required `chords-app` profile before an AWS
task:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

The default check is noninteractive and uses STS without printing account or
identity details. If AWS work is needed and the check reports unavailable access,
restore it with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure
```

`-Ensure` installs AWS CLI v2 for the current user only when it is missing, then
opens `aws login --profile chords-app` only when the credentials are invalid, and
rechecks STS. It downloads the official AWS user installer and requires a valid
Amazon Authenticode signature before installation.

The future crawler should own discovery, queueing, rate limiting, and retry policy;
each fetched snapshot should end by calling the direct Lambda operation above.
That keeps crawling policy out of parsing and persistence and makes interactive
and background ingestion idempotent in exactly the same way.
