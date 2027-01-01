/** Per-session generation meta + gallery/log helpers. */

export function normalizeSessionGenMeta(raw, empty) {
  const s = raw && typeof raw === "object" ? raw : {};
  const base = empty && typeof empty === "object" ? empty : {};
  return {
    ...base,
    sampler: s.sampler || "",
    cfg: s.cfg ?? "",
    steps: s.steps ?? "",
    clipSkip: s.clipSkip ?? "",
    negativePrompt: s.negativePrompt || "",
    positivePrompt: s.positivePrompt || "",
    seed: s.seed ?? "",
    size: s.size || "",
    vae: s.vae || "",
    adetailer: s.adetailer || null,
    quantity: s.quantity || 1,
    source: s.source || "",
    sourceLabel: s.sourceLabel || "",
    locked: Boolean(s.locked),
    lastSeed: s.lastSeed ?? null,
    samplerApplied: s.samplerApplied || "",
    samplerNote: s.samplerNote || "",
    clipSkipApplied: s.clipSkipApplied ?? null,
    enhance: s.enhance || "",
  };
}

/** Artifact ids that belong to this session blob. */
export function sessionArtifactIds(entry) {
  const ids = new Set();
  const add = (id) => {
    if (id) ids.add(String(id));
  };
  if (!entry || typeof entry !== "object") return ids;
  add(entry.result?.artifactId);
  for (const r of entry.results || []) add(r?.artifactId);
  const sess = entry.session || {};
  add(sess.draft?.lastArtifactId);
  for (const m of sess.messages || []) {
    for (const id of m.artifactIds || []) add(id);
  }
  for (const t of sess.turns || []) {
    for (const id of t.artifactIds || []) add(id);
  }
  return ids;
}

export function filterGalleryForSession(gallery, entry, showAll) {
  const list = Array.isArray(gallery) ? gallery : [];
  if (showAll) return list;
  const ids = sessionArtifactIds(entry);
  if (ids.size === 0) return [];
  return list.filter((g) => ids.has(String(g.id || g.artifactId || "")));
}

export function sessionRawLog(entry, conversation) {
  const lines = [];
  const log = entry?.sessionLog;
  if (Array.isArray(log)) {
    for (const line of log) {
      if (line != null && String(line).trim()) lines.push(String(line));
    }
  }
  const msgs = conversation || entry?.session?.messages || [];
  for (const m of msgs) {
    for (const a of m.actions || []) {
      const status = a.status || "done";
      const err = a.error ? ` — ${a.error}` : "";
      lines.push(`${a.type || "action"} ${status}${err}`);
    }
  }
  return lines.join("\n");
}
