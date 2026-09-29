import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const MAX_BYTES = 2 * 1024 * 1024;
const formats = {
  "image/jpeg": { extension: "jpg", valid: (bytes) => bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9 },
  "image/png": { extension: "png", valid: (bytes) => bytes.length >= 20 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.subarray(-12).equals(Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])) },
  "image/webp": { extension: "webp", valid: (bytes) => {
    if (bytes.length < 20 || !bytes.subarray(0, 4).equals(Buffer.from("RIFF")) || !bytes.subarray(8, 12).equals(Buffer.from("WEBP")) || bytes.readUInt32LE(4) !== bytes.length - 8) return false;
    const type = bytes.subarray(12, 16).toString("ascii");
    const size = bytes.readUInt32LE(16);
    return ["VP8 ", "VP8L", "VP8X"].includes(type) && 20 + size + (size % 2) <= bytes.length;
  } },
};

const keyOf = (id) => `PLAYLIST#${id}`;
const invalid = (message) => Object.assign(new Error(message), { statusCode: 400 });
const dto = (item) => ({ id: item.playlistId, user_id: item.userId, name: item.name, description: item.description ?? "", kind: item.kind, created_at: item.created_at, updated_at: item.updated_at, cover_content_type: item.coverContentType ?? null, cover_revision: item.coverRevision ?? null });

async function playlistOf(repository, userId, playlistId) {
  const result = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) }, ConsistentRead: true }));
  if (!result.Item) throw Object.assign(new Error("playlist not found"), { statusCode: 404 });
  if (result.Item.kind !== "user") throw invalid("Only user playlists can have custom covers");
  return result.Item;
}

function bytesOf(input) {
  if (!input || typeof input.content_type !== "string" || typeof input.data !== "string") throw invalid("cover content_type and data are required");
  const format = formats[input.content_type];
  if (!format) throw invalid("cover must be a JPEG, PNG, or WebP image");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data) || input.data.length % 4 !== 0) throw invalid("cover data must be base64");
  const bytes = Buffer.from(input.data, "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) throw invalid("cover must be no more than 2 MiB");
  if (!format.valid(bytes)) throw invalid("cover content does not match its declared type");
  return { bytes, format, contentType: input.content_type };
}

/** Stores private user-playlist artwork only after owner and binary validation. */
export async function putPlaylistCover(repository, userId, playlistId, input) {
  const playlist = await playlistOf(repository, userId, playlistId);
  if (playlist.coverCleanupKey) await deleteCoverObject(repository, playlist.coverCleanupKey, "previous cover");
  const { bytes, format, contentType } = bytesOf(input);
  const key = `playlist-covers/${encodeURIComponent(userId)}/${encodeURIComponent(playlistId)}/${randomUUID()}.${format.extension}`;
  const revision = randomUUID();
  await repository.s3.send(new PutObjectCommand({ Bucket: repository.contentBucket, Key: key, Body: bytes, ContentType: contentType }));
  let result;
  try {
    result = await repository.documentClient.send(new UpdateCommand({
      TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) },
      UpdateExpression: "SET coverKey = :key, coverContentType = :type, coverRevision = :revision, coverCleanupKey = :cleanup, updated_at = :now",
      ExpressionAttributeValues: { ":key": key, ":type": contentType, ":revision": revision, ":cleanup": playlist.coverKey ?? null, ":now": new Date().toISOString(), ...(playlist.coverKey ? { ":oldKey": playlist.coverKey, ":oldRevision": playlist.coverRevision } : {}) },
      ConditionExpression: playlist.coverKey ? "attribute_exists(libraryKey) AND coverKey = :oldKey AND coverRevision = :oldRevision" : "attribute_exists(libraryKey) AND attribute_not_exists(coverKey) AND attribute_not_exists(coverRevision)", ReturnValues: "ALL_NEW",
    }));
  } catch (error) {
    await deleteCoverObject(repository, key, "uncommitted cover");
    throw error;
  }
  if (playlist.coverKey && playlist.coverKey !== key) await deleteCoverObject(repository, playlist.coverKey, "replaced cover");
  if (playlist.coverKey) await repository.documentClient.send(new UpdateCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) }, UpdateExpression: "REMOVE coverCleanupKey", ConditionExpression: "coverKey = :key AND coverRevision = :revision", ExpressionAttributeValues: { ":key": key, ":revision": revision } }));
  return dto(result.Attributes);
}

export async function getPlaylistCover(repository, userId, playlistId) {
  const playlist = await playlistOf(repository, userId, playlistId);
  if (!playlist.coverKey || !playlist.coverContentType) throw Object.assign(new Error("playlist cover not found"), { statusCode: 404 });
  const object = await repository.s3.send(new GetObjectCommand({ Bucket: repository.contentBucket, Key: playlist.coverKey }));
  const bytes = typeof object.Body?.transformToByteArray === "function" ? Buffer.from(await object.Body.transformToByteArray()) : Buffer.concat(await (async () => { const chunks = []; for await (const chunk of object.Body) chunks.push(chunk); return chunks; })());
  return { bytes, contentType: playlist.coverContentType };
}

export async function removePlaylistCover(repository, userId, playlistId) {
  const playlist = await playlistOf(repository, userId, playlistId);
  if (playlist.coverCleanupKey) await deleteCoverObject(repository, playlist.coverCleanupKey, "previous cover");
  if (!playlist.coverKey) return;
  await deleteCoverObject(repository, playlist.coverKey, "cover");
  await repository.documentClient.send(new UpdateCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) }, UpdateExpression: "REMOVE coverKey, coverContentType, coverRevision, coverCleanupKey SET updated_at = :now", ExpressionAttributeValues: { ":now": new Date().toISOString(), ":key": playlist.coverKey, ":revision": playlist.coverRevision }, ConditionExpression: "coverKey = :key AND coverRevision = :revision" }));
}

async function deleteCoverObject(repository, key, label) {
  try { await repository.s3.send(new DeleteObjectCommand({ Bucket: repository.contentBucket, Key: key })); }
  catch (error) { throw Object.assign(new Error(`Could not delete ${label}`), { cause: error }); }
}
