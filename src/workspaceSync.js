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
        session: normalizeSession(entry.session),
      };
    }
    return {
      id: entry?.id || makeSessionId(),
      title: entry?.title || "Session",
      archived: Boolean(entry?.archived),
      session: normalizeSession(entry),
    };
  });
}

/**
 * Ongoing sync only (after hydrate): union by session id, newer updatedAt wins.
 * Not used for first-login / hydrate conflicts (server replaces local there).
 * `excludeIds`: pending local deletions — drop those ids from both sides until PUT succeeds.
 */
export function mergeSessionsByUpdatedAt(localList, serverList, { excludeIds } = {}) {
  const exclude =
    excludeIds instanceof Set
      ? excludeIds
      : new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const byId = new Map();
  for (const entry of serverList || []) {
    if (!entry?.id || exclude.has(entry.id)) continue;
    byId.set(entry.id, entry);
  }
  for (const entry of localList || []) {
    if (!entry?.id || exclude.has(entry.id)) continue;
    const prev = byId.get(entry.id);
    if (!prev || sessionUpdatedAtMs(entry) >= sessionUpdatedAtMs(prev)) {
      byId.set(entry.id, entry);
    }
  }
  const out = [];
  const seen = new Set();
  for (const entry of localList || []) {
    if (!entry?.id || seen.has(entry.id) || exclude.has(entry.id)) continue;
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
