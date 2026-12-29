import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.jsx"), "utf8");

test("refine last image iterates instead of priming make it", () => {
  assert.match(app, /submitChat\("another one"/);
  assert.doesNotMatch(app, /hint = "make it "/);
});
