import assert from "node:assert/strict";
import test from "node:test";
import {
  checkpointAdvice,
  pinBaseNotice,
  pinShouldSelectBase,
} from "../src/checkpointLock.js";

const RUNNER = {
  name: "example runner (テストランナー) ~ Example Series | Illustrious",
  kind: "character",
  baseModel: "Illustrious",
  path: "loras/example-runner.safetensors",
};

const MECHANIC = {
  name: "example mechanic",
  kind: "character",
  baseModel: "Krea 2",
  path: "loras/example-mechanic.safetensors",
};

test("first session pin may select the matching checkpoint", () => {
  assert.equal(pinShouldSelectBase([]), true);
  assert.equal(pinShouldSelectBase(undefined), true);
});

test("follow-up pins do not select a checkpoint", () => {
  assert.equal(pinShouldSelectBase([RUNNER]), false);
  assert.equal(pinShouldSelectBase([RUNNER, MECHANIC]), false);
});

test("first pin notice locks the session base", () => {
  assert.equal(
    pinBaseNotice({
      name: RUNNER.name,
      didSelect: true,
      selectedLabel: "Illustrious-XL-v0.1",
    }),
    "Pinned “example runner (テストランナー) ~ Example Series | Illustrious”. Session base locked to Illustrious-XL-v0.1.",
  );
});

test("follow-up mismatch notice keeps the locked base", () => {
  assert.equal(
    pinBaseNotice({
      name: MECHANIC.name,
      didSelect: false,
      keptLabel: "Illustrious",
      pinFamily: "Krea 2",
      mismatch: true,
    }),
    "Pinned “example mechanic”. Kept Illustrious — later pins do not switch the worker.",
  );
});

test("mix of two families in one scene suggests a shared checkpoint", () => {
  const advice = checkpointAdvice({
    pins: [RUNNER, MECHANIC],
    activeFamily: "Illustrious",
    prompt: "example runner and example mechanic standing together outdoors",
    lastGenerateFailed: false,
  });
  assert.equal(advice.kind, "suggest-shared");
  assert.equal(advice.setBase, false);
});

test("subject alone on a mismatched pin suggests a switch", () => {
  const advice = checkpointAdvice({
    pins: [RUNNER, MECHANIC],
    activeFamily: "Illustrious",
    prompt: "just example mechanic at a desk, no example runner",
    lastGenerateFailed: false,
  });
  assert.equal(advice.kind, "suggest-switch");
  assert.equal(advice.switchFamily, "Krea 2");
  assert.equal(advice.setBase, false);
});

test("failed mix shot still suggests, never auto-flips", () => {
  const advice = checkpointAdvice({
    pins: [RUNNER, MECHANIC],
    activeFamily: "Illustrious",
    prompt: "example runner and example mechanic standing together outdoors",
    lastGenerateFailed: true,
  });
  assert.equal(advice.kind, "suggest-shared");
  assert.equal(advice.setBase, false);
});

test("matching family on a follow-up pin is keep, not a switch", () => {
  const advice = checkpointAdvice({
    pins: [RUNNER],
    activeFamily: "Illustrious",
    prompt: "example runner running in a race",
    lastGenerateFailed: false,
  });
  assert.equal(advice.kind, "keep");
  assert.equal(advice.setBase, false);
});
