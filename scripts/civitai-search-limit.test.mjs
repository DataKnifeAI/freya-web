import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CIVITAI_SEARCH_LIMIT_DEFAULT,
  CIVITAI_SEARCH_LIMIT_MAX,
  CIVITAI_SEARCH_LIMIT_MIN,
  clampCivitaiSearchLimit,
} from "../src/civitaiSearchLimit.mjs";

describe("clampCivitaiSearchLimit", () => {
  it("floors below 100 and caps at 1000", () => {
    assert.equal(CIVITAI_SEARCH_LIMIT_MIN, 100);
    assert.equal(CIVITAI_SEARCH_LIMIT_DEFAULT, 100);
    assert.equal(CIVITAI_SEARCH_LIMIT_MAX, 1000);
    assert.equal(clampCivitaiSearchLimit(1), 100);
    assert.equal(clampCivitaiSearchLimit(99), 100);
    assert.equal(clampCivitaiSearchLimit(100), 100);
    assert.equal(clampCivitaiSearchLimit(500), 500);
    assert.equal(clampCivitaiSearchLimit(1000), 1000);
    assert.equal(clampCivitaiSearchLimit(5000), 1000);
    assert.equal(clampCivitaiSearchLimit("nope"), 100);
  });
});
