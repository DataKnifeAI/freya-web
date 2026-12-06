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
