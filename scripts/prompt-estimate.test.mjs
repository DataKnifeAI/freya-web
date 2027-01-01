import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowAdultSuggest,
  estimatePrompt,
  inspireQuery,
  sessionHasAdultHint,
} from "../src/promptEstimate.js";

describe("estimatePrompt", () => {
  it("low when the line is vague", () => {
    const e = estimatePrompt("a person");
    assert.equal(e.level, "low");
    assert.match(e.advice, /guess/i);
  });

  it("normal when count and camera are present", () => {
    const e = estimatePrompt("1girl, solo, looking at viewer, cafe, smile");
    assert.equal(e.level, "normal");
  });

  it("high when girl and boy counts fight", () => {
    const e = estimatePrompt("1girl, 1boy, solo, masterpiece, best quality, looking at viewer");
    assert.equal(e.level, "high");
    assert.match(e.advice, /fight/i);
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
