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

function alnumCore(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/v?\d+$/g, "");
}

function fileStem(path) {
  return String(path || "")
    .split(/[\\\\/]/)
    .pop()
    .replace(/\.[^.]+$/, "");
}

function resourceMatchesPin(resource, lora) {
  const r = alnumCore(resource?.name);
  if (!r || r.length < 6) return false;
  const pathCore = alnumCore(fileStem(lora?.path));
  if (pathCore.length >= 6 && (pathCore === r || pathCore.startsWith(r) || r.startsWith(pathCore))) {
    return true;
  }
  return false;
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
