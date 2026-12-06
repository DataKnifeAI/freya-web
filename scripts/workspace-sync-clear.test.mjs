/**
 * Node checks for Conversation Clear ↔ workspace merge/hydrate behavior.
 * Fixtures stay generic (example-*). Run: node --test scripts/workspace-sync-clear.test.mjs
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mergeSessionsByUpdatedAt,
  withClearedConversation,
} from "../src/workspaceSync.js";

const emptySession = () => ({
  goal: "",
  subject: "",
  summary: "",
  pinnedLoras: [],
  turns: [],
  messages: [],
  sessionNote: "",
  draft: {},
});

function exampleEntry({
  id = "example-session-a",
  updatedAt = "2026-01-01T00:00:00.000Z",
  messages = [{ role: "user", content: "example-prompt", at: updatedAt }],
} = {}) {
  return {
    id,
    title: "Example session",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt,
    prompt: "example-prompt",
    session: {
      ...emptySession(),
      messages,
      turns: messages.length
        ? [{ prompt: "example-prompt", at: updatedAt, artifactIds: [] }]
        : [],
    },
    pendingPlan: messages.length ? { type: "example-plan" } : null,
    pendingQuestion: null,
    sessionLog: messages.length ? [{ kind: "example-log" }] : [],
    ideas: messages.length ? ["example-idea"] : [],
  };
}

describe("withClearedConversation", () => {
  it("empties transcript fields and bumps updatedAt", () => {
    const clearedAt = "2026-01-02T00:00:00.000Z";
    const cleared = withClearedConversation(exampleEntry(), {
      now: clearedAt,
      emptySession: emptySession(),
    });
    assert.equal(cleared.id, "example-session-a");
    assert.equal(cleared.updatedAt, clearedAt);
    assert.deepEqual(cleared.session.messages, []);
    assert.deepEqual(cleared.session.turns, []);
    assert.equal(cleared.pendingPlan, null);
    assert.deepEqual(cleared.sessionLog, []);
    assert.deepEqual(cleared.ideas, []);
    assert.equal(cleared.prompt, "example-prompt");
  });
});

describe("mergeSessionsByUpdatedAt + Clear", () => {
  it("prefers newer cleared local over older server transcript", () => {
    const server = [
      exampleEntry({ updatedAt: "2026-01-01T00:00:00.000Z" }),
    ];
    const local = [
      withClearedConversation(exampleEntry(), {
        now: "2026-01-02T00:00:00.000Z",
        emptySession: emptySession(),
      }),
    ];
    const merged = mergeSessionsByUpdatedAt(local, server);
    assert.equal(merged.length, 1);
    assert.deepEqual(merged[0].session.messages, []);
    assert.equal(merged[0].updatedAt, "2026-01-02T00:00:00.000Z");
  });

  it("preferLocalIds keeps cleared local even when server updatedAt is newer", () => {
    const server = [
      exampleEntry({ updatedAt: "2026-01-03T00:00:00.000Z" }),
    ];
    const local = [
      withClearedConversation(exampleEntry(), {
        now: "2026-01-02T00:00:00.000Z",
        emptySession: emptySession(),
      }),
    ];
    const withoutPrefer = mergeSessionsByUpdatedAt(local, server);
    assert.equal(withoutPrefer[0].session.messages.length, 1);

    const withPrefer = mergeSessionsByUpdatedAt(local, server, {
      preferLocalIds: new Set(["example-session-a"]),
    });
    assert.deepEqual(withPrefer[0].session.messages, []);
  });

  it("hydrate-style server replace then pending clear stays empty", () => {
    const serverList = [
      exampleEntry({ updatedAt: "2026-01-03T00:00:00.000Z" }),
    ];
    const pendingCleared = new Set(["example-session-a"]);
    const afterHydrate = serverList.map((entry) =>
      pendingCleared.has(entry.id)
        ? withClearedConversation(entry, {
            now: "2026-01-04T00:00:00.000Z",
            emptySession: emptySession(),
          })
        : entry,
    );
    assert.deepEqual(afterHydrate[0].session.messages, []);
    const merged = mergeSessionsByUpdatedAt(afterHydrate, serverList, {
      preferLocalIds: pendingCleared,
    });
    assert.deepEqual(merged[0].session.messages, []);
  });

  it("clear generation ack leaves a later Clear pending", () => {
    // Mirrors App pendingClearedSessionIdsRef: Map id → generation.
    const pending = new Map([["example-session-a", 1]]);
    const clearGensAtStart = new Map(pending);
    // Second Clear during the first PUT.
    pending.set("example-session-a", 2);
    for (const [id, gen] of clearGensAtStart) {
      if (pending.get(id) === gen) pending.delete(id);
    }
    assert.equal(pending.get("example-session-a"), 2);
    const preferLocalIds = new Set(pending.keys());
    const server = [
      exampleEntry({ updatedAt: "2026-01-05T00:00:00.000Z" }),
    ];
    const local = [
      withClearedConversation(exampleEntry(), {
        now: "2026-01-04T00:00:00.000Z",
        emptySession: emptySession(),
      }),
    ];
    const merged = mergeSessionsByUpdatedAt(local, server, { preferLocalIds });
    assert.deepEqual(merged[0].session.messages, []);
  });
});
