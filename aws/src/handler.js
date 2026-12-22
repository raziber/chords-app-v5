import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { createAwsRepository, songDto } from "./adapters/aws-repository.js";
import { artistKey, deterministicSongId, inferInstrument, normalizeChordName, normalizeText, normalizeTuning } from "./domain/normalize.js";
import { buildTab4uIngestionPlan, createIngestionService, TAB4U_CONTENT_VERSION } from "./domain/ingestion.js";
import { searchSongs } from "./services/search.js";
import { createUgCollector, validateUgTabUrl } from "./services/ug-collector.js";
import { createTab4uClient, validateTab4uSongUrl } from "./services/tab4u-client.js";
import { getCatalogPlaylist, listCatalogPlaylists } from "./services/catalog-playlists.js";
import {
  createPlaylist,
  deletePlaylist,
  deletePlaylistItem,
  getLibrary,
  removeSavedArtist,
  saveArtist,
  putPlaylistItem,
  reorderPlaylistItems,
  updatePlaylist,
} from "./services/library.js";
import { getPlaylistCover, putPlaylistCover, removePlaylistCover } from "./services/playlist-covers.js";
import { getPreferences, putPreferences } from "./services/preferences.js";
import { getSharedPlaylist, playlistAccess, removeSavedPlaylist, saveSharedPlaylist, setPlaylistSharing } from "./services/playlist-sharing.js";
import { deletePersonalSong, getPersonalSong, putPersonalSong, submitSongCorrection } from "./services/personal-songs.js";
import { createUserSong, deleteUserSong, getUserSong, updateUserSong } from "./services/user-songs.js";

let defaultRepository;
let defaultHandler;

function response(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: body == null ? "" : JSON.stringify(body),
  };
}

function bodyOf(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error("request body must be valid JSON"), { statusCode: 400 }); }
}

/** Resolves a library key exclusively from API Gateway's validated identity claims. */
export function userIdOf(event) {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (process.env.COGNITO_ISSUER) {
    if (claims?.iss !== process.env.COGNITO_ISSUER) throw Object.assign(new Error('authenticated issuer is invalid'), { statusCode: 401 });
    // Cognito generates federated Google usernames from the provider name and Google subject.
    const match = typeof claims['cognito:username'] === 'string' ? /^Google_(\d+)$/.exec(claims['cognito:username']) : null;
    if (!match || claims.token_use !== 'id') throw Object.assign(new Error('verified Google identity is missing'), { statusCode: 401 });
    return match[1];
  }
  const sub = claims?.sub;
  if (!sub) throw Object.assign(new Error("authenticated subject is missing"), { statusCode: 401 });
  return String(sub);
}

function routeOf(event) {
  if (event.routeKey && event.routeKey !== "$default") return event.routeKey;
  return `${event.requestContext?.http?.method ?? ""} ${event.rawPath ?? ""}`;
}

function publicSong(found) {
  if (!found.content) return songDto(found.metadata);
  return {
    ...found.content,
    id: found.metadata.songId,
    ug_tab_id: found.content.ug_tab_id ?? found.metadata.ug_tab_id ?? null,
  };
}

async function getChordShapes(repository, query) {
  const chordName = normalizeChordName(query.chord_name);
  if (!chordName) throw Object.assign(new Error("chord_name is required"), { statusCode: 400 });
  const instrument = query.instrument || inferInstrument(query.source_url);
  const tuning = normalizeTuning(query.tuning);
  const lookupKey = `${chordName}|${instrument}|${normalizeText(tuning)}`;
  const result = await repository.documentClient.send(new QueryCommand({
    TableName: repository.tables.shapes,
    IndexName: "LookupIndex",
    KeyConditionExpression: "lookupKey = :lookupKey",
    ExpressionAttributeValues: { ":lookupKey": lookupKey },
    Limit: Math.min(Math.max(Number(query.limit) || 20, 1), 100),
    ScanIndexForward: false,
  }));
  return {
    shapes: (result.Items ?? [])
      .sort((left, right) => (right.seen_count ?? 0) - (left.seen_count ?? 0) || left.shape_key.localeCompare(right.shape_key))
      .map((item) => ({
      id: item.source_shape_id ?? "",
      frets: item.frets ?? [],
      fingers: item.fingers ?? [],
      fret: item.base_fret ?? 0,
      type: item.shape_type ?? "",
      note_index: item.note_index ?? null,
      notes: item.notes ?? [],
      list_capos: item.list_capos ?? [],
      base_display_note: item.base_display_note ?? "",
    })),
  };
}

