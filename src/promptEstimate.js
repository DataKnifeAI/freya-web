/** Prompt fullness estimator: too low / balanced / too high. */

const ADULT_HINT =
  /\b(nude|naked|nsfw|sex|porn|uncensored|pussy|penis|nipples|explicit)\b/i;

const CAMERA =
  /\b(cowboy shot|full body|upper body|looking at viewer|portrait|from behind|from side)\b/i;

const COUNT = /\b(?:\d+\+?)?(?:girl|boy|other)s?\b|\bsolo\b/i;

export const GAUGE_LABELS = {
  low: "Too low",
  balanced: "Balanced",
  high: "Too high",
};

export const THANOS_QUOTE = "Perfectly balanced, as all things should be. — T.";

export function sessionHasAdultHint(texts) {
  return (Array.isArray(texts) ? texts : [texts]).some((t) => ADULT_HINT.test(String(t || "")));
}

export function splitPromptTags(text) {
  return String(text || "")
    .split(/[,;\n]/)
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
}

export function uniquePromptTags(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const t of splitPromptTags(list)) {
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

const WHO_NL =
  /\b(?:girl|boy|woman|man|lady|guy|person|people|character|knight|witch|android|catgirl|hero|figure)\b|\b(?:she|he|they)\b/i;
const PLACE_NL =
  /\b(?:cafe|beach|street|room|forest|city|balcony|kitchen|bedroom|rooftop|cliff|garden|station|train|office|park|night|sunset|rain)\b|\b(?:on|in|at|inside|outside)\s+\w+/i;
const POSE_NL =
  /\b(?:stand(?:ing)?|sit(?:ting)?|walk(?:ing)?|smil(?:e|ing)|look(?:ing)?|lean(?:ing)?|kneel(?:ing)?|run(?:ning)?|hold(?:ing)?|wear(?:ing)?|pose)\b/i;

/** Comma lists stay tags only when every part is ≤3 words; long first clause is English. */
export function looksLikeTagPrompt(text) {
  const raw = String(text || "").trim();
  if (!raw) return false;
  if (/^(?:draw|make a|make an)\b/i.test(raw)) return false;
  const parts = splitPromptTags(raw);
  const firstWords = (parts[0] || "").split(/\s+/).filter(Boolean);
  if (firstWords.length >= 6) return false;
  if (parts.length === 1) {
    if (POSE_NL.test(raw) || PLACE_NL.test(raw)) return false;
    return firstWords.length <= 3;
  }
  const allShort = parts.every((p) => p.split(/\s+/).filter(Boolean).length <= 3);
  if (!allShort) return false;
  if (COUNT.test(raw)) return true;
  const englishClause = parts.some(
    (p) => !COUNT.test(p) && WHO_NL.test(p) && (POSE_NL.test(p) || PLACE_NL.test(p)),
  );
  if (englishClause) return false;
  return true;
}

function band(level, advice) {
  return { level, label: GAUGE_LABELS[level], advice };
}

export function estimatePrompt(text, extras = {}) {
  const composer = String(text || "").trim();
  const positive = String(extras.positive || "").trim();
  const negative = String(extras.negative || "").trim();
  const tagMode = looksLikeTagPrompt(composer) || (!composer && looksLikeTagPrompt(positive));
  const pos = uniquePromptTags(tagMode ? composer : "", positive);
  const neg = uniquePromptTags(negative);
  const negSet = new Set(neg.map((t) => t.toLowerCase()));
  const hay = tagMode
    ? pos.join(", ")
    : [composer, positive].filter(Boolean).join(", ");
  const posNegFight = tagMode
    ? pos.some((t) => negSet.has(t.toLowerCase()))
    : neg
        .filter((t) => t.length >= 4)
        .some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay));
  const words = hay.split(/\s+/).filter(Boolean);
  const parts = tagMode ? pos : splitPromptTags(hay);
  const hasCount = COUNT.test(hay);
  const hasCamera = CAMERA.test(hay);
  const girl = /\b(?:\d+\+?)?girls?\b/i.test(hay);
  const boy = /\b(?:\d+\+?)?boys?\b/i.test(hay);
  const mixedOk = /\bcouple\b/i.test(hay);
  const conflictCount = girl && boy && !mixedOk;

  if (posNegFight || conflictCount) {
    return band(
      "high",
      posNegFight
        ? tagMode
          ? "Same tag in + and −."
          : "The same detail is in the prompt and in negatives."
        : tagMode
          ? "Counts fight — pick a lane."
          : "Girl and boy in one line — pick a lane or say couple.",
    );
  }

  if (tagMode) {
    const n = parts.length > 1 ? parts.length : words.length;
    const tooMany = words.length > 42 || parts.length > 20;
    if (!hay || (n < 4 && !hasCount && !hasCamera)) {
      return band("low", "Add who, a count, and a camera.");
    }
    if (tooMany) return band("high", "Too many tags.");
    return band("balanced", "Ready to generate.");
  }

  const who = WHO_NL.test(hay);
  const place = PLACE_NL.test(hay);
  const pose = POSE_NL.test(hay) || hasCamera;
  const slots = [who, place, pose].filter(Boolean).length;
  const tooLong = words.length > 55;
  if (!hay || (words.length < 4 && !(hasCount && hasCamera)) || (slots < 2 && !(hasCount || hasCamera))) {
    return band("low", "Say who, what they're doing, and where.");
  }
  if (tooLong) return band("high", "Too much in one sentence — cut competing details.");
  return band("balanced", "Ready to generate.");
}

