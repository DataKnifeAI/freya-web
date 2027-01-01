import assert from "node:assert/strict";
import test from "node:test";
import { cyclePromptFormat, sanitizePromptFormat } from "../src/sessionPromptFormat.mjs";

test("sanitizePromptFormat defaults junk to auto", () => {
  assert.equal(sanitizePromptFormat(""), "auto");
  assert.equal(sanitizePromptFormat("nl"), "nl");
  assert.equal(sanitizePromptFormat("tags"), "tags");
  assert.equal(sanitizePromptFormat("prose"), "auto");
});

test("cyclePromptFormat Auto → Tags → NL → Auto", () => {
  assert.equal(cyclePromptFormat("auto"), "tags");
  assert.equal(cyclePromptFormat("tags"), "nl");
  assert.equal(cyclePromptFormat("nl"), "auto");
});
