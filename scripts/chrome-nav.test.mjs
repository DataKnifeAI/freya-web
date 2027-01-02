import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AGENT_SUBNAV,
  AGENT_SUBNAV_LABELS,
  clampSettingsFocus,
  mergeSearchList,
  resolveAgentFocus,
  agentPhoneDock,
  resolveSettingsFocus,
  resolveStudioDestination,
  resolveStudioTab,
  searchRowVisible,
  assetsFilterVisible,
  communityGalleryKey,
  communityShouldFetch,
  communityVisibleItems,
  communityLocalQuery,
  communityBrowseQuery,
  civitaiSearchKind,
  CIVITAI_SEARCH_KINDS,
  applySessionSubjectSummary,
  sendForcesGenerate,
  sessionAttempts,
  sessionTitleFromPins,
  caveManAsk,
  deriveSessionSubjectSummary,
  SETTINGS_SUBNAV,
  TOP_TABS,
  visibleSettingsSubs,
  visibleStudioTabs,
} from "../src/chromeNav.js";

describe("studio tabs", () => {
  it("top nav is Gallery · Agent · Help · Settings", () => {
    assert.deepEqual(visibleStudioTabs(), ["gallery", "agent", "help", "settings"]);
    assert.deepEqual(TOP_TABS, visibleStudioTabs());
  });

  it("maps leftover top tabs onto Settings", () => {
    assert.equal(resolveStudioTab("metrics"), "settings");
    assert.equal(resolveStudioTab("worker"), "settings");
    assert.equal(resolveStudioTab("guidelines"), "settings");
    assert.equal(resolveStudioTab("models"), "settings");
    assert.equal(resolveStudioTab("admin"), "settings");
    assert.equal(resolveStudioTab("gallery"), "gallery");
    assert.equal(resolveStudioTab("civitai"), "agent");
  });

  it("settings subnav order is Studio first", () => {
    assert.deepEqual(SETTINGS_SUBNAV, [
      "prefs",
      "log",
      "metrics",
      "downloads",
      "models",
      "worker",
      "admin",
      "guidelines",
    ]);
  });

  it("hides Admin unless auth needs it", () => {
    assert.ok(!visibleSettingsSubs({ isAdmin: true, userAuthEnabled: false }).includes("admin"));
    assert.ok(visibleSettingsSubs({ isAdmin: true, userAuthEnabled: true }).includes("admin"));
    assert.ok(visibleSettingsSubs({ isAdmin: true, userAuthEnabled: true }).includes("prefs"));
    assert.ok(!visibleSettingsSubs({ isAdmin: false }).includes("prefs"));
    assert.ok(!visibleSettingsSubs({ isAdmin: false, userAuthEnabled: true }).includes("models"));
  });

  it("legacy stored tab restores the matching Settings pane", () => {
    assert.equal(resolveSettingsFocus("worker"), "worker");
    assert.equal(resolveSettingsFocus("gallery", "metrics"), "metrics");
    assert.equal(resolveSettingsFocus("settings", "downloads"), "downloads");
  });

  it("resolveStudioDestination sends Worker to Settings", () => {
    assert.deepEqual(resolveStudioDestination("worker"), {
      tab: "settings",
      settingsFocus: "worker",
    });
    assert.deepEqual(resolveStudioDestination("settings"), { tab: "settings" });
  });

  it("clampSettingsFocus drops admin panes for non-admins", () => {
    assert.equal(clampSettingsFocus("models", { isAdmin: false }), "log");
    assert.equal(clampSettingsFocus("prefs", { isAdmin: true }), "prefs");
    assert.equal(clampSettingsFocus("worker", { isAdmin: false }), "log");
    assert.equal(clampSettingsFocus("prefs", { isAdmin: false }), "log");
    assert.equal(clampSettingsFocus("admin", { isAdmin: true, userAuthEnabled: false }), "prefs");
  });
});

describe("agent focus", () => {
  it("Agent subnav is Workspace · Search CivitAI · Local Assets", () => {
    assert.deepEqual(AGENT_SUBNAV, ["suggestions", "search", "assets"]);
    assert.equal(AGENT_SUBNAV_LABELS.search, "Search CivitAI");
    assert.equal(AGENT_SUBNAV_LABELS.assets, "Local Assets");
    assert.equal(AGENT_SUBNAV.includes("meta"), false);
  });

  it("maps leftover Favorites / Installed onto Assets", () => {
    assert.equal(resolveAgentFocus("favorites"), "assets");
    assert.equal(resolveAgentFocus("installed"), "assets");
    assert.equal(resolveAgentFocus("debug"), "suggestions");
    assert.equal(resolveAgentFocus("downloads"), "suggestions");
    assert.equal(resolveAgentFocus("civitai"), "search");
    assert.equal(resolveAgentFocus("gallery"), "search");
    assert.equal(resolveAgentFocus("meta"), "suggestions");
  });

  it("phone dock: library with Search/Assets, Meta only on Workspace", () => {
    assert.deepEqual(agentPhoneDock("suggestions"), {
      showPills: true,
      showLibrary: false,
      showMeta: true,
    });
    assert.deepEqual(agentPhoneDock("search"), {
      showPills: true,
      showLibrary: true,
      showMeta: false,
    });
    assert.deepEqual(agentPhoneDock("assets"), {
      showPills: true,
      showLibrary: true,
      showMeta: false,
    });
    assert.equal(agentPhoneDock("meta").showMeta, true);
  });
});