export const RANDOMIZE_SFW_QUERIES = [
  "portrait illustration",
  "landscape scenery",
  "knight armor",
  "cafe interior",
  "rainy street",
  "cat sitting",
  "library reading",
  "sunset rooftop",
];

export const RANDOMIZE_SFW_TAGS = [
  "looking at viewer",
  "smile",
  "cowboy shot",
  "simple background",
  "standing",
];

export function pickRandom(list) {
  const arr = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!arr.length) return "";
  return arr[Math.floor(Math.random() * arr.length)];
}

export function inspireQuery(prompt) {
  return String(prompt || "")
    .replace(/<lora:[^>]+>/gi, " ")
    .replace(/^[\s,;]+/, "")
    .split(/[,\n]/)[0]
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(" ");
}

export function allowAdultSuggest({ allowNsfw, sessionHint }) {
  return Boolean(allowNsfw) && Boolean(sessionHint);
}

export function coveringPins(session) {
  return (session?.pinnedLoras || []).filter((p) => {
    if (!p) return false;
    const kind = String(p.kind || p.type || "").toLowerCase();
    if (kind.includes("checkpoint")) return false;
    return Boolean(p.path || p.name || p.modelId || p.versionId || p.modelVersionId);
  });
}

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9+]+/i)
    .filter((t) => t.length > 1);
}

export function overlapScore(prompt, imagePrompt) {
  const want = new Set(tokenize(prompt));
  if (!want.size) return 0;
  let n = 0;
  for (const t of tokenize(imagePrompt)) {
    if (want.has(t)) n += 1;
  }
  return n;
}

export function pickCommunityImage(images, { mode, prompt, adultOk } = {}) {
  let list = (Array.isArray(images) ? images : []).filter((img) => img && img.prompt);
  if (!adultOk) {
    list = list.filter((img) => !img.nsfw && String(img.nsfwLevel || "").toUpperCase() !== "X");
  }
  if (!list.length) return null;
  if (mode === "inspire") {
    const ranked = list
      .map((img) => ({ img, s: overlapScore(prompt, img.prompt) }))
      .sort((a, b) => b.s - a.s);
    return ranked[0].s > 0 ? ranked[0].img : null;
  }
  return pickRandom(list);
}