async function getArtistSongs(repository, rawArtistKey, query, ugCollector, tab4uClient) {
  let key = artistKey(decodeURIComponent(rawArtistKey));
  let name = String(query.artist_name ?? "").trim() || decodeURIComponent(rawArtistKey).replaceAll("+", " ");
  let cursor = {};
  try {
    cursor = query.next_token ? JSON.parse(Buffer.from(query.next_token, "base64url").toString("utf8")) : {};
    if (!cursor || typeof cursor !== "object" || Array.isArray(cursor)) throw new Error("cursor must be an object");
  } catch {
    throw Object.assign(new Error("invalid next_token"), { statusCode: 400 });
  }
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
  const catalogKey = cursor.catalog ?? null;
  const sources = { catalog: { status: "ok" }, ug: { status: "not_found", artist_url: null, page: cursor.ug ?? 1, next_page: null }, tab4u: { status: "not_found", artist_url: null, page: cursor.tab4u ?? 0, next_page: null } };
  let profile;
  if (typeof repository.getArtistProfile === "function") {
    try { profile = await repository.getArtistProfile(key); }
    catch { profile = null; }
  }
  key = profile?.artistKey ?? key;
  if (normalizeText(name) !== key && !profile?.aliases?.some((alias) => normalizeText(alias) === normalizeText(name))) name = profile?.name || decodeURIComponent(rawArtistKey).replaceAll("+", " ");
  const providerUrls = profile?.providerUrls ?? {};
  const resolved = { ...providerUrls };
  const discoveredAliases = [];
  const discovery = await Promise.allSettled([
    resolved.ug ? Promise.resolve(null) : ugCollector.discoverArtist(name),
    resolved.tab4u ? Promise.resolve(null) : tab4uClient.discoverArtist(name),
  ]);
  for (const [index, source] of ["ug", "tab4u"].entries()) {
    const candidate = discovery[index];
    if (candidate.status === "fulfilled" && candidate.value?.artist_url) {
      resolved[source] = candidate.value.artist_url;
      if (normalizeText(candidate.value.name) === key) discoveredAliases.push(candidate.value.name);
    }
    else if (candidate.status === "rejected") sources[source] = { ...sources[source], status: "unavailable", error: candidate.reason?.code ?? (source === "ug" ? "UG_UNAVAILABLE" : "TAB4U_UNAVAILABLE") };
  }
  if ((resolved.ug || resolved.tab4u) && typeof repository.upsertArtistProfile === "function") {
    try { profile = await repository.upsertArtistProfile({ artistKey: key, name: profile?.name || name, aliases: [...(profile?.aliases ?? []), ...discoveredAliases], ugUrl: resolved.ug, tab4uUrl: resolved.tab4u }); }
    catch { /* Provider results stay available when artist metadata persistence is temporarily unavailable. */ }
  }

  const resultsBySource = await Promise.allSettled([
    repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.songs, IndexName: "ArtistIndex", KeyConditionExpression: "artistKey = :artistKey",
      ExpressionAttributeValues: { ":artistKey": key }, ExclusiveStartKey: catalogKey ?? undefined, Limit: limit,
    })),
    resolved.ug ? ugCollector.artist(resolved.ug, cursor.ug ?? 1) : Promise.resolve(null),
    resolved.tab4u ? tab4uClient.artist(resolved.tab4u, cursor.tab4u ?? 0) : Promise.resolve(null),
  ]);
  const catalog = resultsBySource[0];
  if (catalog.status === "rejected") sources.catalog = { status: "unavailable", error: "CATALOG_UNAVAILABLE" };
  const collection = [];
  if (catalog.status === "fulfilled") {
    for (const item of catalog.value?.Items ?? []) collection.push({ id: item.songId, title: item.title, artist: item.artist, source_url: item.source_url, search_source: "catalog", content_version: item.content_version ?? null, votes: item.votes ?? 0, album_cover_url: item.album_cover_url ?? null });
  }
  const catalogNext = catalog.status === "fulfilled" ? catalog.value?.LastEvaluatedKey ?? null : catalogKey;
  const providerNext = { catalog: catalogNext, ug: null, tab4u: null };
  for (const [index, source] of [[1, "ug"], [2, "tab4u"]]) {
    const request = resultsBySource[index];
    if (request.status === "rejected") {
      sources[source] = { ...sources[source], status: "unavailable", artist_url: resolved[source] ?? null, error: request.reason?.code ?? (source === "ug" ? "UG_UNAVAILABLE" : "TAB4U_UNAVAILABLE") };
      providerNext[source] = cursor[source] ?? (source === "ug" ? 1 : 0);
      continue;
    }
    const page = request.value;
    if (!page) continue;
    const songs = page.songs ?? [];
    const knownArtistNames = new Set([key, ...(profile?.aliases ?? []).map(normalizeText)]);
    if (!knownArtistNames.has(normalizeText(page.name))) {
      sources[source] = { ...sources[source], status: "unavailable", artist_url: page.artist_url ?? resolved[source] ?? null, error: "ARTIST_MISMATCH" };
      providerNext[source] = null;
      continue;
    }
    const eligible = source === "ug" ? songs.filter((song) => ["chords", "ukulele chords"].includes(String(song.type).toLowerCase())) : songs;
    collection.push(...eligible.map((song) => ({
      id: deterministicSongId(song.source_url), provider_id: song.id, title: song.title, artist: song.artist,
      source_url: song.source_url, search_source: source === "ug" ? "ultimate-guitar" : "tab4u",
      votes: song.votes ?? 0, album_cover_url: song.album_cover_url ?? null,
    })));
    const nextPage = page.nextPage;
    sources[source] = { status: songs.length ? "ok" : "not_found", artist_url: page.artist_url, page: page.page, next_page: nextPage };
    providerNext[source] = nextPage;
  }
  const dedupedByUrl = new Map();
  for (const song of collection) {
    const existing = dedupedByUrl.get(song.source_url);
    if (!existing) {
      dedupedByUrl.set(song.source_url, { ...song, source_attributions: song.source_attributions ?? [song.search_source] });
      continue;
    }
    existing.source_attributions = [...new Set([...(existing.source_attributions ?? [existing.search_source]), ...(song.source_attributions ?? [song.search_source])])];
  }
  const deduped = [...dedupedByUrl.values()];
  const hasMore = Boolean(providerNext.catalog || providerNext.ug || providerNext.tab4u);
  const nextToken = hasMore ? Buffer.from(JSON.stringify(providerNext)).toString("base64url") : null;
  return {
    artist: { key, name: profile?.name || name, aliases: profile?.aliases ?? [] },
    results: deduped,
    next_token: nextToken,
    sources,
    partial: Object.values(sources).some((source) => source.status === "unavailable"),
  };
}

