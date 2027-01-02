/** Studio chrome: top tabs, Settings/Agent subnav, Search filters, Send force. */

export const TOP_TABS = ["gallery", "agent", "help", "settings"];

/** Signed-off Settings subnav (Studio first). */
export const SETTINGS_SUBNAV = [
  "prefs",
  "log",
  "metrics",
  "downloads",
  "models",
  "worker",
  "admin",
  "guidelines",
];

export const SETTINGS_SUBNAV_LABELS = {
  log: "Log",
  metrics: "Metrics",
  downloads: "Downloads",
  models: "Models",
  worker: "Worker",
  admin: "Admin",
  guidelines: "Guidelines",
  prefs: "Studio",
};

/** Agent wall: Workspace · Search CivitAI · Local Assets */
export const AGENT_SUBNAV = ["suggestions", "search", "assets"];

export const AGENT_SUBNAV_LABELS = {
  suggestions: "Workspace",
  search: "Search CivitAI",
  assets: "Local Assets",
};

/** Civitai search category (single). LoRA vs Checkpoint is Group → Type. */
export const CIVITAI_SEARCH_KINDS = ["images", "models", "collections"];

export const CIVITAI_SEARCH_KIND_OPTIONS = [
  { id: "images", label: "Images" },
  { id: "models", label: "Models" },
  { id: "collections", label: "Collections" },
];

export function civitaiSearchKind(v) {
  const s = String(v || "").trim().toLowerCase();
  return CIVITAI_SEARCH_KINDS.includes(s) ? s : "images";
}

export const LEGACY_TOP_TO_SETTINGS = {
  metrics: "metrics",
  guidelines: "guidelines",
  models: "models",
  worker: "worker",
  admin: "admin",
};

const AGENT_FOCUS_REDIRECT = {
  favorites: "assets",
  installed: "assets",
  civitai: "search",
  gallery: "search",
  meta: "suggestions",
  debug: "suggestions",
  downloads: "suggestions",
};

const ADMIN_SETTINGS = new Set(["models", "worker", "admin", "prefs"]);

export function resolveStudioTab(stored) {
  const v = String(stored || "").trim();
  if (v === "styles" || v === "civitai") return "agent";
  if (LEGACY_TOP_TO_SETTINGS[v]) return "settings";
  if (TOP_TABS.includes(v)) return v;
  return "gallery";
}

export function resolveSettingsFocus(storedTab, storedFocus) {
  const tab = String(storedTab || "").trim();
  if (LEGACY_TOP_TO_SETTINGS[tab]) return LEGACY_TOP_TO_SETTINGS[tab];
  const focus = String(storedFocus || "").trim();
  if (SETTINGS_SUBNAV.includes(focus) || focus === "prefs") return focus;
  return "log";
}

export function resolveAgentFocus(id) {
  const v = String(id || "").trim();
  if (AGENT_FOCUS_REDIRECT[v]) return AGENT_FOCUS_REDIRECT[v];
  if (AGENT_SUBNAV.includes(v)) return v;
  return "suggestions";
}

/** Search field + pills sit in a phone dock; Meta only with Workspace. */
export function agentPhoneDock(agentFocus) {
  const focus = resolveAgentFocus(agentFocus);
  return {
    showPills: true,
    showLibrary: focus === "search" || focus === "assets",
    showMeta: focus === "suggestions",
  };
}

export function resolveStudioDestination(next) {
  const v = String(next || "").trim();
  if (LEGACY_TOP_TO_SETTINGS[v]) {
    return { tab: "settings", settingsFocus: LEGACY_TOP_TO_SETTINGS[v] };
  }
  if (v === "settings") return { tab: "settings" };
  if (v === "styles" || v === "civitai") return { tab: "agent" };
  if (TOP_TABS.includes(v)) return { tab: v };
  return { tab: "gallery" };
}

export function visibleStudioTabs() {
  return TOP_TABS.slice();
}

export function visibleSettingsSubs({ isAdmin = false, userAuthEnabled = false } = {}) {
  return SETTINGS_SUBNAV.filter((id) => {
    if (id === "admin") return Boolean(userAuthEnabled && isAdmin);
    if (ADMIN_SETTINGS.has(id)) return Boolean(isAdmin);
    return true;
  });
}

