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
  it("leaving the armed control resets confirm", () => {
    assert.equal(galleryDeleteIdAfterPointerLeave("example-a"), null);
  });
});
