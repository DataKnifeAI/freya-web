import test from "node:test";
import assert from "node:assert/strict";
import { stripA1111ResourceTags, appendMissingLoraTriggers, communityLoraScale, communityCopyScale, communityVaePath, communityAdetailer } from "./communityPrompt.js";

test("stripA1111ResourceTags drops lora tags", () => {
  const out = stripA1111ResourceTags(
    "masterpiece, <lora:Raven_TT_ILLUS-000010:0.8> , rav1, 1girl",
  );
  assert.equal(out.includes("<lora:"), false);
  assert.match(out, /rav1/);
});

test("appendMissingLoraTriggers adds only the activation token", () => {
  const out = appendMissingLoraTriggers("1girl, solo, grey skin", [
    { triggerWord: "examplechar, grey skin, leotard, boots" },
  ]);
  assert.match(out, /examplechar/);
  assert.equal(out.includes("leotard"), false);
});

test("appendMissingLoraTriggers does not duplicate activation", () => {
  const out = appendMissingLoraTriggers("rav1, 1girl, solo", [
    { triggerWord: "rav1, grey skin, leotard" },
  ]);
  assert.equal((out.match(/rav1/g) || []).length, 1);
  assert.equal(out.includes("leotard"), false);
});

test("communityLoraScale uses the post LoRA weight when the filename does not match the catalog name", () => {
  const scale = communityLoraScale(
    { name: "Example Character (Illustrious)", path: "loras/example-char-000010.safetensors" },
    {
      resources: [
        { name: "example_char_2", type: "lora", weight: 0.8 },
        { name: "example-checkpoint", type: "model" },
      ],
    },
  );
  assert.equal(scale, 0.8);
});

test("communityLoraScale does not use an unrelated single LoRA weight", () => {
  const scale = communityLoraScale(
    { name: "Example Character (Illustrious)", path: "loras/example-char.safetensors" },
    { resources: [{ name: "otherstyle", type: "lora", weight: 0.35 }] },
  );
  assert.equal(scale, undefined);
});

test("communityLoraScale does not prefix-match a longer unrelated stem", () => {
  const scale = communityLoraScale(
    { name: "Vanilla Ice", path: "loras/vanillaice.safetensors" },
    { resources: [{ name: "vanilla", type: "lora", weight: 0.4 }] },
  );
  assert.equal(scale, undefined);
});

test("communityLoraScale keeps v2 and v3 distinct", () => {
  const scale = communityLoraScale(
    { name: "Example Character v3", path: "loras/example_char_v3.safetensors" },
    { resources: [{ name: "example_char_v2", type: "lora", weight: 0.8 }] },
  );
  assert.equal(scale, undefined);
});

test("communityLoraScale keeps _2 and _3 file versions distinct", () => {
  const scale = communityLoraScale(
    { name: "Example Character 3", path: "loras/example_char_3.safetensors" },
    { resources: [{ name: "example_char_2", type: "lora", weight: 0.8 }] },
  );
  assert.equal(scale, undefined);
});

test("communityCopyScale uses the post LoRA weight when the worker filename is the catalog title", () => {
  const scale = communityCopyScale(
    {
      name: "Example Character | Illustrious",
      path: "loras/example-character-illustrious.safetensors",
      versionId: 1001,
    },
    {
      modelVersionId: 1001,
      resources: [
        { name: "exchar_tt_2", type: "lora", weight: 0.8 },
        { name: "example-checkpoint", type: "model" },
      ],
    },
  );
  assert.equal(scale, 0.8);
});

test("communityCopyScale does not take a lone LoRA weight from a different version", () => {
  const scale = communityCopyScale(
    {
      name: "Example Character | Illustrious",
      path: "loras/example-character-illustrious.safetensors",
      versionId: 1001,
    },
    {
      modelVersionId: 2002,
      resources: [{ name: "otherstyle", type: "lora", weight: 0.35 }],
    },
  );
  assert.equal(scale, undefined);
});

test("communityCopyScale prefers an explicit resource weight", () => {
  const scale = communityCopyScale(
    { name: "Example Character | Illustrious", path: "loras/example.safetensors", versionId: 1001 },
    { modelVersionId: 1001, resources: [] },
    { weight: 0.8 },
  );
  assert.equal(scale, 0.8);
});

test("communityCopyScale uses gallery versionId when the installed row has none", () => {
  const scale = communityCopyScale(
    {
      name: "Example Character | Illustrious",
      path: "loras/example-character-illustrious.safetensors",
      versionId: 1001,
    },
    {
      modelVersionIds: [1001],
      resources: [
        { name: "exchar_tt_2", type: "lora", weight: 0.8 },
        { name: "example-checkpoint", type: "model" },
      ],
    },
  );
  assert.equal(scale, 0.8);
});

test("communityCopyScale matches a singular modelVersionId", () => {
  const scale = communityCopyScale(
    {
      name: "Example Character | Illustrious",
      path: "loras/example-character-illustrious.safetensors",
      versionId: 1001,
    },
    {
      modelVersionId: 1001,
      resources: [
        { name: "exchar_tt_2", type: "lora", weight: 0.8 },
        { name: "example-checkpoint", type: "model" },
      ],
    },
  );
  assert.equal(scale, 0.8);
});

test("communityVaePath matches an installed VAE file", () => {
  const path = communityVaePath(
    [{ kind: "vae", path: "vae/example-sdxl.vae.safetensors", name: "example-sdxl" }],
    "example-sdxl.vae.safetensors",
  );
  assert.equal(path, "vae/example-sdxl.vae.safetensors");
});

test("communityVaePath skips Automatic", () => {
  assert.equal(communityVaePath([{ kind: "vae", path: "vae/example.safetensors" }], "Automatic"), "");
});

test("communityAdetailer reads A1111 face keys", () => {
  const got = communityAdetailer({
    meta: {
      "ADetailer model": "face_yolov8n.pt",
      "ADetailer denoising strength": "0.4",
      "ADetailer confidence": "0.3",
    },
  });
  assert.equal(got.model, "face_yolov8n.pt");
  assert.equal(got.denoising, 0.4);
});

test("communityAdetailer skips None", () => {
  assert.equal(communityAdetailer({ meta: { "ADetailer model": "None" } }), null);
});
