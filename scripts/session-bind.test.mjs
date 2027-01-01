import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterGalleryForSession,
  normalizeSessionGenMeta,
  sessionArtifactIds,
  sessionRawLog,
} from "../src/sessionBind.js";
import { simplifyAssistantBody } from "../src/mockApi.js";

describe("normalizeSessionGenMeta", () => {
  it("keeps positive tags on the session blob", () => {
    const g = normalizeSessionGenMeta(
      { positivePrompt: "1girl, solo", negativePrompt: "nipples", sampler: "Euler a" },
      { positivePrompt: "", negativePrompt: "", sampler: "" },
    );
    assert.equal(g.positivePrompt, "1girl, solo");
    assert.equal(g.negativePrompt, "nipples");
    assert.equal(g.sampler, "Euler a");
  });

  it("empty session does not inherit leftover tags", () => {
    const g = normalizeSessionGenMeta(undefined, {
      positivePrompt: "",
      negativePrompt: "",
      sampler: "",
    });
    assert.equal(g.positivePrompt, "");
    assert.equal(g.negativePrompt, "");
  });
});

describe("sessionArtifactIds", () => {
  it("collects message, draft, and batch ids", () => {
    const ids = sessionArtifactIds({
      result: { artifactId: "a" },
      results: [{ artifactId: "b" }],
      session: {
        draft: { lastArtifactId: "c" },
        messages: [{ artifactIds: ["d"] }],
        turns: [{ artifactIds: ["e"] }],
      },
    });
    assert.deepEqual([...ids].sort(), ["a", "b", "c", "d", "e"]);
  });
});

describe("filterGalleryForSession", () => {
  const gallery = [{ id: "a" }, { id: "z" }, { artifactId: "b" }];
  const entry = { result: { artifactId: "a" }, results: [{ artifactId: "b" }] };

  it("defaults to this session", () => {
    const rows = filterGalleryForSession(gallery, entry, false);
    assert.deepEqual(
      rows.map((g) => g.id || g.artifactId),
      ["a", "b"],
    );
  });

  it("show all returns every user work", () => {
    const rows = filterGalleryForSession(gallery, entry, true);
    assert.equal(rows.length, 3);
  });
});

describe("sessionRawLog", () => {
  it("joins sessionLog and action rows", () => {
    const text = sessionRawLog(
      { sessionLog: ["route: picture"] },
      [{ actions: [{ type: "generate_image", status: "executed" }] }],
    );
    assert.match(text, /route: picture/);
    assert.match(text, /generate_image executed/);
  });
});

describe("simplifyAssistantBody", () => {
  it("drops generated-via lines and lora tags", () => {
    const out = simplifyAssistantBody(
      "Generated picture via local.\nLAST IMAGE: foo\n<lora:example:1>\nSee https://civitai.com/models/1\nSession LoRA pins: 1",
    );
    assert.equal(out, "");
  });
});
