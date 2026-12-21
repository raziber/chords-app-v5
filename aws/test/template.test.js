import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const template = readFileSync(new URL("../template.yaml", import.meta.url), "utf8");

test("HTTP API CORS configuration caches preflight responses for 24 hours", () => {
  const corsBlock = template.match(/^([ \t]*)CorsConfiguration:\r?\n((?:\1[ \t]+.+\r?\n)+)/m);
  assert.ok(corsBlock, "CorsConfiguration block must exist in template.yaml");
  assert.match(corsBlock[2], /^\s+MaxAge:\s*86400\b/m);
});
