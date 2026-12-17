import assert from "node:assert/strict";
import test from "node:test";
import {
  mergePinFromInstalled,
  pinCoversLookup,
  pinFallbackTriggers,
  pinHeadline,
  pinTriggerList,
  pinTriggerWord,
} from "../src/pinCard.js";

const EXAMPLE_PIN = {
  name: "example runner (テストランナー) ~ Example Series | Illustrious",
  kind: "LORA",
  path: "loras/example-runner.safetensors",
};

test("pinHeadline strips catalog suffixes", () => {
  assert.equal(pinHeadline(EXAMPLE_PIN.name), "example runner");
});

test("pinTriggerWord prefers trainedWords when triggerWord is empty", () => {
  assert.equal(pinTriggerWord({ triggerWord: null, trainedWords: ["examplechar"] }), "examplechar");
});

test("empty character pin falls back to headline and parenthetical", () => {
  assert.deepEqual(pinFallbackTriggers(EXAMPLE_PIN), ["example runner", "テストランナー"]);
});

test("style pins do not invent a trigger from the filename", () => {
  assert.deepEqual(
    pinFallbackTriggers({ name: "example-style-lora", kind: "style" }),
    [],
  );
});

test("pinCoversLookup matches a typo'd subject against the pin headline", () => {
  assert.equal(
    pinCoversLookup(
      [EXAMPLE_PIN],
      "lets",
      "Let's make some images of the example runner running in a race",
    ),
    true,
  );
  assert.equal(
    pinCoversLookup([EXAMPLE_PIN], "lets", "Let's make some images of a cat"),
    false,
  );
  assert.equal(
    pinCoversLookup(
      [{ name: "example-style-lora", kind: "style" }],
      "example runner",
      "Let's make some images of the example runner running in a race",
    ),
    false,
  );
});

test("mergePinFromInstalled keeps catalog triggers over an empty Installed card", () => {
  const merged = mergePinFromInstalled(
    { name: EXAMPLE_PIN.name, triggerWord: null, trainedWords: ["examplechar"] },
    { name: EXAMPLE_PIN.name, path: EXAMPLE_PIN.path, triggerWord: null },
  );
  assert.equal(merged.triggerWord, "examplechar");
  assert.equal(merged.path, EXAMPLE_PIN.path);
});

test("mergePinFromInstalled hydrates Installed pins from the card name", () => {
  const merged = mergePinFromInstalled(EXAMPLE_PIN, {
    name: EXAMPLE_PIN.name,
    path: EXAMPLE_PIN.path,
    triggerWord: null,
  });
  assert.equal(merged.triggerWord, "example runner, テストランナー");
});

test("pinTriggerList uses listed triggerWord before the name fallback", () => {
  assert.deepEqual(pinTriggerList({ ...EXAMPLE_PIN, triggerWord: "example_trigger" }), [
    "example_trigger",
  ]);
});

test("style token match does not treat stylish as style", () => {
  assert.deepEqual(pinFallbackTriggers({ name: "stylish girl example", kind: "LORA" }), [
    "stylish girl example",
  ]);
});

test("pinCoversLookup does not treat cat as a substring of category", () => {
  assert.equal(
    pinCoversLookup(
      [{ name: "example feline", kind: "LORA", subject: "cat" }],
      "category",
      "Let's look at category theory",
    ),
    false,
  );
});
