/** Pin-card trigger hydration for Installed / Civitai cards. */

export function pinIsStyleOrLandscape(pin) {
  const kind = String(pin?.kind || pin?.modelType || "").toLowerCase();
  const name = String(pin?.name || "").toLowerCase();
  return (
    kind.includes("style") ||
    kind.includes("landscape") ||
    name.includes("style") ||
    name.includes("landscape")
  );
}

export function pinHeadline(name) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const cut = raw
    .split(/[(~|・]/)[0]
    .trim()
    .replace(/[-–—\s]+$/g, "")
    .trim();
  if (cut.length < 2 || cut.length > 80) return "";
  return cut;
}

export function pinParenTrigger(name) {
  const raw = String(name || "");
  const start = raw.indexOf("(");
  if (start < 0) return "";
  const end = raw.indexOf(")", start + 1);
  if (end < 0) return "";
  const inner = raw.slice(start + 1, end).trim();
  if (!inner || inner.length > 40) return "";
  if (/[0-9]/.test(inner)) return "";
  const lower = inner.toLowerCase();
  if (lower.includes("outfit") || lower.includes("version") || lower.includes("style")) {
    return "";
  }
  return inner;
}

export function pinTriggerWord(item) {
  const direct = String(item?.triggerWord || "").trim();
  if (direct) return direct;
  const words = Array.isArray(item?.trainedWords) ? item.trainedWords : [];
  for (const w of words) {
    const t = String(w || "").trim();
    if (t) return t;
  }
  return "";
}

export function pinFallbackTriggers(pin) {
  if (pinIsStyleOrLandscape(pin)) return [];
  const out = [];
  const headline = pinHeadline(pin?.name);
  if (headline) out.push(headline);
  const paren = pinParenTrigger(pin?.name);
  if (paren && !out.some((word) => word.toLowerCase() === paren.toLowerCase())) {
    out.push(paren);
  }
  return out;
}

export function pinTriggerList(pin) {
  const raw = pinTriggerWord(pin);
  if (raw) {
    return raw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return pinFallbackTriggers(pin);
}

export function pinCoversLookup(pins, query, message) {
  const hay = `${query || ""} ${message || ""}`.toLowerCase();
  return (pins || []).some((pin) => {
    if (pinIsStyleOrLandscape(pin)) return false;
    const headline = pinHeadline(pin?.name).toLowerCase();
    if (headline.length >= 3 && hay.includes(headline)) return true;
    const subject = String(pin?.subject || "")
      .trim()
      .toLowerCase();
    return subject.length >= 3 && hay.includes(subject);
  });
}

export function mergePinFromInstalled(item, installed) {
  const live = installed || {};
  const merged = {
    ...item,
    ...live,
    path: live.path || item?.path || null,
    subject: live.subject || item?.subject || null,
    kind: live.kind || item?.kind || null,
    trainedWords: live.trainedWords?.length ? live.trainedWords : item?.trainedWords,
  };
  const listed = pinTriggerWord(live) || pinTriggerWord(item);
  merged.triggerWord = listed || pinFallbackTriggers(merged).join(", ") || null;
  return merged;
}