export function clampSettingsFocus(focus, auth = {}) {
  const allowed = visibleSettingsSubs(auth);
  if (focus === "prefs" && auth.isAdmin) return "prefs";
  if (allowed.includes(focus)) return focus;
  return allowed[0] || "log";
}

/** Not-balanced Send with a prompt sets forceGenerate. Empty Send is a no-op. */
export function sendForcesGenerate(level, promptText) {
  if (!String(promptText || "").trim()) return false;
  return String(level || "") !== "balanced";
}

/**
 * ★ / ▣ filters: OR when any are on; no filter shows every row.
 * `marks` is `{ favorite, installed }` for that row.
 */
export function searchRowVisible(marks, filters) {
  const want = [];
  if (filters?.favorite) want.push("star");
  if (filters?.installed) want.push("disk");
  if (!want.length) return true;
  const k = [];
  if (marks?.favorite) k.push("star");
  if (marks?.installed) k.push("disk");
  return want.some((w) => k.includes(w));
}

export function assetsFilterVisible(marks, filters) {
  if (typeof filters === "string") {
    if (filters === "all" || !filters) return true;
    return searchRowVisible(marks, {
      favorite: filters === "favorites",
      installed: filters === "installed",
    });
  }
  return searchRowVisible(marks, filters);
}

export function searchRowKeys(item) {
  if (!item || typeof item !== "object") return [];
  const keys = [];
  if (item.path) keys.push(`p:${item.path}`);
  const vid = item.versionId ?? item.modelVersionId;
  if (vid != null && String(vid)) keys.push(`v:${vid}`);
  if (item.kind === "community-image" && item.id != null && String(item.id)) {
    keys.push(`i:${item.id}`);
  } else if (!keys.length && item.id != null && String(item.id)) {
    keys.push(`i:${item.id}`);
  }
  if (!keys.length) {
    const name = String(item.name || item.modelName || "").trim().toLowerCase();
    if (name) keys.push(`n:${name}`);
  }
  return keys;
}

export function searchRowKey(item) {
  return searchRowKeys(item)[0] || "";
}

export function mergeSearchList({ items = [], favorites = [], installed = [], favOnly = false, instOnly = false } = {}) {
  const src = Array.isArray(items) ? items : [];
  const favs = Array.isArray(favorites) ? favorites : [];
  const inst = Array.isArray(installed) ? installed : [];
  const rows = [];
  const seen = new Set();
  const push = (item) => {
    if (!item) return;
    const keys = searchRowKeys(item);
    if (keys.some((k) => seen.has(k))) {
      const idx = rows.findIndex((r) => searchRowKeys(r).some((k) => keys.includes(k)));
      if (idx >= 0 && keys.length > searchRowKeys(rows[idx]).length) {
        for (const k of searchRowKeys(rows[idx])) seen.delete(k);
        for (const k of keys) seen.add(k);
        rows[idx] = item;
      }
      return;
    }
    for (const k of keys) seen.add(k);
    rows.push(item);
  };
  for (const item of src) push(item);
  if (favOnly) for (const item of favs) push(item);
  if (instOnly) for (const item of inst) push(item);
  if (!favOnly && !instOnly) return rows;
  return rows.filter((item) => {
    const key = searchRowKey(item);
    const favorite = favs.some((f) => searchRowKey(f) === key);
    const installedHit = inst.some((a) => searchRowKey(a) === key);
    return searchRowVisible({ favorite, installed: installedHit }, {
      favorite: favOnly,
      installed: instOnly,
    });
  });
}

/** Workspace attempts: thumb + prompt, newest first. */
export function sessionAttempts(session) {
  const turns = Array.isArray(session?.turns) ? session.turns : [];
  const fromTurns = [];
  for (let i = 0; i < turns.length; i += 1) {
    const t = turns[i];
    const prompt = String(t?.prompt || "").trim();
    if (!prompt) continue;
    const ids = Array.isArray(t?.artifactIds) ? t.artifactIds.filter(Boolean) : [];
    fromTurns.push({
      id: `${t.at || i}:${prompt.slice(0, 32)}`,
      prompt,
      artifactId: ids[0] || null,
      at: t.at || "",
    });
  }
  if (fromTurns.length) return fromTurns;
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  const out = [];
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m?.role !== "user") continue;
    const prompt = String(m.content || "").trim();
    if (!prompt) continue;
    const next = messages[i + 1];
    const ids = Array.isArray(next?.artifactIds) ? next.artifactIds.filter(Boolean) : [];
    out.push({
      id: `${m.at || i}:${prompt.slice(0, 32)}`,
      prompt,
      artifactId: ids[0] || null,
      at: m.at || "",
    });
  }
  return out.reverse();
}