export function createHandler(repository = createAwsRepository(), options = {}) {
  const ingestion = createIngestionService(repository);
  const ugCollector = createUgCollector(options);
  const tab4uClient = createTab4uClient(options);
  const saveProviderArtist = async ({ name, ugUrl, tab4uUrl }) => {
    const safeName = String(name ?? "").trim();
    const key = artistKey(safeName);
    if (!safeName || !key || typeof repository.upsertArtistProfile !== "function") return;
    try { await repository.upsertArtistProfile({ artistKey: key, name: safeName, aliases: [safeName], ugUrl, tab4uUrl }); }
    catch { /* Search and song collection do not depend on artist metadata persistence. */ }
  };
  return async (event) => {
    // Direct invocation is used by offline migration/replay jobs and never
    // requires the API authorizer envelope. IAM controls who may invoke it.
    // Keep it outside the HTTP error conversion so Lambda reports FunctionError.
    if (event?.operation === "ingest-song") return ingestion.ingest(event);
    try {
      const route = routeOf(event);
      const body = ["POST", "PUT", "PATCH"].includes(event.requestContext?.http?.method) ? bodyOf(event) : {};
      const userId = userIdOf(event);
      const path = event.pathParameters ?? {};
      const query = event.queryStringParameters ?? {};
      const ownerOf = async (playlistId, action = "edit") => {
        const ownerId = query.owner_id ?? userId;
        await playlistAccess(repository, userId, ownerId, playlistId, query.share_id, action);
        return ownerId;
      };

      if (route === "POST /songs/search") {
        if (body.tab4u_only === true) return response(200, await tab4uClient.searchSongs(body.query));
        if (body.ug_only === true) {
          const result = await ugCollector.search(body);
          await Promise.all(result.results.filter((song) => song.artist_url).map((song) => saveProviderArtist({ name: song.artist, ugUrl: song.artist_url })));
          return response(200, result);
        }
        return response(200, await searchSongs(repository, body));
      }
      if (route === "POST /songs/ingest") {
        if (body.tab4u_collect === true) {
          const sourceUrl = validateTab4uSongUrl(body.song_url);
          const cached = await repository.getBySourceUrl(sourceUrl);
          if (cached?.content && cached.metadata?.content_version === TAB4U_CONTENT_VERSION && cached.metadata?.ingestion_complete !== false) {
            return response(200, { song: publicSong(cached), source: "tab4u" });
          }
          const result = await tab4uClient.song(sourceUrl);
          const plan = buildTab4uIngestionPlan(result.song, cached?.metadata);
          await repository.persist(plan);
          if (result.song.artist_url) await saveProviderArtist({ name: result.song.artist, tab4uUrl: result.song.artist_url });
          return response(200, { song: plan.song, source: "tab4u" });
        }
        const result = body.collect === true ? await ugCollector.collect(body.tab_url, body.votes, ingestion) : await ingestion.ingest(body);
        if (result.artist_profile?.artist_url) await saveProviderArtist({ name: result.artist_profile.name, ugUrl: result.artist_profile.artist_url });
        return response(200, result);
      }
      if (route === "POST /songs/stubs") {
        if (!body.source_url || !body.title || !body.artist) throw Object.assign(new Error("source_url, title, and artist are required"), { statusCode: 400 });
        return response(200, await repository.upsertStub(body));
      }
      if (route === "GET /songs/by-source") {
        const sourceUrl = event.queryStringParameters?.source_url;
        if (!sourceUrl) throw Object.assign(new Error("source_url is required"), { statusCode: 400 });
        const found = await repository.getBySourceUrl(sourceUrl);
        if (!found) throw Object.assign(new Error("song not found"), { statusCode: 404 });
        return response(200, { song: publicSong(found) });
      }
      if (route === "POST /songs") return response(201, { song: await createUserSong(repository, userId, body.song ?? body) });
      if (route === "PUT /songs/{songId}") return response(200, { song: await updateUserSong(repository, userId, path.songId, body.song ?? body) });
      if (route === "DELETE /songs/{songId}") { await deleteUserSong(repository, userId, path.songId); return response(204, null); }
      if (route === "GET /songs/{songId}") {
        const found = await repository.getById(path.songId);
        if (found) return response(200, { song: publicSong(found) });
        const userSong = repository.tables?.library && repository.documentClient
          ? await getUserSong(repository, userId, path.songId)
          : null;
        if (userSong) return response(200, { song: userSong });
        throw Object.assign(new Error("song not found"), { statusCode: 404 });
      }
      if (route === "GET /songs/{songId}/personal") return response(200, { song: await getPersonalSong(repository, userId, path.songId) });
      if (route === "PUT /songs/{songId}/personal") return response(200, { song: await putPersonalSong(repository, userId, path.songId, body.song) });
      if (route === "DELETE /songs/{songId}/personal") { await deletePersonalSong(repository, userId, path.songId); return response(204, null); }
      if (route === "POST /songs/{songId}/corrections") return response(201, await submitSongCorrection(repository, userId, path.songId, body.song));
      if (route === "GET /artists/{artistKey}/songs") return response(200, await getArtistSongs(repository, path.artistKey, event.queryStringParameters ?? {}, ugCollector, tab4uClient));
      if (route === "GET /chord-shapes") return response(200, await getChordShapes(repository, event.queryStringParameters ?? {}));
      if (route === "GET /catalog/playlists") return response(200, await listCatalogPlaylists(repository));
      if (route === "GET /catalog/playlist") {
        const playlistId = event.queryStringParameters?.playlist_id;
        if (!playlistId) throw Object.assign(new Error("playlist_id is required"), { statusCode: 400 });
        return response(200, await getCatalogPlaylist(repository, playlistId, event.queryStringParameters ?? {}));
      }
      if (route === "GET /catalog/playlists/{playlistId}") return response(200, await getCatalogPlaylist(repository, path.playlistId, event.queryStringParameters ?? {}));
      if (route === "GET /library") return response(200, await getLibrary(repository, userId));
      if (route === "POST /library/saved-playlists") return response(201, await saveSharedPlaylist(repository, userId, body.share_id));
      if (route === "DELETE /library/saved-playlists/{shareId}") { await removeSavedPlaylist(repository, userId, path.shareId); return response(204, null); }
      if (route === "PUT /artists/{artistKey}/saved") return response(200, await saveArtist(repository, userId, { key: decodeURIComponent(path.artistKey), name: body.name }));
      if (route === "DELETE /artists/{artistKey}/saved") { await removeSavedArtist(repository, userId, decodeURIComponent(path.artistKey)); return response(204, null); }
      if (route === "GET /preferences") return response(200, await getPreferences(repository, userId));
      if (route === "PUT /preferences") return response(200, await putPreferences(repository, userId, body));
      if (route === "GET /shared-playlists/{shareId}") return response(200, await getSharedPlaylist(repository, userId, path.shareId));
      if (route === "PUT /playlists/{playlistId}/sharing") return response(200, await setPlaylistSharing(repository, userId, path.playlistId, body));
      if (route === "GET /playlists/{playlistId}/cover") {
        const cover = await getPlaylistCover(repository, await ownerOf(path.playlistId, "view"), path.playlistId);
        return { statusCode: 200, headers: { "content-type": cover.contentType, "cache-control": "no-store" }, isBase64Encoded: true, body: cover.bytes.toString("base64") };
      }
      if (route === "POST /playlists") return response(201, await createPlaylist(repository, userId, body));
      if (route === "PUT /playlists/{playlistId}/cover") return response(200, await putPlaylistCover(repository, await ownerOf(path.playlistId), path.playlistId, body));
      if (route === "DELETE /playlists/{playlistId}/cover") { await removePlaylistCover(repository, await ownerOf(path.playlistId), path.playlistId); return response(204, null); }
      if (route === "PATCH /playlists/{playlistId}") return response(200, await updatePlaylist(repository, await ownerOf(path.playlistId), path.playlistId, body));
      if (route === "PUT /playlists/{playlistId}/order") return response(200, await reorderPlaylistItems(repository, await ownerOf(path.playlistId), path.playlistId, body));
      if (route === "DELETE /playlists/{playlistId}") {
        await ownerOf(path.playlistId, "owner");
        await deletePlaylist(repository, userId, path.playlistId);
        return response(204, null);
      }
      if (route === "PUT /playlists/{playlistId}/songs/{songId}" || route === "PUT /playlists/{playlistId}/items/{songId}") {
        const ownerId = await ownerOf(path.playlistId);
        if (body.song) {
          const provider = body.song.search_source ?? "tab4u";
          if (provider !== "tab4u" && provider !== "ultimate-guitar") throw Object.assign(new Error("song search_source must be tab4u or ultimate-guitar"), { statusCode: 400 });
          const sourceUrl = provider === "ultimate-guitar" ? validateUgTabUrl(body.song.source_url) : validateTab4uSongUrl(body.song.source_url);
          if (deterministicSongId(sourceUrl) !== path.songId) throw Object.assign(new Error("song id does not match source_url"), { statusCode: 400 });
          if (!String(body.song.title ?? "").trim() || !String(body.song.artist ?? "").trim()) throw Object.assign(new Error("song title and artist are required"), { statusCode: 400 });
          await repository.upsertStub({ source_url: sourceUrl, title: body.song.title, artist: body.song.artist });
        }
        await putPlaylistItem(repository, ownerId, path.playlistId, path.songId);
        return response(204, null);
      }
      if (route === "DELETE /playlists/{playlistId}/songs/{songId}" || route === "DELETE /playlists/{playlistId}/items/{songId}") {
        await deletePlaylistItem(repository, await ownerOf(path.playlistId), path.playlistId, path.songId);
        return response(204, null);
      }
      return response(404, { error: "route not found" });
    } catch (error) {
      console.error(JSON.stringify({ message: error.message, name: error.name, route: routeOf(event) }));
      const conflict = error.name === "ConditionalCheckFailedException" || error.name === "TransactionCanceledException";
      return response(error.statusCode ?? (conflict ? 409 : 500), { error: error.message, code: error.code });
    }
  };
}

export async function handler(event) {
  defaultRepository ??= createAwsRepository();
  defaultHandler ??= createHandler(defaultRepository);
  return defaultHandler(event);
}