describe("Search CivitAI kind", () => {
  it("Type is Images · Models · Collections, default Images", () => {
    assert.deepEqual(CIVITAI_SEARCH_KINDS, ["images", "models", "collections"]);
    assert.equal(civitaiSearchKind(""), "images");
    assert.equal(civitaiSearchKind("Models"), "models");
    assert.equal(civitaiSearchKind("lora"), "images");
  });
});

describe("send force", () => {
  it("Balanced Send is normal", () => {
    assert.equal(sendForcesGenerate("balanced", "1girl, solo, looking at viewer, cafe"), false);
  });

  it("not-balanced Send sets forceGenerate; empty is a no-op", () => {
    assert.equal(sendForcesGenerate("low", "a person"), true);
    assert.equal(sendForcesGenerate("high", "1girl, 1boy"), true);
    assert.equal(sendForcesGenerate("balanced", ""), false);
    assert.equal(sendForcesGenerate("balanced", "   "), false);
    assert.equal(sendForcesGenerate("low", ""), false);
  });
});

describe("search filters", () => {
  it("neither ★ nor ▣ shows every row; both is union", () => {
    assert.equal(searchRowVisible({ favorite: false, installed: false }, { favorite: false, installed: false }), true);
    assert.equal(searchRowVisible({ favorite: true, installed: false }, { favorite: false, installed: false }), true);
    assert.equal(searchRowVisible({ favorite: false, installed: false }, {}), true);
    assert.equal(searchRowVisible({ favorite: true, installed: false }, { favorite: true }), true);
    assert.equal(searchRowVisible({ favorite: false, installed: true }, { favorite: true }), false);
    assert.equal(
      searchRowVisible({ favorite: false, installed: true }, { favorite: true, installed: true }),
      true,
    );
  });

  it("one list: fav/installed filters do not split Installed vs Other", () => {
    const items = [
      { name: "A", path: "loras/a.safetensors" },
      { name: "B", modelId: 2 },
    ];
    const favorites = [{ name: "C", modelId: 3 }];
    const installed = [{ name: "A", path: "loras/a.safetensors" }];
    const all = mergeSearchList({ items, favorites, installed });
    assert.equal(all.length, 2);
    const fav = mergeSearchList({ items, favorites, installed, favOnly: true });
    assert.equal(fav.length, 1);
    assert.equal(fav[0].modelId, 3);
    const disk = mergeSearchList({ items, favorites, installed, instOnly: true });
    assert.equal(disk.length, 1);
    assert.equal(disk[0].path, "loras/a.safetensors");
  });

  it("Assets keeps uninstalled favorites of any kind", () => {
    const installed = [{ name: "A", path: "loras/a.safetensors" }];
    const favorites = [
      { name: "A", path: "loras/a.safetensors" },
      { name: "B", modelId: 2, kind: "LORA" },
      { name: "ckpt", modelId: 9, kind: "Checkpoint" },
      { name: "img", id: "c1", kind: "community-image" },
    ];
    const rows = mergeSearchList({
      items: [...installed, ...favorites],
      favorites: [],
      installed: [],
    });
    assert.equal(rows.length, 4);
  });

  it("Community browse has a cache key without a pin", () => {
    assert.equal(communityGalleryKey(null, false), "browse:sfw");
    assert.equal(communityGalleryKey({}, true), "browse:nsfw");
    assert.equal(communityGalleryKey(null, false, "Frankie Foster"), "browse:sfw:frankie foster");
    assert.equal(communityGalleryKey({ modelId: 12, modelVersionId: 34 }, false, "Frankie"), "12:34:sfw");
  });

  it("Community browse query is empty only when a model id is set", () => {
    assert.equal(communityBrowseQuery({ name: "x" }, "Frankie"), "Frankie");
    assert.equal(communityBrowseQuery({ modelId: 12 }, "Frankie"), "");
    assert.equal(communityBrowseQuery(null, "Frankie Foster"), "Frankie Foster");
  });

  it("Community local query is off when browse already fetched that name", () => {
    assert.equal(communityLocalQuery({ scoped: false, fetchQuery: "Frankie", typedQuery: "Frankie" }), "");
    assert.equal(communityLocalQuery({ scoped: true, fetchQuery: "", typedQuery: "cafe" }), "cafe");
  });

  it("Community does not refetch a cached gallery key", () => {
    assert.equal(communityShouldFetch({ key: "browse:sfw", cached: false }), true);
    assert.equal(communityShouldFetch({ key: "browse:sfw", cached: true }), false);
    assert.equal(communityShouldFetch({ key: "12:34:sfw", cached: true }), false);
    assert.equal(communityShouldFetch({ key: "12:34:sfw", cached: false }), true);
  });

  it("Community shows local image favorites when Civitai is empty or 429", () => {
    const local = [{ id: "fav-1", kind: "community-image", name: "Cafe" }];
    assert.deepEqual(
      communityVisibleItems({ remote: [], localFavorites: local, err: "civitai 429" }),
      local,
    );
    assert.deepEqual(
      communityVisibleItems({ remote: [{ id: "r" }], localFavorites: local, err: "" }),
      [{ id: "r" }],
    );
    assert.deepEqual(
      communityVisibleItems({ remote: [], localFavorites: local, fetchQuery: "Frankie" }),
      [],
    );
  });

  it("mergeSearchList collapses installed path and favorite version of the same asset", () => {
    const rows = mergeSearchList({
      items: [
        { name: "Cafe", path: "loras/cafe.safetensors", versionId: 9 },
        { name: "Cafe", modelId: 1, versionId: 9 },
      ],
      favorites: [],
      installed: [],
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].path, "loras/cafe.safetensors");
  });

  it("mergeSearchList keeps the installed path when the favorite was listed first", () => {
    const rows = mergeSearchList({
      items: [
        { name: "Cafe", modelId: 1, versionId: 9 },
        { name: "Cafe", path: "loras/cafe.safetensors", versionId: 9 },
      ],
      favorites: [],
      installed: [],
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].path, "loras/cafe.safetensors");
  });

  it("mergeSearchList keeps distinct versions of the same model", () => {
    const rows = mergeSearchList({
      items: [
        { name: "Cafe", modelId: 1, versionId: 9 },
        { name: "Cafe", modelId: 1, versionId: 10 },
      ],
      favorites: [],
      installed: [],
    });
    assert.equal(rows.length, 2);
  });

  it("mergeSearchList does not throw on null lists", () => {
    assert.deepEqual(mergeSearchList({ items: null, favorites: null, installed: undefined }), []);
  });
});

