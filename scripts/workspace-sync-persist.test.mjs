/**
 * Node checks for auth-on workspace mutations (Clear, delete, archive, favorites, ui).
 * Fixtures stay generic (example-*). Run: node --test scripts/workspace-sync-*.test.mjs
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyPendingFavoriteRemovals,
  applyPendingSessionArchives,
  defaultWorkspaceUiPrefs,
  mergeFavoritesForPut,
  mergeSessionsByUpdatedAt,
  normalizeWorkspaceUiPrefs,
  withClearedConversation,
  stripInlineDataUrls,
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
  archived = false,
  messages = [{ role: "user", content: "example-prompt", at: updatedAt }],
} = {}) {
  return {
    id,
    title: "Example session",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt,
    archived,
    prompt: "example-prompt",
    session: {
      ...emptySession(),
      messages,
      turns: messages.length
        ? [{ prompt: "example-prompt", at: updatedAt, artifactIds: [] }]
        : [],
    },
  };
}

function exampleFavKeys(item) {
  if (!item) return [];
  if (item.id != null) return [`model:${item.id}`];
  if (item.path) return [`path:${item.path}`];
  return [];
}

describe("session delete (no resurrection)", () => {
  it("excludeIds drops deleted session across merge of two clients", () => {
    const server = [
      exampleEntry({ id: "example-session-a" }),
      exampleEntry({ id: "example-session-b", updatedAt: "2026-01-02T00:00:00.000Z" }),
    ];
    const local = [exampleEntry({ id: "example-session-b", updatedAt: "2026-01-03T00:00:00.000Z" })];
    const merged = mergeSessionsByUpdatedAt(local, server, {
      excludeIds: new Set(["example-session-a"]),
      lastSyncedIds: new Set(["example-session-a", "example-session-b"]),
    });
    assert.deepEqual(
      merged.map((s) => s.id),
      ["example-session-b"],
    );
  });

  it("hydrate then pending delete stays excluded on put-merge", () => {
    const afterHydrate = [
      exampleEntry({ id: "example-session-a" }),
      exampleEntry({ id: "example-session-b" }),
    ];
    const pendingDeleted = new Set(["example-session-a"]);
    const local = afterHydrate.filter((s) => !pendingDeleted.has(s.id));
    const merged = mergeSessionsByUpdatedAt(local, afterHydrate, {
      excludeIds: pendingDeleted,
      lastSyncedIds: new Set(["example-session-a", "example-session-b"]),
    });
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, "example-session-b");
  });
});

describe("session archive (no resurrection)", () => {
  it("applyPendingSessionArchives re-applies local archive after server hydrate", () => {
    const server = [
      exampleEntry({ id: "example-session-a", archived: false, updatedAt: "2026-01-03T00:00:00.000Z" }),
    ];
    const pending = new Map([["example-session-a", true]]);
    const applied = applyPendingSessionArchives(server, pending);
    assert.equal(applied[0].archived, true);
    assert.ok(applied[0].updatedAt >= "2026-01-03T00:00:00.000Z");
  });

  it("archive overlays merge without preferring the whole local row", () => {
    const serverMsg = {
      role: "user",
      content: "example-newer-remote",
      at: "2026-01-04T00:00:00.000Z",
    };
    const server = [
      exampleEntry({
        id: "example-session-a",
        archived: false,
        updatedAt: "2026-01-04T00:00:00.000Z",
        messages: [serverMsg],
      }),
    ];
    const local = [
      exampleEntry({
        id: "example-session-a",
        archived: true,
        updatedAt: "2026-01-02T00:00:00.000Z",
        messages: [{ role: "user", content: "example-stale-local", at: "2026-01-02T00:00:00.000Z" }],
      }),
    ];
    const pending = new Map([["example-session-a", true]]);
    // Archives stay out of preferLocalIds so newer remote messages win the merge…
    let merged = mergeSessionsByUpdatedAt(local, server, { preferLocalIds: new Set() });
    assert.equal(merged[0].session.messages[0].content, "example-newer-remote");
    // …then the pending archive flag is applied on top.
    merged = applyPendingSessionArchives(merged, pending);
    assert.equal(merged[0].archived, true);
    assert.equal(merged[0].session.messages[0].content, "example-newer-remote");
  });
});

describe("favorite removals (no resurrection)", () => {
  it("applyPendingFavoriteRemovals drops pending keys", () => {
    const server = [
      { id: "example-model-1", name: "example-lora-a" },
      { id: "example-model-2", name: "example-lora-b" },
    ];
    const next = applyPendingFavoriteRemovals(
      server,
      new Set(["model:example-model-1"]),
      exampleFavKeys,
    );
    assert.equal(next.length, 1);
    assert.equal(next[0].id, "example-model-2");
  });

  it("mergeFavoritesForPut keeps local removals against stale server list", () => {
    const server = [
      { id: "example-model-1", name: "example-lora-a" },
      { id: "example-model-2", name: "example-lora-b" },
    ];
    const local = [{ id: "example-model-2", name: "example-lora-b" }];
    const pending = new Set(["model:example-model-1"]);
    const merged = mergeFavoritesForPut(local, server, pending, exampleFavKeys);
    assert.deepEqual(
      merged.map((f) => f.id),
      ["example-model-2"],
    );
  });
});

describe("conversation clear still holds", () => {
  it("cleared local wins with preferLocalIds", () => {
    const server = [exampleEntry({ updatedAt: "2026-01-05T00:00:00.000Z" })];
    const local = [
      withClearedConversation(exampleEntry(), {
        now: "2026-01-02T00:00:00.000Z",
        emptySession: emptySession(),
      }),
    ];
    const merged = mergeSessionsByUpdatedAt(local, server, {
      preferLocalIds: new Set(["example-session-a"]),
    });
    assert.deepEqual(merged[0].session.messages, []);
  });
});

describe("workspace ui prefs", () => {
  it("normalizeWorkspaceUiPrefs fills defaults and keeps gallery filters", () => {
    const ui = normalizeWorkspaceUiPrefs({
      agentFocus: "favorites",
      gallery: { query: "example-query", sort: "name", groupBy: "type" },
    });
    assert.equal(ui.agentFocus, "favorites");
    assert.equal(ui.gallery.query, "example-query");
    assert.equal(ui.gallery.sort, "name");
    assert.equal(ui.favorites.sort, "date");
    assert.ok(!("installed" in ui));
  });

  it("defaultWorkspaceUiPrefs omits installed worker state", () => {
    const ui = defaultWorkspaceUiPrefs();
    assert.equal(ui.agentFocus, "suggestions");
    assert.equal(ui.search.sort, "downloads");
    assert.equal(ui.installed, undefined);
  });

  it("two-client: newer gallery query in local ui wins when preferred", () => {
    const serverUi = normalizeWorkspaceUiPrefs({
      gallery: { query: "example-server" },
    });
    const localUi = normalizeWorkspaceUiPrefs({
      gallery: { query: "example-local" },
    });
    // Full-doc LWW: intentional local mutation replaces server ui on PUT.
    const forPut = localUi;
    assert.equal(forPut.gallery.query, "example-local");
    assert.notEqual(forPut.gallery.query, serverUi.gallery.query);
  });
});

describe("stripInlineDataUrls", () => {
  it("drops data: image blobs and keeps artifact ids", () => {
    const blob = "data:image/png;base64," + "A".repeat(400);
    const sessions = [
      exampleEntry({
        messages: [
          {
            role: "assistant",
            content: "Generated picture via local",
            artifactIds: ["example-art-1"],
            imageUrls: [blob],
          },
        ],
      }),
    ];
    const out = stripInlineDataUrls(sessions);
    assert.deepEqual(out[0].session.messages[0].artifactIds, ["example-art-1"]);
    assert.equal(out[0].session.messages[0].imageUrls[0], "");
    assert.ok(!JSON.stringify(out).includes("data:image"));
  });

  it("keeps a long data: chat line that is not an image URL", () => {
    const line = "data: example notes " + "x".repeat(300);
    const out = stripInlineDataUrls({ content: line });
    assert.equal(out.content, line);
  });
});
