import { isMockMode, mockApi } from "./mockApi.js";

export { isMockMode };

/** Fired when a live API call returns 401 — UI should show Sign in. */
export const AUTH_REQUIRED_EVENT = "freya:auth-required";

const AUTH_STORAGE_KEYS = [
  "freya.apiToken",
  "freya.username",
  "freya.displayName",
  "freya.role",
  "freya.authMethod",
];

/** Drop Freya session keys from localStorage (SSO / admin bearer). Does not touch VITE_*. */
export function clearBrowserAuthSession() {
  if (typeof localStorage === "undefined") return;
  for (const key of AUTH_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* private mode / quota */
    }
  }
}

/**
 * Current browser bearer.
 * localStorage session (SSO / admin login) wins over any build-time
 * VITE_FREYA_API_TOKEN so Authentik/admin sign-in cannot be shadowed by a
 * stale machine token baked into the bundle.
 */
export function readBrowserBearer() {
  try {
    const local =
      (typeof localStorage !== "undefined" && localStorage.getItem("freya.apiToken")) || "";
    if (String(local || "").trim()) return String(local).trim();
  } catch {
    /* ignore */
  }
  const baked =
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_FREYA_API_TOKEN) || "";
  return String(baked || "").trim();
}

function apiAuthHeaders(bearerOverride) {
  const token =
    bearerOverride != null && String(bearerOverride).trim()
      ? String(bearerOverride).trim()
      : readBrowserBearer();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

export function hasBrowserBearer() {
  return Boolean(readBrowserBearer());
}

function dispatchAuthRequired(path, message) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(AUTH_REQUIRED_EVENT, {
      detail: { path, message: message || "Unauthorized" },
    }),
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function api(path, opts) {
  if (isMockMode()) {
    const data = await mockApi(path, opts);
    if (data && data.__redirect) {
      return data;
    }
    return data;
  }

  // Pass opts.signal through so callers can AbortController-cancel (e.g. Civitai search).
  // GET lists (worker checkpoints/LoRAs, /v1/models) must not stick in the HTTP cache
  // after an install or delete. Callers can still override `cache`.
  // opts.bearer binds Authorization to a captured credential (workspace account binding).
  // opts._authRetry is internal — one delayed retry on 401 after a fresh SSO mint.
  // opts.suppressAuthEvent skips freya:auth-required (used by the login-gate probe).
  const method = String(opts?.method || "GET").toUpperCase();
  const {
    bearer: bearerOverride,
    meta: _meta,
    _authRetry,
    suppressAuthEvent,
    ...fetchOpts
  } = opts || {};
  // Capture once so a mid-flight localStorage change cannot swap credentials on retry.
  const requestBearer =
    bearerOverride != null && String(bearerOverride).trim()
      ? String(bearerOverride).trim()
      : readBrowserBearer();
  const res = await fetch(path, {
    cache: method === "GET" || method === "HEAD" ? "no-store" : undefined,
    ...fetchOpts,
    headers: {
      "Content-Type": "application/json",
      ...apiAuthHeaders(requestBearer),
      ...(opts?.headers || {}),
    },
  });

  // Image endpoints may return binary — not used by App today (uses URL strings).
  const ct = res.headers.get("content-type") || "";
  if (ct.startsWith("image/")) {
    const blob = await res.blob();
    return { __redirect: URL.createObjectURL(blob) };
  }

  const data = await res.json().catch(() => ({}));
  const etag = res.headers.get("etag");
  if (!res.ok) {
    if (res.status === 401) {
      // Fresh Authentik SSO can mint on one API pod while the next request hits
      // another before sessions.json is visible — retry once before surfacing login.
      if (requestBearer && !_authRetry) {
        await sleep(280);
        return api(path, { ...(opts || {}), bearer: requestBearer, _authRetry: true });
      }
      if (!suppressAuthEvent) {
        dispatchAuthRequired(path, data.error || "Unauthorized");
      }
      const err = new Error(
        "Unauthorized (401) — Sign in with admin username and password.",
      );
      err.status = 401;
      throw err;
    }
    const err = new Error(data.error || res.statusText || `HTTP ${res.status}`);
    if (data.code) err.code = data.code;
    if (data.versionId != null) err.versionId = data.versionId;
    if (data.modelId != null) err.modelId = data.modelId;
    if (data.revision != null) err.revision = data.revision;
    err.status = res.status;
    err.etag = etag || null;
    throw err;
  }
  // Workspace (and similar) callers need ETag / status without changing default callers.
  if (opts?.meta) {
    return { data, etag, status: res.status };
  }
  return data;
}

/** Chat turn. Live API streams status lines, then one result object. */
export async function postChat(body, onStatus) {
  if (isMockMode()) {
    onStatus?.("Thinking");
    const msgs = Array.isArray(body?.messages) ? body.messages : [];
    if (!body?.confirm && msgs.length === 0) onStatus?.("Searching");
    return mockApi("/v1/chat", { method: "POST", body: JSON.stringify(body) });
  }

  const requestBearer = readBrowserBearer();
  const res = await fetch("/v1/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
      ...apiAuthHeaders(requestBearer),
    },
    body: JSON.stringify({ ...body, stream: true }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (requestBearer) {
        await sleep(280);
        const retry = await fetch("/v1/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson",
            ...apiAuthHeaders(requestBearer),
          },
          body: JSON.stringify({ ...body, stream: true }),
        });
        if (retry.ok) {
          return readChatStream(retry, onStatus);
        }
        const retryData = await retry.json().catch(() => ({}));
        if (retry.status === 401) {
          dispatchAuthRequired("/v1/chat", retryData.error || data.error || "Unauthorized");
          const err = new Error(
            "Unauthorized (401) — Sign in with admin username and password.",
          );
          err.status = 401;
          throw err;
        }
        const err = new Error(
          retryData.error || retry.statusText || `HTTP ${retry.status}`,
        );
        err.status = retry.status;
        throw err;
      }
      dispatchAuthRequired("/v1/chat", data.error || "Unauthorized");
      const err = new Error(
        "Unauthorized (401) — Sign in with admin username and password.",
      );
      err.status = 401;
      throw err;
    }
    const err = new Error(data.error || res.statusText || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return readChatStream(res, onStatus);
}

async function readChatStream(res, onStatus) {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("ndjson")) {
    const data = await res.json().catch(() => ({}));
    if (data?.error && data.reply == null && !Array.isArray(data.actions)) {
      throw new Error(data.error);
    }
    return data;
  }
  const reader = res.body?.getReader();
  if (!reader) {
    const data = await res.json();
    return data;
  }
  const decoder = new TextDecoder();
  let buf = "";
  let result = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buf += decoder.decode();
      break;
    }
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.type === "status" && msg.status) onStatus?.(msg.status);
      else if (msg.type === "result") result = msg.data;
      else if (msg.type === "error") throw new Error(msg.error || "Chat failed");
      else if (msg.reply != null || Array.isArray(msg.actions)) result = msg;
    }
  }
  const tail = buf.trim();
  if (tail) {
    try {
      const msg = JSON.parse(tail);
      if (msg.type === "status" && msg.status) onStatus?.(msg.status);
      else if (msg.type === "result") result = msg.data;
      else if (msg.type === "error") throw new Error(msg.error || "Chat failed");
      else if (msg.reply != null || Array.isArray(msg.actions)) result = msg;
    } catch (err) {
      if (err instanceof SyntaxError) {
        /* trailing partial chunk */
      } else {
        throw err;
      }
    }
  }
  if (!result) throw new Error("Chat ended without a reply");
  return result;
}
