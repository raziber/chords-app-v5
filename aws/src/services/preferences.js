import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const PREFERENCE_KEY = "PREFERENCES";
const SPACING = { chordGap: [0, 32, 6], lineGap: [0, 48, 14], sectionGap: [0, 72, 36], headingGap: [0, 48, 12], sectionEnd: [0, 72, 26] };

function displayPreferences(display) {
  if (![display?.lyrics, display?.chords].every(size => Number.isInteger(size) && size >= 12 && size <= 24)) return null;
  const spacing = {};
  for (const [key, [min, max, fallback]] of Object.entries(SPACING)) {
    const value = display[key];
    if (value == null) spacing[key] = fallback;
    else if (!Number.isInteger(value) || value < min || value > max) return null;
    else spacing[key] = value;
  }
  const heading = display.heading;
  if (heading == null) spacing.heading = 12;
  else if (!Number.isInteger(heading) || heading < 10 || heading > 32) return null;
  else spacing.heading = heading;
  return { lyrics: display.lyrics, chords: display.chords, ...spacing };
}
const fonts = { hebrew: new Set(["cousine", "assistant", "open-sans"]), latin: new Set(["roboto-mono", "inter"]) };

/** Stores only the supported account preferences in the user's existing library partition. Missing heading fields keep older clients saving. */
export async function getPreferences(repository, userId) {
  const result = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: PREFERENCE_KEY }, ConsistentRead: true }));
  return { preferences: result.Item?.preferences ?? null };
}

export async function putPreferences(repository, userId, value) {
  const { fonts: selectedFonts, display } = value ?? {};
  const recommendations = value?.recommendations;
  const normalizedDisplay = displayPreferences(display);
  const hebrew = fonts.hebrew.has(selectedFonts?.hebrew) ? selectedFonts.hebrew : null;
  const latin = fonts.latin.has(selectedFonts?.latin) ? selectedFonts.latin : null;
  const headingHebrew = selectedFonts?.headingHebrew == null ? hebrew : (fonts.hebrew.has(selectedFonts.headingHebrew) ? selectedFonts.headingHebrew : null);
  const headingLatin = selectedFonts?.headingLatin == null ? latin : (fonts.latin.has(selectedFonts.headingLatin) ? selectedFonts.headingLatin : null);
  if (!normalizedDisplay || !hebrew || !latin || !headingHebrew || !headingLatin
      || (recommendations != null && (!Number.isInteger(recommendations.discovery) || recommendations.discovery < 0 || recommendations.discovery > 100))) {
    throw Object.assign(new Error("preferences contain unsupported values"), { statusCode: 400 });
  }
  const preferences = {
    fonts: { hebrew, latin, headingHebrew, headingLatin },
    display: normalizedDisplay,
    ...(recommendations == null ? {} : { recommendations: { discovery: recommendations.discovery } }),
  };
  await repository.documentClient.send(new PutCommand({ TableName: repository.tables.library, Item: { userId, libraryKey: PREFERENCE_KEY, entityType: "PREFERENCES", preferences, updated_at: new Date().toISOString() } }));
  return { preferences };
}
