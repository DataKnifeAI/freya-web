import assert from "node:assert/strict";
import test from "node:test";
import {
  composerBlockedByWorkspace,
  typedWorkspaceAnswer,
} from "../src/workspaceComposer.js";

const q = [{ id: "asset_integration", topic: "asset_integration", text: "How?" }];

test("typed composer send is not blocked while interview chips are open", () => {
  assert.equal(
    composerBlockedByWorkspace({
      questions: q,
      ideas: [],
      selectedIdea: "",
      customAnswerFor: null,
      prompt: "this the horse game",
    }),
    false,
  );
});

test("empty composer stays gated until a chip, Custom, or typed answer", () => {
  assert.equal(
    composerBlockedByWorkspace({
      questions: q,
      ideas: [],
      selectedIdea: "",
      customAnswerFor: null,
      prompt: "",
    }),
    true,
  );
});

test("typed send binds the open Workspace question without Custom", () => {
  const bound = typedWorkspaceAnswer(q, null);
  assert.equal(bound.id, "asset_integration");
  assert.equal(typedWorkspaceAnswer(q, { id: "style", topic: "style" }).id, "style");
});
