import assert from "node:assert/strict";
import test from "node:test";
import {
  cyclePromptFormat,
  lockPromptFormatAfterGenerate,
  sanitizePromptFormat,
} from "../src/sessionPromptFormat.mjs";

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

test("lockPromptFormatAfterGenerate only flips Auto", () => {
  assert.equal(lockPromptFormatAfterGenerate("auto", "nl"), "nl");
  assert.equal(lockPromptFormatAfterGenerate("auto", "tags"), "tags");
  assert.equal(lockPromptFormatAfterGenerate("nl", "tags"), "nl");
  assert.equal(lockPromptFormatAfterGenerate("auto", "auto"), "auto");
});
