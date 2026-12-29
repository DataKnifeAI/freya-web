/** Community copy: A1111 tags vs Freya adapter pins. */

export function stripA1111ResourceTags(prompt) {
  let rest = String(prompt || "");
  let out = "";
  while (rest) {
    const lower = rest.toLowerCase();
    const hits = ["<lora:", "<lyco:"]
      .map((tag) => lower.indexOf(tag))
      .filter((i) => i >= 0);
    if (!hits.length) {
      out += rest;
      break;
    }
    const p = Math.min(...hits);
    out += rest.slice(0, p);
    const tail = rest.slice(p);
    const end = tail.indexOf(">");
    if (end < 0) {
      out += tail;
      break;
    }
    rest = tail.slice(end + 1);
  }
  return out.replace(/[ \t]+$/g, "").replace(/ ,/g, ",").replace(/,\s*,/g, ",").trim();
}

export function appendMissingLoraTriggers(prompt, loras) {
  let next = stripA1111ResourceTags(prompt);
  const lower = next.toLowerCase();
  const add = [];
  for (const lora of loras || []) {
    const raw = String(lora?.triggerWord || "").trim();
    const first = raw.split("||")[0].split(",")[0].trim();
    if (!first) continue;
    if (lower.includes(first.toLowerCase())) continue;
    add.push(first);
  }
  if (!add.length) return next;
  return next ? `${next}, ${add.join(", ")}` : add.join(", ");
}


function resourceLooksLikeLora(resource) {
  const t = String(resource?.type || resource?.modelType || "").toLowerCase();
  return t.includes("lora") || t === "locon" || t === "lycoris" || t === "lyco" || t === "dora";
}

function alnum(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function fileStem(path) {
  return String(path || "")
    .split(/[\\/]/)
    .pop()
    .replace(/\.[^.]+$/, "");
}

function stripEpoch(stem) {
  return String(stem || "").replace(/-0+\d+$/i, "");
}

function stripSlot(name) {
  return String(name || "").replace(/_\d+$/, "");
}

function resourceMatchesPin(resource, lora) {
  const name = String(resource?.name || "");
  const stem = fileStem(lora?.path);
  const r = alnum(name);
  const p = alnum(stem);
  if (r.length >= 6 && p.length >= 6 && r === p) return true;
  const pEpoch = alnum(stripEpoch(stem));
  const rSlot = alnum(stripSlot(name));
  return pEpoch.length >= 6 && rSlot.length >= 6 && pEpoch === rSlot && pEpoch !== p;
}

/** Weight from the community post when the A1111 filename is not the catalog title. */
export function communityLoraScale(lora, item) {
  const resources = Array.isArray(item?.resources) ? item.resources.filter(resourceLooksLikeLora) : [];
  const pick = resources.find((r) => resourceMatchesPin(r, lora));
  const w = pick?.weight;
  if (w == null || w === "" || Number.isNaN(Number(w))) return undefined;
  const n = Number(w);
  if (n <= 0 || n > 2) return undefined;
  return n;
}


function pinVersionId(lora) {
  const v = lora?.versionId ?? lora?.modelVersionId;
  return v == null || v === "" ? "" : String(v);
}

function itemVersionIds(item) {
  const ids = [];
  if (item?.modelVersionId != null && item.modelVersionId !== "") ids.push(String(item.modelVersionId));
  for (const id of item?.modelVersionIds || []) {
    if (id != null && id !== "") ids.push(String(id));
  }
  return ids;
}

function finiteWeight(w) {
  if (w == null || w === "") return undefined;
  const n = Number(w);
  if (!Number.isFinite(n) || n <= 0 || n > 2) return undefined;
  return n;
}

/** Copy uses the post weight even when the worker file is the catalog title. */
export function communityCopyScale(lora, item, resource) {
  const matched = communityLoraScale(lora, item);
  if (matched != null) return matched;
  const fromResource = finiteWeight(resource?.weight);
  if (fromResource != null) return fromResource;
  const vid = pinVersionId(lora);
  if (!vid || !itemVersionIds(item).includes(vid)) return undefined;
  const loras = Array.isArray(item?.resources) ? item.resources.filter(resourceLooksLikeLora) : [];
  if (loras.length !== 1) return undefined;
  return finiteWeight(loras[0].weight);
}


const VAE_SKIP = new Set(["", "automatic", "none", "baked vae"]);

/** Installed models/vae path for an A1111 VAE filename. */
export function communityVaePath(assets, name) {
  const raw = String(name || "").trim();
  if (!raw || VAE_SKIP.has(raw.toLowerCase())) return "";
  const want = raw.replace(/\\/g, "/").split("/").pop().toLowerCase();
  const list = Array.isArray(assets) ? assets : [];
  const hit = list.find((a) => {
    const kind = String(a?.kind || a?.type || "").toLowerCase();
    const path = String(a?.path || "").replace(/\\/g, "/");
    if (kind && kind !== "vae" && !path.toLowerCase().startsWith("vae/")) return false;
    const base = (path.split("/").pop() || String(a?.name || "")).toLowerCase();
    return base === want;
  });
  if (!hit) return raw;
  const path = String(hit.path || "").replace(/\\/g, "/");
  return path.startsWith("vae/") ? path : `vae/${path.split("/").pop()}`;
}


/** A1111 After Detailer block from a community image. */
export function communityAdetailer(item) {
  if (item?.adetailer && typeof item.adetailer === "object" && item.adetailer.model) {
    return item.adetailer;
  }
  const meta = item?.meta && typeof item.meta === "object" ? item.meta : item || {};
  const model = String(meta["ADetailer model"] || meta.adetailerModel || "").trim();
  if (!model || model.toLowerCase() === "none") return null;
  const num = (v, d) => {
    if (v == null || v === "") return d;
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  };
  return {
    model,
    confidence: num(meta["ADetailer confidence"] ?? meta.adetailerConfidence, 0.3),
    denoising: num(meta["ADetailer denoising strength"] ?? meta.adetailerDenoisingStrength, 0.4),
    maskBlur: num(meta["ADetailer mask blur"] ?? meta.adetailerMaskBlur, 4),
    dilate: num(meta["ADetailer dilate erode"] ?? meta.adetailerDilateErode, 4),
    padding: num(meta["ADetailer inpaint padding"] ?? meta.adetailerInpaintPadding, 32),
    onlyMasked: String(meta["ADetailer inpaint only masked"] ?? meta.adetailerInpaintOnlyMasked ?? "true").toLowerCase() !== "false",
  };
}
