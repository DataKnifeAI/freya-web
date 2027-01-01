/** Prompt fullness estimator: low / normal / high. */

const ADULT_HINT =
  /\b(nude|naked|nsfw|sex|porn|uncensored|pussy|penis|nipples|explicit)\b/i;

const CAMERA =
  /\b(cowboy shot|full body|upper body|looking at viewer|portrait|from behind|from side)\b/i;

const COUNT = /\b(?:\d+\+?)?(?:girl|boy|other)s?\b|\bsolo\b/i;

export function sessionHasAdultHint(texts) {
  return (Array.isArray(texts) ? texts : [texts]).some((t) => ADULT_HINT.test(String(t || "")));
}

export function estimatePrompt(text) {
  const raw = String(text || "").trim();
  const parts = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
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
      advice:
        "Will guess details. Add who, a count (1girl / solo), and a camera (cowboy shot or full body).",
    };
  }
  if (conflictCount || tooMany) {
    return {
      level: "high",
      advice: conflictCount
        ? "Girl and boy counts fight. Keep one lane, or say couple / 1girl, 1boy on purpose."
        : "Too many tags — CLIP drops the tail. Cut quality fluff and competing outfits.",
    };
  }
  return {
    level: "normal",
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
