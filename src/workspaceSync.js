/**
 * Auth-on workspace session sync helpers.
 * localStorage is a cache; GET /v1/me/workspace is SoT on hydrate.
 * Fixtures/tests must stay generic (example-*).
 */

/** Parse session entry timestamps for merge comparisons. */
export function sessionUpdatedAtMs(entry) {
  const raw = entry?.updatedAt || entry?.createdAt || "";
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Parse workspace ETag / If-Match tokens (`"12"`, `W/"12"`, bare `12`).
 * Returns null when missing/invalid (caller omits If-Match — legacy LWW).
 */
export function parseWorkspaceRevision(raw) {
  if (raw == null) return null;
  const token = String(raw).split(",")[0].trim();
  if (!token || token === "*") return null;
  const trimmed = token.replace(/^[Ww]\//, "").trim();
  const inner = trimmed.replace(/^"/, "").replace(/"$/, "").trim();
  if (!/^\d+$/.test(inner)) return null;
  const n = Number(inner);
  return Number.isFinite(n) ? n : null;
}

/** Prefer body.revision, then ETag header. */
export function revisionFromWorkspaceResponse(data, etag) {
  if (data != null && data.revision != null) {
    const n = Number(data.revision);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return parseWorkspaceRevision(etag);
}

/** Strong ETag / If-Match value as freya-api expects (`"12"`). */
export function workspaceIfMatchValue(revision) {
  if (revision == null) return null;
  const n = Number(revision);
  if (!Number.isFinite(n) || n < 0) return null;
  return `"${n}"`;
}

/**
 * Normalize workspace `sessions` array entries into sidebar shape.
 * `makeSessionId` / `normalizeSession` are injected so App owns those helpers.
 */
export function normalizeWorkspaceSessionList(rawSessions, { makeSessionId, normalizeSession }) {
  if (!Array.isArray(rawSessions)) return [];
  return rawSessions.map((entry) => {
    if (entry?.session) {
      return {
        ...entry,
        id: entry.id || makeSessionId(),
        title: entry.title || "Session",
        archived: Boolean(entry.archived),
        updatedAt: entry.updatedAt,
        createdAt: entry.createdAt,
        session: normalizeSession(entry.session),
      };
    }
    return {
      id: entry?.id || makeSessionId(),
      title: entry?.title || "Session",
      archived: Boolean(entry?.archived),
      updatedAt: entry?.updatedAt,
      createdAt: entry?.createdAt,
      session: normalizeSession(entry),
    };
  });
}

/**
 * Clear Conversation fields on a sidebar session entry and bump updatedAt.
 * Keeps the same session id so auth-on workspace PUT can persist empty history
 * without waiting for React state to flush into the sessions list.
 */
export function withClearedConversation(entry, { now, emptySession } = {}) {
  const base = entry && typeof entry === "object" ? entry : {};
  const stamp =
    typeof now === "string" && now
      ? now
      : new Date().toISOString();
  const sessionBody =
    emptySession && typeof emptySession === "object"
      ? emptySession
      : {
          goal: "",
          subject: "",
          summary: "",
          pinnedLoras: [],
          turns: [],
          messages: [],
          sessionNote: "",
          draft: {},
          fork: { suggestion: null, declinedFor: "", dismissed: false },
        };
  return {
    ...base,
    updatedAt: stamp,
    session: sessionBody,
    ideas: [],
    workspaceQuestions: [],
    workspaceQuestionTotal: 0,
    selectedIdea: "",
    suggestedLoras: [],
    suggestNote: "",
    civitaiQuery: "",
    pendingPlan: null,
    pendingQuestion: null,
    sessionLog: [],
  };
}

/**
 * Ongoing sync only (after hydrate): union by session id, newer updatedAt wins.
 * Not used for first-login / hydrate conflicts (server replaces local there).
 * `excludeIds`: pending local deletions — drop those ids until PUT succeeds.
 * `lastSyncedIds`: ids from last successful hydrate/PUT — local ids in this set
 * but absent from server are treated as remote deletions (not re-added).
 * `preferLocalIds`: Conversation Clear pending until PUT — keep local empty
 * history even if the server row still has a newer/stale transcript.
 */
export function mergeSessionsByUpdatedAt(
  localList,
  serverList,
  { excludeIds, lastSyncedIds, preferLocalIds } = {},
) {
  const exclude =
    excludeIds instanceof Set
      ? excludeIds
      : new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const lastSynced =
    lastSyncedIds instanceof Set
      ? lastSyncedIds
      : new Set(Array.isArray(lastSyncedIds) ? lastSyncedIds : []);
  const preferLocal =
    preferLocalIds instanceof Set
      ? preferLocalIds
      : new Set(Array.isArray(preferLocalIds) ? preferLocalIds : []);
  const serverIds = new Set();
  const byId = new Map();
  for (const entry of serverList || []) {
    if (!entry?.id || exclude.has(entry.id)) continue;
    serverIds.add(entry.id);
    byId.set(entry.id, entry);
  }
  for (const entry of localList || []) {
    if (!entry?.id || exclude.has(entry.id)) continue;
    // Was synced before and gone remotely → remote delete; do not resurrect.
    if (lastSynced.size && lastSynced.has(entry.id) && !serverIds.has(entry.id)) continue;
    const prev = byId.get(entry.id);
    if (
      preferLocal.has(entry.id) ||
      !prev ||
      sessionUpdatedAtMs(entry) >= sessionUpdatedAtMs(prev)
    ) {
      byId.set(entry.id, entry);
    }
  }
  const out = [];
  const seen = new Set();
  for (const entry of localList || []) {
    if (!entry?.id || seen.has(entry.id) || exclude.has(entry.id)) continue;
    if (lastSynced.size && lastSynced.has(entry.id) && !serverIds.has(entry.id)) continue;
    const picked = byId.get(entry.id);
    if (picked) {
      out.push(picked);
      seen.add(entry.id);
    }
  }
  for (const entry of serverList || []) {
    if (!entry?.id || seen.has(entry.id) || exclude.has(entry.id)) continue;
    const picked = byId.get(entry.id);
    if (picked) {
      out.push(picked);
      seen.add(entry.id);
    }
  }
  return out;
}

/**
 * Pick active id after a server hydrate replace.
 * Empty server list → null (caller creates a fresh session).
 */
export function pickActiveSessionId(activeSessionId, list) {
  if (!Array.isArray(list) || !list.length) return null;
  if (activeSessionId && list.some((s) => s.id === activeSessionId)) {
    return activeSessionId;
  }
  return list[0].id;
}

/** Default per-user UI prefs (gallery + agent). Installed-* filters are intentionally absent. */
export function defaultWorkspaceUiPrefs() {
  return {
    agentFocus: "suggestions",
    civitaiSubview: "search",
    gallery: {
      query: "",
      authors: [],
      tags: [],
      types: [],
      models: [],
      sort: "date",
      groupBy: "none",
    },
    favorites: {
      query: "",
      authors: [],
      tags: [],
      types: [],
      models: [],
      sort: "date",
      groupBy: "none",
    },
    search: {
      query: "",
      authors: [],
      tags: [],
      types: [],
      models: [],
      sort: "downloads",
      groupBy: "none",
    },
  };
}

function normalizeStringList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => String(x || "").trim()).filter(Boolean);
}

function normalizeLibraryFilters(raw, defaults) {
  const src = raw && typeof raw === "object" ? raw : {};
  const sort =
    typeof src.sort === "string" && src.sort.trim() ? src.sort.trim() : defaults.sort;
  const groupBy =
    typeof src.groupBy === "string" && src.groupBy.trim()
      ? src.groupBy.trim()
      : defaults.groupBy;
  return {
    query: typeof src.query === "string" ? src.query : "",
    authors: normalizeStringList(src.authors),
    tags: normalizeStringList(src.tags),
    types: normalizeStringList(src.types),
    models: normalizeStringList(src.models),
    sort,
    groupBy,
  };
}

/**
 * Normalize workspace `ui` (opaque client prefs).
 * Does not include installed-* filters (per-worker, not per-user).
 */
export function normalizeWorkspaceUiPrefs(raw) {
  const base = defaultWorkspaceUiPrefs();
  const src = raw && typeof raw === "object" ? raw : {};
  const agentFocus =
    typeof src.agentFocus === "string" && src.agentFocus.trim()
      ? src.agentFocus.trim()
      : base.agentFocus;
  const civitaiSubview =
    typeof src.civitaiSubview === "string" && src.civitaiSubview.trim()
      ? src.civitaiSubview.trim()
      : base.civitaiSubview;
  return {
    agentFocus,
    civitaiSubview,
    gallery: normalizeLibraryFilters(src.gallery, base.gallery),
    favorites: normalizeLibraryFilters(src.favorites, base.favorites),
    search: normalizeLibraryFilters(src.search, base.search),
  };
}

/**
 * Re-apply pending archive flags after a server-wins hydrate.
 * `pending` is a Map/object of sessionId → archived boolean.
 */
export function applyPendingSessionArchives(list, pending) {
  const map =
    pending instanceof Map
      ? pending
      : new Map(
          Object.entries(pending && typeof pending === "object" ? pending : {}).map(
            ([id, archived]) => [id, !!archived],
          ),
        );
  if (!map.size || !Array.isArray(list)) return Array.isArray(list) ? list : [];
  const stamp = new Date().toISOString();
  return list.map((entry) => {
    if (!entry?.id || !map.has(entry.id)) return entry;
    return {
      ...entry,
      archived: !!map.get(entry.id),
      updatedAt: stamp,
    };
  });
}

/**
 * Drop favorites whose keys intersect a pending-removal set (until PUT succeeds).
 * `keysForItem(item) => string[]` is injected (App owns match keys).
 */
export function applyPendingFavoriteRemovals(list, pendingKeys, keysForItem) {
  const pending =
    pendingKeys instanceof Set
      ? pendingKeys
      : new Set(Array.isArray(pendingKeys) ? pendingKeys : []);
  if (!pending.size || !Array.isArray(list)) return Array.isArray(list) ? list : [];
  const keyFn = typeof keysForItem === "function" ? keysForItem : () => [];
  return list.filter((item) => {
    const keys = keyFn(item) || [];
    return !keys.some((k) => pending.has(k));
  });
}

/**
 * Two-client merge sketch for opaque favorite lists: start from server (SoT on
 * hydrate), then drop ids still pending local removal.
 */
export function mergeFavoritesForPut(localList, serverList, pendingRemovedKeys, keysForItem) {
  const base = Array.isArray(serverList) ? serverList : [];
  const local = Array.isArray(localList) ? localList : [];
  // Prefer local snapshot when it is the intentional mutation source (removals
  // already applied locally); still strip pending keys for race safety.
  const source = local.length || pendingRemovedKeys?.size ? local : base;
  return applyPendingFavoriteRemovals(source, pendingRemovedKeys, keysForItem);
}

/**
 * Empty / missing numeric form fields become null for typed workspace PUT.
 * Finite numbers (including numeric strings) stay numbers.
 */
export function coerceOptionalNumber(value) {
  if (value === "" || value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Workspace PUT generation block. Typed API fields reject empty strings.
 * Non-numeric keys pass through unchanged.
 */
export function coerceWorkspaceGeneration(form) {
  // Leave an omitted generation block unchanged so a bearer-mismatch PUT
  // still sends `{}` instead of inventing null numeric fields.
  if (!form || typeof form !== "object" || !Object.keys(form).length) {
    return form && typeof form === "object" ? form : {};
  }
  const src = form;
  const quantity = coerceOptionalNumber(src.quantity);
  return {
    ...src,
    cfg: coerceOptionalNumber(src.cfg),
    steps: coerceOptionalNumber(src.steps),
    clipSkip: coerceOptionalNumber(src.clipSkip),
    seed: coerceOptionalNumber(src.seed),
    lastSeed:
      src.lastSeed === "" || src.lastSeed == null
        ? null
        : coerceOptionalNumber(src.lastSeed),
    quantity: quantity == null ? 1 : quantity,
  };
}

/**
 * User-visible workspace save failure. 412/409 stay silent here because the
 * caller rehydrates on revision conflict. Other failures (including 422) must
 * not be swallowed.
 */

/**
 * Drop inline data: URLs from a workspace PUT. Gallery files stay on disk
 * via artifactIds; embedding base64 in sessions trips nginx 413 (1m default).
 */
export function stripInlineDataUrls(value) {
  if (typeof value === "string") {
    if (/^data:(image|video)\//i.test(value) && value.length > 256) return "";
    return value;
  }
  if (Array.isArray(value)) return value.map(stripInlineDataUrls);
  if (value && typeof value === "object") {
    const out = Array.isArray(value) ? [] : {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = stripInlineDataUrls(v);
    }
    return out;
  }
  return value;
}

export function workspaceSaveFailureMessage(err) {
  const status = Number(err?.status);
  if (status === 412 || status === 409) return null;
  if (
    err?.code === "workspace_revision_conflict" ||
    err?.code === "workspace_conflict"
  ) {
    return null;
  }
  if (Number.isFinite(status) && status > 0) {
    return `Workspace save failed (${status}). The reply is not saved on the server yet.`;
  }
  const detail = typeof err?.message === "string" ? err.message.trim() : "";
  return detail
    ? `Workspace save failed: ${detail}`
    : "Workspace save failed. The reply is not saved on the server yet.";
}
