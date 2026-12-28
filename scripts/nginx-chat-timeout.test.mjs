import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const conf = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "nginx.conf"),
  "utf8",
);

test("chat proxy waits for long local generates", () => {
  const v1 = conf.split("location /v1/")[1] || "";
  const read = /proxy_read_timeout\s+(\d+)s/.exec(v1);
  assert.ok(read, "location /v1/ sets proxy_read_timeout");
  assert.ok(
    Number(read[1]) >= 300,
    `proxy_read_timeout ${read[1]}s is under a local Anima generate`,
  );
  assert.match(v1, /proxy_buffering\s+off/);
});

test("workspace PUT is not capped at nginx 1m", () => {
  const v1 = conf.split("location /v1/")[1] || "";
  const body = /client_max_body_size\s+(\d+)m/.exec(v1);
  assert.ok(body, "location /v1/ sets client_max_body_size");
  assert.ok(
    Number(body[1]) >= 16,
    `client_max_body_size ${body[1]}m is under a workspace save with images`,
  );
});
