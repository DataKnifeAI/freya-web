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

export function estimatePrompt(text, extras = {}) {
  const pos = uniquePromptTags(text, extras.positive || "");
  const neg = uniquePromptTags(extras.negative || "");
  const negSet = new Set(neg.map((t) => t.toLowerCase()));
  const posNegFight = pos.some((t) => negSet.has(t.toLowerCase()));
  const raw = pos.join(", ");
  const parts = pos;
  const words = raw.split(/\s+/).filter(Boolean);
  const n = parts.length > 1 ? parts.length : words.length;
  const hasCount = COUNT.test(raw);
  const hasCamera = CAMERA.test(raw);
  const girl = /\b(?:\d+\+?)?girls?\b/i.test(raw);
  const boy = /\b(?:\d+\+?)?boys?\b/i.test(raw);
  const mixedOk = /\bcouple\b/i.test(raw);
  const conflictCount = girl && boy && !mixedOk;
  const tooMany = words.length > 42 || parts.length > 20;

  if (!raw || (n < 4 && !hasCount && !hasCamera)) {
    return {
      level: "low",
      label: GAUGE_LABELS.low,
      advice:
        "Will guess details. Add who, a count (1girl / solo), and a camera (cowboy shot or full body).",
    };
  }
  if (posNegFight || conflictCount || tooMany) {
    return {
      level: "high",
      label: GAUGE_LABELS.high,
      advice: posNegFight
        ? "A tag sits in both positive and negative. Pick one lane."
        : conflictCount
          ? "Girl and boy counts fight. Keep one lane, or say couple / 1girl, 1boy on purpose."
          : "Too many tags — CLIP drops the tail. Cut quality fluff and competing outfits.",
    };
  }
  return {
    level: "balanced",
    label: GAUGE_LABELS.balanced,
    advice: "Enough to reproduce and tweak. Pin a LoRA if you want a specific character.",
  };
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