const STOP = new Set([
  "a", "an", "the", "of", "and", "or", "to", "at", "in", "on", "with", "for", "from",
  "as", "by", "is", "are", "be", "looking", "looks", "viewer", "solo", "standing",
  "stand", "sitting", "sit",
]);

export function pinShortFirstName(item) {
  const raw = String(item?.name || item?.modelName || item?.title || "").trim();
  if (!raw) return "";
  const token = raw.split(/[\s/_-]+/).find(Boolean) || "";
  return token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") || token;
}

export function sessionTitleFromPins(pins) {
  const seen = new Set();
  const names = [];
  for (const item of Array.isArray(pins) ? pins : []) {
    const n = pinShortFirstName(item);
    if (!n) continue;
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    names.push(n);
  }
  return names.join(", ");
}

export function caveManAsk(text) {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[_.,/|]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !STOP.has(w) && !/^\d+$/.test(w));
  const keep = [];
  for (const w of words) {
    if (keep.length >= 4) break;
    if (keep.includes(w)) continue;
    keep.push(w);
  }
  return keep.slice(0, 4).join(" ");
}

export function applySessionSubjectSummary(session, promptHint) {
  const prev = session && typeof session === "object" ? session : {};
  const derived = deriveSessionSubjectSummary(prev.goal || promptHint || "", prev.pinnedLoras);
  const pinTitle = sessionTitleFromPins(prev.pinnedLoras);
  const storedSubject = String(prev.subject || "").trim();
  const storedSummary = String(prev.summary || "").trim();
  const subject = pinTitle || storedSubject || derived.subject || "";
  const summary = storedSummary || derived.summary || "";
  if (!subject && !summary) return prev;
  if (subject === storedSubject && summary === storedSummary) return prev;
  return { ...prev, subject, summary };
}

export function communityBrowseQuery(ctx, query = "") {
  if (ctx?.modelId != null || ctx?.modelVersionId != null) return "";
  return String(query || "").trim();
}

export function communityGalleryKey(ctx, nsfw, query = "") {
  const id = ctx?.modelId;
  const ver = ctx?.modelVersionId;
  const lane = nsfw ? "nsfw" : "sfw";
  const q = String(query || "").trim().toLowerCase();
  if (id == null && ver == null) {
    return q ? `browse:${lane}:${q}` : `browse:${lane}`;
  }
  return `${id ?? ""}:${ver ?? ""}:${lane}`;
}

export function communityLocalQuery({ scoped, fetchQuery, typedQuery }) {
  if (scoped) return String(typedQuery || "");
  if (String(fetchQuery || "").trim()) return "";
  return String(typedQuery || "");
}

export function communityShouldFetch({ key, cached }) {
  return Boolean(key) && !cached;
}

export function communityVisibleItems({ remote, localFavorites, fetchQuery }) {
  const far = Array.isArray(remote) ? remote : [];
  if (far.length) return far;
  const local = Array.isArray(localFavorites) ? localFavorites : [];
  const q = String(fetchQuery || "").trim().toLowerCase();
  if (!q) return local;
  return local.filter((item) => {
    const hay = `${item?.name || ""} ${item?.modelName || ""}`.toLowerCase();
    return hay.includes(q);
  });
}

export function deriveSessionSubjectSummary(text, pins) {
  const pinTitle = sessionTitleFromPins(pins);
  const summary = caveManAsk(text);
  const raw = String(text || "").trim().replace(/\s+/g, " ");
  if (pinTitle) return { subject: pinTitle, summary };
  if (!raw) return { subject: "", summary: "" };
  const subject = (summary.split(/\s+/).find(Boolean) || "").slice(0, 32);
  return { subject, summary: summary || "" };
}
