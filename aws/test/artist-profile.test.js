import test from "node:test";
import assert from "node:assert/strict";
import { createAwsRepository } from "../src/adapters/aws-repository.js";

test("concurrent provider profile updates preserve both provider URLs", async () => {
  const items = new Map();
  const commands = [];
  const documentClient = {
    async send(command) {
      const input = command.input;
      commands.push(command);
      if (command.constructor.name === "GetCommand") return { Item: items.get(input.Key.artistKey) };
      if (command.constructor.name === "PutCommand") {
        items.set(input.Item.artistKey, { ...input.Item });
        return {};
      }
      if (command.constructor.name === "UpdateCommand") {
        const current = { ...(items.get(input.Key.artistKey) ?? input.Key) };
        for (const assignment of input.UpdateExpression.replace(/^SET\s+/, "").split(", ")) {
          const [fieldName, valueName] = assignment.split(" = ");
          const field = input.ExpressionAttributeNames[fieldName];
          const value = input.ExpressionAttributeValues[valueName];
          current[field] = value;
        }
        items.set(input.Key.artistKey, current);
        return { Attributes: current };
      }
      throw new Error(`unexpected command ${command.constructor.name}`);
    },
  };
  const repository = createAwsRepository({ documentClient, s3: {}, tableNames: { artists: "Artists" } });
  await Promise.all([
    repository.upsertArtistProfile({ artistKey: "artist", name: "Artist", aliases: ["Artist"], ugUrl: "https://www.ultimate-guitar.com/artist/artist_1" }),
    repository.upsertArtistProfile({ artistKey: "artist", name: "Artist", aliases: ["Artist"], tab4uUrl: "https://www.tab4u.com/tabs/artists/12_artist.html" }),
  ]);
  const profile = await repository.getArtistProfile("artist");
  assert.deepEqual(profile.providerUrls, {
    ug: "https://www.ultimate-guitar.com/artist/artist_1",
    tab4u: "https://www.tab4u.com/tabs/artists/12_artist.html",
  });
  assert.equal(commands.filter((command) => command.constructor.name === "UpdateCommand").length, 2);
});
