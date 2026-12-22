import { randomUUID } from "node:crypto";
import { BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const MAX_SONG_BYTES = 380 * 1024;
const MAX_COVER_DATA_URL_LENGTH = 180 * 1024;
const MAX_STRUMMING_PATTERNS = 20;
const VALID_STRUM_CODES = new Set([1, 2, 3, 101, 102, 103, 201, 202, 203, 1101]);
const VALID_DENOMINATORS = new Set([4, 6, 8, 12, 16, 24, 32]);
const MAX_TITLE_LENGTH = 200;
const MAX_ARTIST_LENGTH = 200;
const MAX_TONALITY_LENGTH = 20;
const MAX_TUNING_LENGTH = 60;
const MAX_CAPO = 24;
const MAX_SECTION_NAME_LENGTH = 100;
const MAX_SECTIONS = 200;
const VALID_LINE_TYPES = new Set(["chords", "lyrics", "tab", "empty"]);
const VALID_SONG_TYPES = new Set(["Chords", "Tab", "Bass", "Ukulele"]);
const VALID_SOURCE_FONTS = new Set(["roboto-mono", "cousine"]);
const VALID_SONG_STATUSES = new Set(["draft", "published"]);

/** DynamoDB sort key for a user-created song inside the user's library partition. */
export function userSongKey(songId) {
  return `USER_SONG#${songId}`;
}

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function parseStatus(rawStatus) {
  if (rawStatus == null || rawStatus === "") return "published";
  if (typeof rawStatus !== "string") throw badRequest("status must be draft or published");
  const normalized = rawStatus.trim();
  if (!VALID_SONG_STATUSES.has(normalized)) throw badRequest("status must be draft or published");
  return normalized;
}

function validateOptionalInteger(value, label, min, max) {
  if (value == null || (typeof value === "string" && !value.trim())) return undefined;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw badRequest(`${label} must be an integer between ${min} and ${max}`);
  }
  return parsed;
}

function validateSections(rawSections, { allowEmpty = false } = {}) {
  if (allowEmpty && rawSections == null) return [];
  if (!Array.isArray(rawSections) || (!allowEmpty && rawSections.length === 0)) {
    throw badRequest(allowEmpty ? "sections must be an array" : "song must include at least one section");
  }
  if (rawSections.length > MAX_SECTIONS) {
    throw badRequest(`song must have at most ${MAX_SECTIONS} sections`);
  }
  let hasContent = false;
  const sections = rawSections.map((section) => {
    if (!section || typeof section !== "object" || Array.isArray(section)) {
      throw badRequest("each section must be an object");
    }
    const isInfo = section.kind === "info";
    const rawName = String(section.name ?? "").trim();
    const name = isInfo ? rawName : (rawName || "Verse");
    if (name.length > MAX_SECTION_NAME_LENGTH) {
      throw badRequest(`section name must be at most ${MAX_SECTION_NAME_LENGTH} characters`);
    }
    if (!Array.isArray(section.lines)) {
      throw badRequest("each section must include a lines array");
    }
    const lines = section.lines.map((line) => {
      if (!line || typeof line !== "object" || Array.isArray(line) || !VALID_LINE_TYPES.has(line.type)) {
        throw badRequest("section line has an invalid type");
      }
      if (line.type === "lyrics" && String(line.text ?? "").trim()) hasContent = true;
      if (line.type === "chords" && Array.isArray(line.chords) && line.chords.length > 0) hasContent = true;
      if (line.type === "tab" && ((Array.isArray(line.lines) && line.lines.length > 0) || line.staff?.strings?.length)) {
        hasContent = true;
      }
      return line;
    });
    const direction = section.direction === "ltr" || section.direction === "rtl"
      ? section.direction
      : section.ltr === true
        ? "ltr"
        : undefined;
    return {
      name,
      lines,
      ...(isInfo ? { kind: "info" } : {}),
      ...(direction ? { direction } : {}),
      ...(direction === "ltr" ? { ltr: true } : {}),
    };
  });
  if (!allowEmpty && !hasContent) {
    throw badRequest("song content is required");
  }
  return sections;
}

/** Validates an optional uploaded cover stored as a capped image data URL. */
function validateCoverImage(rawCover) {
  if (rawCover == null || rawCover === "") return undefined;
  if (typeof rawCover !== "string" || rawCover.length > MAX_COVER_DATA_URL_LENGTH ||
      !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawCover)) {
    throw badRequest("cover image must be a jpeg, png, or webp image under the size limit");
  }
  return rawCover;
}

