import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { createAwsRepository, songDto } from "./adapters/aws-repository.js";
import { deterministicSongId, inferInstrument, normalizeChordName, normalizeText, normalizeTuning } from "./domain/normalize.js";
import { createIngestionService } from "./domain/ingestion.js";
import { searchSongs } from "./services/search.js";
import { createUgCollector } from "./services/ug-collector.js";
import { createTab4uClient, validateTab4uSongUrl } from "./services/tab4u-client.js";
import { getCatalogPlaylist, listCatalogPlaylists } from "./services/catalog-playlists.js";
import {
  createPlaylist,
  deletePlaylist,
  deletePlaylistItem,
  getLibrary,
  putPlaylistItem,
  reorderPlaylistItems,
  updatePlaylist,
} from "./services/library.js";
import { getPlaylistCover, putPlaylistCover, removePlaylistCover } from "./services/playlist-covers.js";
import { getSharedPlaylist, playlistAccess, setPlaylistSharing } from "./services/playlist-sharing.js";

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

function userIdOf(event) {
  const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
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

async function getArtistSongs(repository, rawArtistKey, query) {
  const key = normalizeText(decodeURIComponent(rawArtistKey));
  let cursor;
  try {
    cursor = query.next_token ? JSON.parse(Buffer.from(query.next_token, "base64url").toString("utf8")) : undefined;
  } catch {
    throw Object.assign(new Error("invalid next_token"), { statusCode: 400 });
  }
  const result = await repository.documentClient.send(new QueryCommand({
    TableName: repository.tables.songs,
    IndexName: "ArtistIndex",
    KeyConditionExpression: "artistKey = :artistKey",
    ExpressionAttributeValues: { ":artistKey": key },
    ExclusiveStartKey: cursor,
    Limit: Math.min(Math.max(Number(query.limit) || 50, 1), 100),
  }));
  return {
    songs: (result.Items ?? []).map((item) => ({
      id: item.songId, title: item.title, artist: item.artist, source_url: item.source_url,
      content_version: item.content_version ?? null, votes: item.votes ?? 0,
      album_cover_url: item.album_cover_url ?? null,
    })),
    next_token: result.LastEvaluatedKey ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64url") : null,
  };
}

export function createHandler(repository = createAwsRepository(), options = {}) {
  const ingestion = createIngestionService(repository);
  const ugCollector = createUgCollector(options);
  const tab4uClient = createTab4uClient(options);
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
        return response(200, body.ug_only === true ? await ugCollector.search(body) : await searchSongs(repository, body));
      }
      if (route === "POST /songs/ingest") {
        if (body.tab4u_collect === true) {
          const result = await tab4uClient.song(body.song_url);
          return response(200, { ...result, song: { ...result.song, id: deterministicSongId(result.song.source_url) } });
        }
        return response(200, body.collect === true ? await ugCollector.collect(body.tab_url, body.votes, ingestion) : await ingestion.ingest(body));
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
      if (route === "GET /songs/{songId}") {
        const found = await repository.getById(path.songId);
        if (!found) throw Object.assign(new Error("song not found"), { statusCode: 404 });
        return response(200, { song: publicSong(found) });
      }
      if (route === "GET /artists/{artistKey}/songs") return response(200, await getArtistSongs(repository, path.artistKey, event.queryStringParameters ?? {}));
      if (route === "GET /chord-shapes") return response(200, await getChordShapes(repository, event.queryStringParameters ?? {}));
      if (route === "GET /catalog/playlists") return response(200, await listCatalogPlaylists(repository));
      if (route === "GET /catalog/playlist") {
        const playlistId = event.queryStringParameters?.playlist_id;
        if (!playlistId) throw Object.assign(new Error("playlist_id is required"), { statusCode: 400 });
        return response(200, await getCatalogPlaylist(repository, playlistId, event.queryStringParameters ?? {}));
      }
      if (route === "GET /catalog/playlists/{playlistId}") return response(200, await getCatalogPlaylist(repository, path.playlistId, event.queryStringParameters ?? {}));
      if (route === "GET /library") return response(200, await getLibrary(repository, userId));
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
          const sourceUrl = validateTab4uSongUrl(body.song.source_url);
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
