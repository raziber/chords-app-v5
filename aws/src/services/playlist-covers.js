import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const MAX_BYTES = 2 * 1024 * 1024;
const formats = {
  "image/jpeg": { extension: "jpg", valid: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extension: "png", valid: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { extension: "webp", valid: (bytes) => bytes.length >= 12 && bytes.subarray(0, 4).equals(Buffer.from("RIFF")) && bytes.subarray(8, 12).equals(Buffer.from("WEBP")) },
};

const keyOf = (id) => `PLAYLIST#${id}`;
const invalid = (message) => Object.assign(new Error(message), { statusCode: 400 });
const dto = (item) => ({ id: item.playlistId, user_id: item.userId, name: item.name, description: item.description ?? "", kind: item.kind, created_at: item.created_at, updated_at: item.updated_at, cover_content_type: item.coverContentType ?? null });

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
  const { bytes, format, contentType } = bytesOf(input);
  const key = `playlist-covers/${encodeURIComponent(userId)}/${encodeURIComponent(playlistId)}/${randomUUID()}.${format.extension}`;
  await repository.s3.send(new PutObjectCommand({ Bucket: repository.contentBucket, Key: key, Body: bytes, ContentType: contentType }));
  try {
    const result = await repository.documentClient.send(new UpdateCommand({
      TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) },
      UpdateExpression: "SET coverKey = :key, coverContentType = :type, updated_at = :now",
      ExpressionAttributeValues: { ":key": key, ":type": contentType, ":now": new Date().toISOString() },
      ConditionExpression: "attribute_exists(libraryKey)", ReturnValues: "ALL_NEW",
    }));
    if (playlist.coverKey && playlist.coverKey !== key) await repository.s3.send(new DeleteObjectCommand({ Bucket: repository.contentBucket, Key: playlist.coverKey })).catch(() => undefined);
    return dto(result.Attributes);
  } catch (error) {
    await repository.s3.send(new DeleteObjectCommand({ Bucket: repository.contentBucket, Key: key })).catch(() => undefined);
    throw error;
  }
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
  if (!playlist.coverKey) return;
  await repository.documentClient.send(new UpdateCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: keyOf(playlistId) }, UpdateExpression: "REMOVE coverKey, coverContentType SET updated_at = :now", ExpressionAttributeValues: { ":now": new Date().toISOString() }, ConditionExpression: "attribute_exists(libraryKey)" }));
  await repository.s3.send(new DeleteObjectCommand({ Bucket: repository.contentBucket, Key: playlist.coverKey })).catch(() => undefined);
}
