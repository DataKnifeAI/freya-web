/** Pin-card trigger hydration for Installed / Civitai cards. */

export function pinIsStyleOrLandscape(pin) {
  const kind = String(pin?.kind || pin?.modelType || "");
  const name = String(pin?.name || "");
  const tokens = (s) =>
    String(s)
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter(Boolean);
  const kindTokens = tokens(kind);
  const nameTokens = tokens(name);
  return (
    kindTokens.includes("style") ||
    kindTokens.includes("landscape") ||
    nameTokens.includes("style") ||
    nameTokens.includes("landscape")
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

/** First activation token (trainedWords slot / || / comma), not catalog headline. */
function firstSlotToken(raw) {
  return String(raw || "").split("||")[0].split(",")[0].trim();
}

function isHeadlineFallbackToken(item, token) {
  const t = String(token || "").toLowerCase();
  if (!t) return true;
  return pinFallbackTriggers(item).some((word) => word.toLowerCase() === t);
}

/** First activation token. User triggerWord wins unless it is the catalog headline. */
export function pinActivationToken(item) {
  const fromUser = firstSlotToken(item?.triggerWord);
  if (fromUser && !isHeadlineFallbackToken(item, fromUser)) return fromUser;
  const words = Array.isArray(item?.trainedWords) ? item.trainedWords : [];
  for (const w of words) {
    const token = firstSlotToken(w);
    if (token && !isHeadlineFallbackToken(item, token)) return token;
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
  const hay = `${query || ""} ${message || ""}`;
  return (pins || []).some((pin) => {
    if (pinIsStyleOrLandscape(pin)) return false;
    const headline = pinHeadline(pin?.name);
    if (headline.length >= 3 && triggerPresent(hay, headline)) return true;
    const subject = String(pin?.subject || "").trim();
    return subject.length >= 3 && triggerPresent(hay, subject);
  });
}

function triggerPresent(prompt, word) {
  const escaped = String(word || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return false;
  return new RegExp(`(^|[^a-z0-9_])${escaped}([^a-z0-9_]|$)`, "i").test(prompt);
}

export function mergePinFromInstalled(item, installed, catalog) {
  const live = installed || {};
  const overlay =
    catalog && (catalog.trainedWords?.length || pinTriggerWord(catalog)) ? catalog : {};
  const trainedWords = live.trainedWords?.length
    ? live.trainedWords
    : overlay.trainedWords?.length
      ? overlay.trainedWords
      : item?.trainedWords;
  const merged = {
    ...item,
    ...live,
    path: live.path || item?.path || null,
    subject: live.subject || item?.subject || null,
    kind: live.kind || item?.kind || null,
    trainedWords,
  };
  merged.triggerWord =
    pinActivationToken(merged) ||
    pinActivationToken(overlay) ||
    pinActivationToken(item) ||
    pinFallbackTriggers(merged).join(", ") ||
    null;
  return merged;
}

function samePin(a, b) {
  const ap = String(a?.path || "").toLowerCase();
  const bp = String(b?.path || "").toLowerCase();
  if (ap && bp && ap === bp) return true;
  return String(a?.name || "").toLowerCase() === String(b?.name || "").toLowerCase();
}

export function chatPinPayload(pin) {
  const named = String(pin?.name || "").trim();
  const stem = String(pin?.path || "")
    .split("/")
    .pop()
    .replace(/\.(safetensors|ckpt)$/i, "");
  const name = named || stem;
  const subject = String(pin?.subject || pinHeadline(name) || "").trim();
  return {
    name,
    scale: pin?.scale ?? 1.0,
    path: pin?.path || undefined,
    baseModel: pin?.baseModel || undefined,
    versionId: pin?.versionId ?? undefined,
    modelId: pin?.modelId ?? pin?.civitaiModelId ?? undefined,
    triggerWord: pinActivationToken(pin) || pin?.triggerWord || undefined,
    subject: subject || undefined,
    modelType: pin?.modelType || undefined,
    kind: pin?.kind || pin?.modelType || undefined,
  };
}

export function mergePinsKeepTrigger(applied, previous) {
  const prev = previous || [];
  return (applied || []).map((pin) => {
    const match = prev.find((p) => samePin(p, pin));
    const trigger = pinTriggerWord(pin) || pinTriggerWord(match);
    const catalogName =
      pinHeadline(pin?.name) && String(pin?.name || "").includes("(")
        ? pin.name
        : match?.name || pin?.name;
    const headlineName = pinHeadline(catalogName) ? catalogName : match?.name || pin?.name;
    return {
      ...match,
      ...pin,
      name: headlineName,
      triggerWord: trigger || pinFallbackTriggers({ ...match, ...pin, name: headlineName }).join(", ") || null,
      subject: pin?.subject || match?.subject || pinHeadline(headlineName) || null,
    };
  });
}
