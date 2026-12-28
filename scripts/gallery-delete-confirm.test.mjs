import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  galleryDeleteConfirmUi,
  galleryDeleteIdAfterPointerLeave,
  isGalleryGoneError,
} from "../src/galleryDeleteConfirm.js";

describe("galleryDeleteConfirmUi", () => {
  it("idle trash becomes check when armed", () => {
    const idle = galleryDeleteConfirmUi(false);
    assert.equal(idle.icon, "trash");
    assert.equal(idle.label, "Delete from gallery");
    const armed = galleryDeleteConfirmUi(true);
    assert.equal(armed.icon, "check");
    assert.equal(armed.label, "Confirm delete");
  });
});

describe("galleryDeleteIdAfterPointerLeave", () => {
  it("mouse leave resets confirm; touch leave keeps it armed", () => {
    assert.equal(galleryDeleteIdAfterPointerLeave("example-a", "mouse"), null);
    assert.equal(galleryDeleteIdAfterPointerLeave("example-a", "touch"), "example-a");
  });
});

describe("isGalleryGoneError", () => {
  it("treats not found as already gone so ghost tiles can drop", () => {
    assert.equal(isGalleryGoneError("not found"), true);
    assert.equal(isGalleryGoneError("Not Found"), true);
    assert.equal(isGalleryGoneError("network error"), false);
    assert.equal(isGalleryGoneError("Model not found on Civitai"), false);
  });
});