describe("session attempts", () => {
  it("uses turns: thumb id + prompt, newest first", () => {
    const rows = sessionAttempts({
      turns: [
        { prompt: "1girl, cafe", artifactIds: ["a"], at: "2" },
        { prompt: "a person", artifactIds: [], at: "1" },
      ],
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].prompt, "1girl, cafe");
    assert.equal(rows[0].artifactId, "a");
    assert.equal(rows[1].artifactId, null);
  });
});

describe("session titles", () => {
  it("uses pin first names in pin order", () => {
    assert.equal(
      sessionTitleFromPins([
        { name: "Ada Character XL" },
        { name: "Ben-Portrait" },
        { name: "Cyd LoRA" },
      ]),
      "Ada, Ben, Cyd",
    );
  });

  it("cave-man ask drops filler; pins beat 1girl", () => {
    assert.equal(
      caveManAsk("a woman standing on a balcony at night"),
      "woman balcony night",
    );
    const pinned = deriveSessionSubjectSummary("1girl, solo, looking at viewer, cafe", [
      { name: "Ada Character" },
    ]);
    assert.equal(pinned.subject, "Ada");
    assert.equal(pinned.summary, "1girl cafe");
    const scene = deriveSessionSubjectSummary("rain on a neon street at night", []);
    assert.equal(scene.subject, "rain");
    assert.ok(scene.summary.includes("neon"));
  });

  it("keeps a stored subject unless pins override", () => {
    const kept = applySessionSubjectSummary(
      { subject: "city", summary: "rain neon street", goal: "1girl cafe" },
      "1girl cafe",
    );
    assert.equal(kept.subject, "city");
    assert.equal(kept.summary, "rain neon street");
    const pinned = applySessionSubjectSummary(
      { subject: "city", summary: "rain neon street", pinnedLoras: [{ name: "Ada Character" }] },
      "1girl cafe",
    );
    assert.equal(pinned.subject, "Ada");
    assert.equal(pinned.summary, "rain neon street");
  });

  it("Assets ★ / ▣ are OR; leftover All/Favorites/Installed strings still work", () => {
    assert.equal(assetsFilterVisible({ favorite: true, installed: false }, "all"), true);
    assert.equal(assetsFilterVisible({ favorite: true, installed: false }, "favorites"), true);
    assert.equal(assetsFilterVisible({ favorite: true, installed: false }, "installed"), false);
    assert.equal(assetsFilterVisible({ favorite: false, installed: true }, "installed"), true);
    assert.equal(assetsFilterVisible({ favorite: true, installed: false }, { favorite: true }), true);
    assert.equal(
      assetsFilterVisible({ favorite: false, installed: true }, { favorite: true, installed: true }),
      true,
    );
    assert.equal(assetsFilterVisible({ favorite: false, installed: false }, { favorite: true }), false);
  });
});
