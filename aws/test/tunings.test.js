import assert from "node:assert/strict";
import test from "node:test";
import { listTunings } from "../src/services/tunings.js";

test("catalog tunings are unique, paginated, and include the implicit standard tuning", async () => {
  let calls = 0;
  const repository = {
    tables: { songs: "Songs" },
    documentClient: { async send(command) {
      assert.equal(command.input.ProjectionExpression, "tuning");
      calls += 1;
      return calls === 1
        ? { Items: [{ tuning: "Drop D" }, {}, { tuning: "Drop D" }], LastEvaluatedKey: { songId: "next" } }
        : { Items: [{ tuning: "Half-Step Down" }, { tuning: "  " }] };
    } },
  };

  assert.deepEqual(await listTunings(repository), { tunings: ["Standard", "Drop D", "Half-Step Down"] });
  assert.equal(calls, 2);
});