/** Validates optional user-authored strumming patterns using UG measure codes. */
function validateStrummings(rawStrummings) {
  if (rawStrummings == null) return undefined;
  if (!Array.isArray(rawStrummings) || rawStrummings.length > MAX_STRUMMING_PATTERNS) {
    throw badRequest(`strummings must be an array of at most ${MAX_STRUMMING_PATTERNS} patterns`);
  }
  if (rawStrummings.length === 0) return undefined;
  return rawStrummings.map((pattern) => {
    if (!pattern || typeof pattern !== "object" || Array.isArray(pattern)) {
      throw badRequest("each strumming pattern must be an object");
    }
    const part = String(pattern.part ?? "").trim();
    if (part.length > 60) throw badRequest("strumming part name is too long");
    const denominator = validateOptionalInteger(pattern.denominator, "denominator", 4, 32);
    if (!VALID_DENOMINATORS.has(denominator)) throw badRequest("denominator is not supported");
    // Absent bpm inherits the song BPM at display/playback time.
    const bpm = validateOptionalInteger(pattern.bpm, "bpm", 30, 300);
    if (!Array.isArray(pattern.measures) || pattern.measures.length === 0 || pattern.measures.length > 128 ||
        !pattern.measures.every((code) => VALID_STRUM_CODES.has(code))) {
      throw badRequest("strumming measures contain an unsupported code");
    }
    return { part, denominator, ...(bpm ? { bpm } : {}), is_triplet: pattern.is_triplet === true, measures: [...pattern.measures] };
  });
}

/** Validates input and builds a user-owned song record scoped to the authenticated caller. */
function buildUserSong(input, existing = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw badRequest("song payload must be an object");
  }
  const status = parseStatus(input.status);
  const isDraft = status === "draft";
  const title = String(input.title ?? "").trim();
  if ((!isDraft && !title) || title.length > MAX_TITLE_LENGTH) {
    throw badRequest(`title is required and must be at most ${MAX_TITLE_LENGTH} characters`);
  }
  const rawArtist = String(input.artist ?? "").trim();
  if (rawArtist.length > MAX_ARTIST_LENGTH) {
    throw badRequest(`artist must be at most ${MAX_ARTIST_LENGTH} characters`);
  }
  const artist = isDraft ? rawArtist : (rawArtist || "Original");
  const tonality = String(input.tonality ?? "").trim();
  if (tonality.length > MAX_TONALITY_LENGTH) {
    throw badRequest(`tonality must be at most ${MAX_TONALITY_LENGTH} characters`);
  }
  const tuning = String(input.tuning ?? "").trim();
  if (tuning.length > MAX_TUNING_LENGTH) {
    throw badRequest(`tuning must be at most ${MAX_TUNING_LENGTH} characters`);
  }
  const capo = validateOptionalInteger(input.capo, "capo", 0, MAX_CAPO);
  const bpm = validateOptionalInteger(input.bpm, "bpm", 30, 300);
  if (input.raw_content != null && typeof input.raw_content !== "string") {
    throw badRequest("raw_content must be text");
  }
  const rawContent = input.raw_content == null ? undefined : input.raw_content;
  const sections = validateSections(input.sections, { allowEmpty: isDraft });
  const coverImage = validateCoverImage(input.album_cover_url);
  const strummings = validateStrummings(input.strummings);
  if (isDraft && !title && !(rawContent && rawContent.trim()) && sections.length === 0) {
    throw badRequest("draft must include a title or song content");
  }
  const hasTab = sections.some((section) => section.lines.some((line) => line.type === "tab"));
  const requestedType = String(input.type ?? "").trim();
  const type = VALID_SONG_TYPES.has(requestedType) ? requestedType : (hasTab ? "Tab" : "Chords");
  const requestedFont = String(input.source_font ?? "").trim();
  const sourceFont = VALID_SOURCE_FONTS.has(requestedFont) ? requestedFont : undefined;

  const id = existing?.id || `user-${randomUUID()}`;
  const now = new Date().toISOString();
  const createdAt = existing?.created_at ?? now;
  const song = {
    id,
    title,
    artist,
    ...(tonality ? { tonality } : {}),
    ...(capo ? { capo } : {}),
    ...(bpm ? { bpm } : {}),
    ...(tuning ? { tuning } : {}),
    type,
    ...(sourceFont ? { source_font: sourceFont } : {}),
    ...(rawContent !== undefined ? { raw_content: rawContent } : {}),
    ...(coverImage ? { album_cover_url: coverImage } : {}),
    ...(strummings ? { strummings } : {}),
    sections,
    user_owned: true,
    status,
    created_at: createdAt,
    updated_at: now,
  };
  if (Buffer.byteLength(JSON.stringify(song), "utf8") > MAX_SONG_BYTES) {
    throw Object.assign(new Error("song content is too large"), { statusCode: 413 });
  }
  return song;
}

/** Creates a user-owned song or draft in the authenticated user's private library partition. */
export async function createUserSong(repository, userId, input) {
  const song = buildUserSong(input);
  await repository.documentClient.send(new PutCommand({
    TableName: repository.tables.library,
    Item: {
      userId,
      libraryKey: userSongKey(song.id),
      entityType: "USER_SONG",
      songId: song.id,
      status: song.status,
      song,
      created_at: song.created_at,
      updated_at: song.updated_at,
    },
    ConditionExpression: "attribute_not_exists(libraryKey)",
  }));
  return song;
}

