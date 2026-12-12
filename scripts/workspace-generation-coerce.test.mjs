/**
 * Workspace generation PUT coercion and save-failure surfacing.
 * Fixtures stay generic (example-*). Run with the workspace-sync tests.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coerceOptionalNumber,
  coerceWorkspaceGeneration,
  workspaceSaveFailureMessage,
} from "../src/workspaceSync.js";

describe("coerceWorkspaceGeneration", () => {
  it("maps empty numeric strings to null and keeps finite numbers", () => {
    const out = coerceWorkspaceGeneration({
      sampler: "example-sampler",
      cfg: "",
      steps: "",
      clipSkip: "",
      seed: "",
      lastSeed: "",
      quantity: "",
      negativePrompt: "example-negative",
      size: "example-size",
    });
    assert.equal(out.cfg, null);
    assert.equal(out.steps, null);
    assert.equal(out.clipSkip, null);
    assert.equal(out.seed, null);
    assert.equal(out.lastSeed, null);
    assert.equal(out.quantity, 1);
    assert.equal(out.sampler, "example-sampler");
    assert.equal(out.negativePrompt, "example-negative");
    assert.equal(out.size, "example-size");
  });

  it("keeps numeric values and treats missing seed as null", () => {
    const out = coerceWorkspaceGeneration({
      cfg: 5.5,
      steps: 20,
      clipSkip: 2,
      quantity: 1,
      lastSeed: 42,
    });
    assert.equal(out.cfg, 5.5);
    assert.equal(out.steps, 20);
    assert.equal(out.clipSkip, 2);
    assert.equal(out.seed, null);
    assert.equal(out.lastSeed, 42);
    assert.equal(out.quantity, 1);
  });

  it("leaves an empty generation object unchanged", () => {
    assert.deepEqual(coerceWorkspaceGeneration({}), {});
  });

  it("coerceOptionalNumber rejects non-numeric text", () => {
    assert.equal(coerceOptionalNumber("example-text"), null);
    assert.equal(coerceOptionalNumber("7"), 7);
    assert.equal(coerceOptionalNumber(null), null);
  });
});

describe("workspaceSaveFailureMessage", () => {
  it("surfaces 422 and other non-conflict save failures", () => {
    const msg = workspaceSaveFailureMessage({ status: 422 });
    assert.match(msg, /Workspace save failed \(422\)/);
    assert.match(msg, /not saved on the server/);
    assert.doesNotMatch(msg, /stay on this device/);
    assert.match(workspaceSaveFailureMessage({ status: 500 }), /\(500\)/);
    assert.match(
      workspaceSaveFailureMessage({ message: "example-network" }),
      /example-network/,
    );
  });

  it("stays quiet for revision conflicts the caller already recovers", () => {
    assert.equal(workspaceSaveFailureMessage({ status: 412 }), null);
    assert.equal(workspaceSaveFailureMessage({ status: 409 }), null);
    assert.equal(
      workspaceSaveFailureMessage({ code: "workspace_revision_conflict" }),
      null,
    );
  });
});
