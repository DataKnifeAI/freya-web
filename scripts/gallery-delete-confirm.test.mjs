import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  galleryDeleteConfirmUi,
  galleryDeleteIdAfterPointerLeave,
  isGalleryGoneError,
  sessionActionConfirmUi,
  chatClearConfirmUi,
} from "../src/galleryDeleteConfirm.js";

describe("sessionActionConfirmUi", () => {
  it("archive and delete swap to check when armed", () => {
    const idleA = sessionActionConfirmUi("archive", false);
    assert.equal(idleA.icon, "archive");
    assert.equal(idleA.label, "Archive session");
    const armedA = sessionActionConfirmUi("archive", true);
    assert.equal(armedA.icon, "check");
    assert.equal(armedA.label, "Confirm archive");
    assert.equal(armedA.className.includes("danger-ghost"), false);
    const idleD = sessionActionConfirmUi("delete", false);
    assert.equal(idleD.icon, "trash");
    const armedD = sessionActionConfirmUi("delete", true);
    assert.equal(armedD.icon, "check");
    assert.equal(armedD.label, "Confirm delete");
    assert.equal(armedD.className.includes("danger-ghost"), true);
  });
});

describe("chatClearConfirmUi", () => {
  it("idle eraser becomes check when armed", () => {
    const idle = chatClearConfirmUi(false);
    assert.equal(idle.icon, "eraser");
    assert.equal(idle.label, "Clear chat");
    const armed = chatClearConfirmUi(true);
    assert.equal(armed.icon, "check");
    assert.equal(armed.label, "Confirm clear chat");
    assert.equal(armed.className.includes("danger-ghost"), true);
  });
});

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
