import assert from "node:assert/strict";
import test from "node:test";
import {
  checkpointAdvice,
  classifyGenerateError,
  draftReadyForGenerate,
  generateFailRecoverQuestion,
  pinBaseNotice,
  pinShouldSelectBase,
} from "../src/checkpointLock.js";
import { generateOfferForTurn } from "../src/mockApi.js";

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

test("clip missing is not a lora mix fail", () => {
  assert.equal(
    classifyGenerateError(
      "worker 500: {\"error\":\"generate failed: Failed to load CLIPTextModel. Weights for this component appear to be missing in the checkpoint.\"}",
    ),
    "clip-missing",
  );
});

test("invalid lora checkpoint is a mix fail", () => {
  assert.equal(
    classifyGenerateError("worker 500: {\"error\":\"generate failed: Invalid LoRA checkpoint.\"}"),
    "invalid-lora",
  );
});

test("target modules not found is lora arch", () => {
  assert.equal(
    classifyGenerateError(
      "generate failed: Target modules {'layer2', 'output.proj', 'q.proj'} not found in the base model.",
    ),
    "lora-arch",
  );
});

test("clip recover chips switch not generate", () => {
  const q = generateFailRecoverQuestion({
    kind: "clip-missing",
    pins: [MECHANIC],
    activeFamily: "Krea 2 Turbo",
  });
  const blob = JSON.stringify(q).toLowerCase();
  assert.equal(q.topic, "checkpoint");
  assert.ok(blob.includes("switch"));
  assert.equal(blob.includes("generate"), false);
  const labels = (q.choices || []).map((c) => String(c.label || "").toLowerCase());
  assert.ok(labels.some((l) => l.includes("keep")));
  assert.ok(labels.some((l) => l.includes("krea")));
  assert.ok(
    (q.choices || []).some((c) => c.label === "Switch to a Krea 2 checkpoint that loads"),
  );
});

test("clip recover chip uses an before a vowel family", () => {
  const q = generateFailRecoverQuestion({
    kind: "clip-missing",
    pins: [RUNNER],
    activeFamily: "Illustrious",
  });
  const labels = (q.choices || []).map((c) => String(c.label || ""));
  assert.ok(labels.includes("Switch to an Illustrious checkpoint that loads"), labels.join(" | "));
  assert.equal(
    labels.some((l) => l.includes("Switch to a Illustrious")),
    false,
  );
});

test("mix recover chips keep or suggest shared", () => {
  const q = generateFailRecoverQuestion({
    kind: "invalid-lora",
    pins: [RUNNER, MECHANIC],
    activeFamily: "Illustrious",
  });
  const blob = JSON.stringify(q).toLowerCase();
  assert.ok(blob.includes("shared") || blob.includes("suggest"));
  assert.ok(blob.includes("keep"));
  assert.equal(blob.includes("generate"), false);
});

test("chat generate offer stays gated after a classified 500", () => {
  const messages = [
    { role: "user", content: "example runner standing on the track" },
    {
      role: "assistant",
      content: "Lock held.",
      actions: [
        {
          type: "generate_image",
          status: "error",
          error: "generate failed: Invalid LoRA checkpoint.",
        },
      ],
    },
  ];
  assert.equal(generateOfferForTurn(messages, 1), null);
});

test("draft generate stays gated until a recover chip", () => {
  const draft = {
    status: "ready",
    prompt: "example runner standing on the track",
    interview: { pending: [], answered: [] },
  };
  const messages = [
    {
      role: "assistant",
      actions: [
        {
          type: "generate_image",
          status: "error",
          error: "Failed to load CLIPTextModel. Weights missing in the checkpoint.",
        },
      ],
    },
  ];
  assert.equal(draftReadyForGenerate(draft, messages), false);
  assert.equal(draftReadyForGenerate(draft, []), true);
});

test("draft generate unblocks after a later successful generate", () => {
  const draft = {
    status: "ready",
    prompt: "example runner standing on the track",
    interview: { pending: [], answered: [] },
  };
  const messages = [
    {
      role: "assistant",
      actions: [
        {
          type: "generate_image",
          status: "error",
          error: "Failed to load CLIPTextModel. Weights missing in the checkpoint.",
        },
      ],
    },
    {
      role: "assistant",
      actions: [{ type: "generate_image", status: "executed" }],
    },
  ];
  assert.equal(draftReadyForGenerate(draft, messages), true);
});
