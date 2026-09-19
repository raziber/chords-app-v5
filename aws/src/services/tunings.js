import { ScanCommand } from "@aws-sdk/lib-dynamodb";

/** Lists distinct tuning labels represented by catalog songs without returning song data. */
export async function listTunings(repository) {
  const tunings = new Set();
  let cursor;
  do {
    const page = await repository.documentClient.send(new ScanCommand({
      TableName: repository.tables.songs,
      ProjectionExpression: "tuning",
      ExclusiveStartKey: cursor,
    }));
    for (const item of page.Items ?? []) tunings.add(String(item.tuning ?? "Standard").trim() || "Standard");
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return { tunings: [...tunings].sort((left, right) => left === "Standard" ? -1 : right === "Standard" ? 1 : left.localeCompare(right)) };
}