/** Updates an existing user-owned song or draft after verifying partition ownership. */
export async function updateUserSong(repository, userId, songId, input) {
  if (typeof songId !== "string" || !songId.trim()) {
    throw badRequest("song id is required");
  }
  const existing = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: userSongKey(songId) },
    ConsistentRead: true,
  }));
  if (!existing.Item || existing.Item.entityType !== "USER_SONG") {
    throw Object.assign(new Error("song not found"), { statusCode: 404 });
  }
  if (existing.Item.userId != null && String(existing.Item.userId) !== String(userId)) {
    throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  }
  const existingSong = existing.Item.song ?? {};
  const song = buildUserSong(input, {
    id: existing.Item.songId ?? existingSong.id ?? songId,
    created_at: existing.Item.created_at ?? existingSong.created_at,
  });
  await repository.documentClient.send(new PutCommand({
    TableName: repository.tables.library,
    Item: {
      userId,
      libraryKey: userSongKey(song.id),
      entityType: "USER_SONG",
      songId: song.id,
      status: song.status,
      song,
      created_at: song.created_at,
      updated_at: song.updated_at,
    },
    ConditionExpression: "attribute_exists(libraryKey)",
  }));
  return song;
}

/** Loads one user-owned song from the authenticated user's library partition. */
export async function getUserSong(repository, userId, songId) {
  if (typeof songId !== "string" || !songId.trim()) return null;
  const result = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: userSongKey(songId) },
    ConsistentRead: true,
  }));
  return result.Item?.song ?? null;
}

/**
 * Deletes an owned user song or draft from the authenticated caller's library partition
 * and removes its playlist memberships, playlist ordering references, and personal overlay.
 */
export async function deleteUserSong(repository, userId, songId) {
  if (typeof songId !== "string" || !songId.trim()) {
    throw badRequest("song id is required");
  }
  const existing = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: userSongKey(songId) },
    ConsistentRead: true,
  }));
  if (!existing.Item || existing.Item.entityType !== "USER_SONG") {
    throw Object.assign(new Error("song not found"), { statusCode: 404 });
  }
  if (existing.Item.userId != null && String(existing.Item.userId) !== String(userId)) {
    throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  }

  const records = [];
  let cursor;
  do {
    const page = await repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.library,
      KeyConditionExpression: "userId = :userId",
      ExpressionAttributeValues: { ":userId": userId },
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
    }));
    records.push(...(page.Items ?? []));
    cursor = page.LastEvaluatedKey;
  } while (cursor);

  const personalLibraryKey = `PERSONAL#${songId}`;
  const dependentDeletes = records
    .filter((item) =>
      (item.entityType === "ITEM" && item.songId === songId) ||
      item.libraryKey === personalLibraryKey,
    )
    .map((item) => ({ DeleteRequest: { Key: { userId, libraryKey: item.libraryKey } } }));

  for (let offset = 0; offset < dependentDeletes.length; offset += 25) {
    let pending = dependentDeletes.slice(offset, offset + 25);
    for (let attempt = 0; pending.length > 0 && attempt < 8; attempt += 1) {
      const write = await repository.documentClient.send(new BatchWriteCommand({
        RequestItems: { [repository.tables.library]: pending },
      }));
      pending = write.UnprocessedItems?.[repository.tables.library] ?? [];
      if (pending.length > 0) await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
    }
    if (pending.length > 0) throw new Error(`DynamoDB left ${pending.length} song cleanup deletes unprocessed`);
  }

  const now = new Date().toISOString();
  const playlistsWithSong = records.filter(
    (item) => item.entityType === "PLAYLIST" && Array.isArray(item.song_order) && item.song_order.includes(songId),
  );
  for (const playlist of playlistsWithSong) {
    const revision = playlist.revision ?? 0;
    await repository.documentClient.send(new UpdateCommand({
      TableName: repository.tables.library,
      Key: { userId, libraryKey: playlist.libraryKey ?? `PLAYLIST#${playlist.playlistId}` },
      UpdateExpression: "SET song_order = :songOrder, revision = :nextRevision, updated_at = :now",
      ConditionExpression: "revision = :revision OR attribute_not_exists(revision)",
      ExpressionAttributeValues: {
        ":songOrder": playlist.song_order.filter((id) => id !== songId),
        ":revision": revision,
        ":nextRevision": revision + 1,
        ":now": now,
      },
    }));
  }

  await repository.documentClient.send(new DeleteCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: userSongKey(songId) },
    ConditionExpression: "attribute_exists(libraryKey)",
  }));
}

/** Projects a stored user-owned song record into a compact summary for GET /library. */
export function userSongSummaryDto(item) {
  const song = item.song ?? {};
  const status = (item.status ?? song.status) === "draft" ? "draft" : "published";
  return {
    id: item.songId ?? song.id,
    title: song.title || (status === "draft" ? "Untitled draft" : "Untitled"),
    artist: song.artist || "Original",
    tonality: song.tonality ?? null,
    capo: song.capo ?? null,
    tuning: song.tuning ?? null,
    bpm: song.bpm ?? null,
    album_cover_url: song.album_cover_url ?? null,
    type: song.type ?? "Chords",
    user_owned: true,
    status,
    created_at: item.created_at ?? song.created_at ?? null,
    updated_at: item.updated_at ?? song.updated_at ?? item.created_at ?? song.created_at ?? null,
  };
}
