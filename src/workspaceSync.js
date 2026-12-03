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
 */
export function mergeSessionsByUpdatedAt(localList, serverList) {
  const byId = new Map();
  for (const entry of serverList || []) {
    if (!entry?.id) continue;
    byId.set(entry.id, entry);
  }
  for (const entry of localList || []) {
    if (!entry?.id) continue;
    const prev = byId.get(entry.id);
    if (!prev || sessionUpdatedAtMs(entry) >= sessionUpdatedAtMs(prev)) {
      byId.set(entry.id, entry);
    }
  }
  const out = [];
  const seen = new Set();
  for (const entry of localList || []) {
    if (!entry?.id || seen.has(entry.id)) continue;
    const picked = byId.get(entry.id);
    if (picked) {
      out.push(picked);
      seen.add(entry.id);
    }
  }
  for (const entry of serverList || []) {
    if (!entry?.id || seen.has(entry.id)) continue;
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
