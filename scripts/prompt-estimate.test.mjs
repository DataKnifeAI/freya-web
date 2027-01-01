import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowAdultSuggest,
  coveringPins,
  estimatePrompt,
  GAUGE_LABELS,
  inspireQuery,
  looksLikeTagPrompt,
  pickCommunityImage,
  sessionHasAdultHint,
  THANOS_QUOTE,
} from "../src/promptEstimate.js";

describe("estimatePrompt", () => {
  it("too low when the line is vague", () => {
    const e = estimatePrompt("a person");
    assert.equal(e.level, "low");
    assert.equal(e.label, GAUGE_LABELS.low);
    assert.match(e.advice, /count/i);
    assert.match(e.advice, /camera/i);
  });

  it("balanced when count and camera are present", () => {
    const e = estimatePrompt("1girl, solo, looking at viewer, cafe, smile");
    assert.equal(e.level, "balanced");
    assert.equal(e.label, "Balanced");
  });

  it("dedupes composer and positive tags", () => {
    const e = estimatePrompt("1girl, cafe", {
      positive: "1girl, looking at viewer, smile, cowboy shot",
    });
    assert.equal(e.level, "balanced");
  });

  it("too high when a tag is both positive and negative", () => {
    const e = estimatePrompt("1girl, smile, looking at viewer, cafe", {
      positive: "smile",
      negative: "smile",
    });
    assert.equal(e.level, "high");
    assert.match(e.advice, /\+|−|-/);
  });

  it("too high when girl and boy counts fight", () => {
    const e = estimatePrompt("1girl, 1boy, solo, masterpiece, best quality, looking at viewer");
    assert.equal(e.level, "high");
    assert.match(e.advice, /fight/i);
  });

  it("natural language: vague stays too low with NL advice", () => {
    const e = estimatePrompt("a person standing");
    assert.equal(e.level, "low");
    assert.match(e.advice, /who|doing|where/i);
    assert.equal(looksLikeTagPrompt("a person standing"), false);
  });

  it("natural language: who + doing + where is balanced", () => {
    const e = estimatePrompt("a woman standing on a balcony at night, smiling");
    assert.equal(e.level, "balanced");
    assert.equal(looksLikeTagPrompt("a woman standing on a balcony at night, smiling"), false);
  });

  it("short English comma list is not tag mode", () => {
    const line = "a woman standing, smiling";
    assert.equal(looksLikeTagPrompt(line), false);
    const e = estimatePrompt(line);
    assert.equal(e.level, "balanced");
  });

  it("English comma list without articles is not tag mode", () => {
    const line = "woman standing, smiling";
    assert.equal(looksLikeTagPrompt(line), false);
    assert.equal(looksLikeTagPrompt("1girl, solo, cafe, smile"), true);
  });

  it("draw-a sentence is natural language, not tags", () => {
    const e = estimatePrompt("Draw a knight in armor on a cliff at sunset, full body");
    assert.equal(e.level, "balanced");
    assert.equal(looksLikeTagPrompt("Draw a knight in armor on a cliff at sunset, full body"), false);
  });
});

describe("sessionHasAdultHint", () => {
  it("does not treat a SFW line as adult", () => {
    assert.equal(sessionHasAdultHint(["1girl, cafe, smile"]), false);
  });

  it("sees nude in any session line", () => {
    assert.equal(sessionHasAdultHint(["hello", "another one, nude, 1girl"]), true);
  });
});

describe("allowAdultSuggest", () => {
  it("needs both the setting and a session hint", () => {
    assert.equal(allowAdultSuggest({ allowNsfw: true, sessionHint: false }), false);
    assert.equal(allowAdultSuggest({ allowNsfw: false, sessionHint: true }), false);
    assert.equal(allowAdultSuggest({ allowNsfw: true, sessionHint: true }), true);
  });
});

describe("inspireQuery", () => {
  it("takes the first clause, drops lora tags", () => {
    assert.equal(inspireQuery("<lora:x:1>, knight in rain, 1girl"), "knight in rain");
  });
});

describe("pickCommunityImage", () => {
  const images = [
    { id: 1, prompt: "1girl, cafe, smile", nsfw: false },
    { id: 2, prompt: "landscape, mountain", nsfw: false },
    { id: 3, prompt: "1girl, nude", nsfw: true, nsfwLevel: "X" },
  ];

  it("inspire picks the image overlapping the prompt", () => {
    const hit = pickCommunityImage(images, {
      mode: "inspire",
      prompt: "cafe smile",
      adultOk: false,
    });
    assert.equal(hit.id, 1);
  });

  it("skips adult posts unless allowed", () => {
    const hit = pickCommunityImage(images, {
      mode: "inspire",
      prompt: "nude",
      adultOk: false,
    });
    assert.equal(hit, null);
  });

  it("inspire returns null when nothing overlaps", () => {
    const hit = pickCommunityImage(images, {
      mode: "inspire",
      prompt: "spaceship",
      adultOk: false,
    });
    assert.equal(hit, null);
  });
});

describe("coveringPins", () => {
  it("drops checkpoints", () => {
    const pins = coveringPins({
      pinnedLoras: [
        { name: "hero", path: "a.safetensors" },
        { name: "xl", kind: "checkpoint", path: "b.safetensors" },
      ],
    });
    assert.equal(pins.length, 1);
    assert.equal(pins[0].name, "hero");
  });
});

describe("thanos", () => {
  it("keeps the quote", () => {
    assert.match(THANOS_QUOTE, /balanced/i);
    assert.match(THANOS_QUOTE, /T\./);
  });
});
