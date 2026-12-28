import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { visibleSessionSetItems } from "../src/gallerySessionSet.js";

describe("visibleSessionSetItems", () => {
  it("drops empty slots after a gallery delete", () => {
    const items = [
      { artifactId: "example-a", url: "/v1/gallery/example-a/image" },
      { artifactId: "example-b", url: "" },
      { artifactId: "example-c" },
    ];
    const out = visibleSessionSetItems(items);
    assert.deepEqual(
      out.map((r) => r.artifactId),
      ["example-a"],
    );
  });

  it("drops ids the server already deleted", () => {
    const items = [
      { artifactId: "example-a", url: "/v1/gallery/example-a/image" },
      { artifactId: "example-gone", url: "/v1/gallery/example-gone/image" },
    ];
    const out = visibleSessionSetItems(items, new Set(["example-gone"]));
    assert.deepEqual(
      out.map((r) => r.artifactId),
      ["example-a"],
    );
  });
});
