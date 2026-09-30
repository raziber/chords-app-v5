import { randomUUID } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const MAX_SONG_BYTES = 300 * 1024;
const MAX_SONG_ID_LENGTH = 180;

function personalKey(songId) { return `PERSONAL#${songId}`; }

function validateSong(songId, song) {
  if (typeof songId !== "string" || !songId.trim() || songId.length > MAX_SONG_ID_LENGTH) {
    throw Object.assign(new Error("song id is invalid"), { statusCode: 400 });
  }
  if (!song || typeof song !== "object" || Array.isArray(song) || String(song.id) !== songId) {
    throw Object.assign(new Error("song content must match the song id"), { statusCode: 400 });
  }
  const bytes = Buffer.byteLength(JSON.stringify(song), "utf8");
  if (bytes > MAX_SONG_BYTES) throw Object.assign(new Error("song content is too large"), { statusCode: 413 });
  return song;
}

/** Stores private song versions in the authenticated user's library partition. */
export async function getPersonalSong(repository, userId, songId) {
  const result = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: personalKey(songId) },
    ConsistentRead: true,
  }));
  return result.Item?.song ?? null;
}

export async function putPersonalSong(repository, userId, songId, song) {
  validateSong(songId, song);
  await repository.documentClient.send(new PutCommand({
    TableName: repository.tables.library,
    Item: { userId, libraryKey: personalKey(songId), entityType: "PERSONAL_SONG", song, updated_at: new Date().toISOString() },
  }));
  return song;
}

export async function deletePersonalSong(repository, userId, songId) {
  await repository.documentClient.send(new DeleteCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: personalKey(songId) },
  }));
}

/** Adds a private review-queue item; user identity always comes from JWT claims. */
export async function submitSongCorrection(repository, userId, songId, song) {
  validateSong(songId, song);
  if (!repository.tables.corrections) throw new Error("song corrections storage is not configured");
  const correctionId = randomUUID();
  const submittedAt = new Date().toISOString();
  await repository.documentClient.send(new PutCommand({
    TableName: repository.tables.corrections,
    Item: { correctionId, songId, submittedBy: userId, status: "PENDING", submittedAt, song },
  }));
  return { correction_id: correctionId, status: "PENDING", submitted_at: submittedAt };
}
