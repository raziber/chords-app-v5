import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { measureTab4uFetch } from "../src/services/tab4u-timing.js";

test("records request and response timing without logging the URL or headers", async () => {
  const server = createServer((_request, response) => response.end("ok"));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const logs = [];
  try {
    const response = await measureTab4uFetch(1, async () => {
      const result = await fetch(`http://127.0.0.1:${server.address().port}/private-song`, { headers: { authorization: "secret" } });
      await result.text();
      return result;
    }, line => logs.push(JSON.parse(line)));
    assert.equal(response.status, 200);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].outcome, "success");
    assert.ok(Number.isFinite(logs[0].request_sent_ms));
    assert.ok(Number.isFinite(logs[0].response_headers_ms));
    assert.ok(logs[0].total_ms >= logs[0].response_headers_ms);
    assert.doesNotMatch(JSON.stringify(logs), /private-song|secret|127\.0\.0\.1/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test("records failures without changing the original error", async () => {
  const error = new Error("private details");
  const logs = [];
  await assert.rejects(() => measureTab4uFetch(2, async () => { throw error; }, line => logs.push(JSON.parse(line))), value => value === error);
  assert.equal(logs[0].outcome, "error");
  assert.equal(logs[0].attempt, 2);
  assert.doesNotMatch(JSON.stringify(logs), /private details/);
});
