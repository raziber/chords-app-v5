import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const PREFERENCE_KEY = "PREFERENCES";
const DEFAULTS = { fonts: { hebrew: "cousine", latin: "roboto-mono" }, display: { lyrics: 15, chords: 15 } };
const fonts = { hebrew: new Set(["cousine", "assistant", "open-sans"]), latin: new Set(["roboto-mono", "inter"]) };

/** Stores only the supported account preferences in the user's existing library partition. */
export async function getPreferences(repository, userId) {
  const result = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: PREFERENCE_KEY }, ConsistentRead: true }));
  return { preferences: result.Item?.preferences ?? null };
}

export async function putPreferences(repository, userId, value) {
  const { fonts: selectedFonts, display } = value ?? {};
  const recommendations = value?.recommendations;
  if (!selectedFonts || !display || !fonts.hebrew.has(selectedFonts.hebrew) || !fonts.latin.has(selectedFonts.latin)
      || ![display.lyrics, display.chords].every(size => Number.isInteger(size) && size >= 12 && size <= 24)
      || (recommendations != null && (!Number.isInteger(recommendations.discovery) || recommendations.discovery < 0 || recommendations.discovery > 100))) {
    throw Object.assign(new Error("preferences contain unsupported values"), { statusCode: 400 });
  }
  const preferences = {
    fonts: { hebrew: selectedFonts.hebrew, latin: selectedFonts.latin },
    display: { lyrics: display.lyrics, chords: display.chords },
    ...(recommendations == null ? {} : { recommendations: { discovery: recommendations.discovery } }),
  };
  await repository.documentClient.send(new PutCommand({ TableName: repository.tables.library, Item: { userId, libraryKey: PREFERENCE_KEY, entityType: "PREFERENCES", preferences, updated_at: new Date().toISOString() } }));
  return { preferences };
}
