import assert from "node:assert/strict";
import test from "node:test";
import {
  chatPinPayload,
  mergePinFromInstalled,
  mergePinsKeepTrigger,
  pinCoversLookup,
  pinFallbackTriggers,
  pinHeadline,
  pinTriggerList,
  pinActivationToken,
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

test("catalog overlay beats Installed name fallback", () => {
  const merged = mergePinFromInstalled(
    EXAMPLE_PIN,
    {
      name: EXAMPLE_PIN.name,
      path: EXAMPLE_PIN.path,
      triggerWord: null,
    },
    { trainedWords: ["examplechar", "1girl"] },
  );
  assert.equal(merged.triggerWord, "examplechar");
  assert.deepEqual(merged.trainedWords, ["examplechar", "1girl"]);
  assert.equal(merged.path, EXAMPLE_PIN.path);
});

test("catalog overlay does not replace Installed identity", () => {
  const merged = mergePinFromInstalled(
    EXAMPLE_PIN,
    {
      name: EXAMPLE_PIN.name,
      path: EXAMPLE_PIN.path,
      triggerWord: null,
    },
    { id: 99, name: "catalog dump", trainedWords: ["examplechar"] },
  );
  assert.equal(merged.name, EXAMPLE_PIN.name);
  assert.equal(merged.path, EXAMPLE_PIN.path);
  assert.notEqual(merged.id, 99);
  assert.equal(merged.triggerWord, "examplechar");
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

test("chatPinPayload keeps catalog name instead of the filename stem", () => {
  const payload = chatPinPayload({
    ...EXAMPLE_PIN,
    triggerWord: "examplechar",
    scale: 0.8,
  });
  assert.equal(payload.name, EXAMPLE_PIN.name);
  assert.equal(payload.path, EXAMPLE_PIN.path);
  assert.equal(payload.triggerWord, "examplechar");
  assert.equal(payload.subject, "example runner");
});

test("chatPinPayload uses the path stem only when name is empty", () => {
  const payload = chatPinPayload({
    path: "loras/example-runner.safetensors",
    triggerWord: "examplechar",
  });
  assert.equal(payload.name, "example-runner");
});

test("mergePinsKeepTrigger restores triggerWord after remix drops it", () => {
  const previous = [
    {
      ...EXAMPLE_PIN,
      triggerWord: "examplechar",
      subject: "example runner",
    },
  ];
  const applied = [
    {
      name: "example-runner",
      path: EXAMPLE_PIN.path,
      triggerWord: null,
    },
  ];
  const merged = mergePinsKeepTrigger(applied, previous);
  assert.equal(merged[0].triggerWord, "examplechar");
  assert.equal(merged[0].name, EXAMPLE_PIN.name);
});

test("pinActivationToken is the first trainedWord slot token, not the catalog headline", () => {
  assert.equal(
    pinActivationToken({
      name: "Example Character | Illustrious",
      trainedWords: ["examplechar, grey skin, leotard"],
    }),
    "examplechar",
  );
});

test("mergePinFromInstalled prefers catalog trainedWords over headline fallback", () => {
  const merged = mergePinFromInstalled(
    { name: "Example Character | Illustrious", path: "loras/example.safetensors" },
    { path: "loras/example.safetensors" },
    { trainedWords: ["examplechar, grey skin, leotard"] },
  );
  assert.equal(merged.triggerWord, "examplechar");
  assert.equal(merged.triggerWord.includes("Illustrious"), false);
});

test("chatPinPayload sends the activation token, not the headline fallback", () => {
  const body = chatPinPayload({
    name: "Example Character | Illustrious",
    path: "loras/example.safetensors",
    trainedWords: ["examplechar, grey skin"],
    triggerWord: "Example Character, Illustrious",
  });
  assert.equal(body.triggerWord, "examplechar");
});

test("pinActivationToken keeps a user-set activation over trainedWords", () => {
  assert.equal(
    pinActivationToken({
      name: "Example Character | Illustrious",
      triggerWord: "customact",
      trainedWords: ["examplechar, grey skin"],
    }),
    "customact",
  );
});

test("chatPinPayload keeps a stored fallback triggerWord when there is no activation", () => {
  const body = chatPinPayload({
    name: "Example Character | Illustrious",
    path: "loras/example.safetensors",
    triggerWord: "Example Character, Illustrious",
  });
  assert.equal(body.triggerWord, "Example Character, Illustrious");
});
