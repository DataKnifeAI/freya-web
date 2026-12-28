import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  galleryDeleteConfirmUi,
  galleryDeleteIdAfterPointerLeave,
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
