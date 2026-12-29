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

/** Weight from the community post when the A1111 filename is not the catalog title. */
export function communityLoraScale(lora, item) {
  const resources = Array.isArray(item?.resources) ? item.resources.filter(resourceLooksLikeLora) : [];
  const wantName = String(lora?.name || "").toLowerCase();
  const wantPath = String(lora?.path || "").toLowerCase();
  const named = resources.find((r) => {
    const n = String(r?.name || "").toLowerCase();
    if (!n) return false;
    if (wantName && (wantName.includes(n) || n.includes(wantName))) return true;
    if (wantPath && wantPath.includes(n.replace(/_/g, "-"))) return true;
    return false;
  });
  const pick = named || (resources.length === 1 ? resources[0] : null);
  const w = pick?.weight;
  if (w == null || w === "" || Number.isNaN(Number(w))) return undefined;
  return Number(w);
}
