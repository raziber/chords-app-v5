import test from "node:test";
import assert from "node:assert/strict";
import { buildTab4uSearchUrl, createTab4uClient } from "../src/services/tab4u-client.js";

function response(html, { status = 200, contentType = "text/html; charset=UTF-8", length } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) {
      if (name === "content-type") return contentType;
      if (name === "content-length") return length == null ? null : String(length);
      return null;
    } },
    async text() { return html; },
  };
}

test("builds a song search URL with a trimmed, UTF-8 encoded query", () => {
  assert.equal(
    buildTab4uSearchUrl("  אקדח  "),
    "https://www.tab4u.com/resultsSimple?tab=songs&q=%D7%90%D7%A7%D7%93%D7%97",
  );
  assert.equal(
    buildTab4uSearchUrl("A & B"),
    "https://www.tab4u.com/resultsSimple?tab=songs&q=A+%26+B",
  );
});

test("rejects empty and overly long queries before fetching", () => {
  assert.throws(() => buildTab4uSearchUrl("  "), { statusCode: 400 });
  assert.throws(() => buildTab4uSearchUrl("x".repeat(201)), { statusCode: 400 });
});

test("fetches and returns a bounded HTML response", async () => {
  const requests = [];
  const client = createTab4uClient({ fetchImpl: async (url, options) => {
    requests.push({ url, options });
    return response("<html lang=\"he\">אקדח</html>");
  } });

  const result = await client.search("אקדח");
  assert.equal(result.status, 200);
  assert.equal(result.contentType, "text/html; charset=UTF-8");
  assert.match(result.html, /אקדח/);
  assert.equal(requests[0].url, buildTab4uSearchUrl("אקדח"));
  assert.equal(requests[0].options.redirect, "manual");
  assert.equal(requests[0].options.headers.accept, "text/html");
});

test("maps HTTP, non-HTML, and oversized responses to a clean unavailable error", async () => {
  for (const fetchImpl of [
    async () => response("blocked", { status: 403 }),
    async () => response("{}", { contentType: "application/json" }),
    async () => response("", { length: 1024 * 1024 + 1 }),
  ]) {
    const client = createTab4uClient({ fetchImpl });
    await assert.rejects(
      () => client.search("אקדח"),
      (error) => error.statusCode === 502 && error.code === "TAB4U_UNAVAILABLE",
    );
  }
});
