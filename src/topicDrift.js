/**
 * Cheap topic-drift heuristics and a classifier hook for ties.
 * Fixtures stay generic (example-*). Runtime subject labels come from the session.
 */

import { directMediaAsk, messageIsChatNotMedia } from "./mockApi.js";

export const FORK_TURN_THRESHOLD = 12;
export const OVERLAP_DROP = 0.2;
const WINDOW_TURNS = 4;

const STOP = new Set([
  "the", "and", "for", "with", "from", "that", "this", "then", "than", "into", "onto",
  "just", "please", "make", "draw", "show", "image", "picture", "video", "gif", "still", "photo",
  "generate", "create", "sketch", "illustrate", "illustration", "want", "need", "help", "some", "more", "same", "like",
  "keep", "only", "change", "new", "now", "also", "instead", "chat", "session", "anyway", "generate",
  "start", "over", "here", "going", "about", "after", "before", "while",
]);

const SLOT_WORDS = new Set([
  "lighting", "light", "pose", "crop", "weather", "seed", "style", "framing",
  "aspect", "mood", "setting", "background", "warmer", "cooler", "closer", "softer", "harsher",
  "darker", "brighter",
  "closeup", "wide", "portrait", "night", "morning", "evening",
  "install", "download", "trigger", "weight", "scale", "complaint",
]);

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .map((w) => w.trim())
    .filter((w) => (w.length >= 3 || /\P{ASCII}/u.test(w)) && !STOP.has(w) && !SLOT_WORDS.has(w));
}

const ACTION_WORDS = new Set([
  "running", "walking", "sleeping", "sitting", "standing", "flying", "jumping",
]);

const ADJECTIVES = new Set([
  "red", "blue", "green", "black", "white", "gold", "silver", "small", "large",
  "old", "young", "soft", "hard", "warm", "cool", "dark", "pale", "bright",
]);

function stripPoliteLead(message) {
  let text = String(message || "").trim().toLowerCase();
  const leads = [
    "could you please ",
    "can you please ",
    "would you please ",
    "will you please ",
    "could you ",
    "can you ",
    "would you ",
    "will you ",
    "please ",
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const lead of leads) {
      if (text.startsWith(lead) && text.length > lead.length) {
        text = text.slice(lead.length).trim();
        changed = true;
        break;
      }
    }
  }
  return text;
}

export function headNoun(message) {
  const list = tokens(stripPoliteLead(message));
  return list.find((w) => !ADJECTIVES.has(w)) || list[0] || "";
}

function normalizeToken(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]/gu, "");
}

function subjectTokens(raw) {
  return String(raw || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 || /\P{ASCII}/u.test(w));
}

function subjectOverlap(a, b) {
  const aa = normalizeToken(a);
  const bb = normalizeToken(b);
  if (!aa || !bb) return false;
  if (aa === bb) return true;
  return subjectTokens(a).includes(bb) || subjectTokens(b).includes(aa);
}

function subjectPhrase(message) {
  const raw = stripPoliteLead(message);
  const lower = raw;
  const cut = [" with ", " on ", " in ", " at ", " under ", " beside "]
    .map((prep) => lower.indexOf(prep))
    .filter((idx) => idx >= 0)
    .sort((a, b) => a - b)[0];
  const slice = cut == null ? raw : raw.slice(0, cut);
  const phrase = tokens(slice)
    .filter((word) => !ADJECTIVES.has(word) && !ACTION_WORDS.has(word))
    .join(" ");
  return phrase || headNoun(slice);
}

function quotedAt(text, index) {
  let quote = "";
  for (let i = 0; i < index; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "“" || ch === "”") {
      quote = ch === "“" ? "”" : ch;
    } else if (ch === "'" && !/[A-Za-z]/.test(text[i - 1] || "")) {
      quote = ch;
    }
  }
  return Boolean(quote);
}

function replacementNoun(message) {
  const raw = String(message || "");
  const lower = raw.toLowerCase();
  const marker = "subject to ";
  let from = 0;
  while (from < lower.length) {
    const subjectTo = lower.indexOf(marker, from);
    if (subjectTo < 0) break;
    const prefix = lower.slice(0, subjectTo);
    const isCommand = /(?:change|replace|switch|set)\s+(?:the\s+)?$/.test(prefix);
    if (isCommand && !quotedAt(raw, subjectTo)) {
      const rest = raw.slice(subjectTo + marker.length);
      const end = rest.toLowerCase().indexOf(" instead");
      const noun = subjectPhrase(end >= 0 ? rest.slice(0, end) : rest);
      if (noun) return noun;
    }
    from = subjectTo + marker.length;
  }
  const fronted = /\binstead of\b[^,]*,\s*(.*)$/i.exec(raw);
  if (fronted && fronted[1].trim()) {
    const noun = subjectPhrase(fronted[1]);
    if (noun) return noun;
  }
  let idx = lower.indexOf(", no,");
  let skip = 5;
  if (idx < 0) {
    idx = lower.indexOf(" no, a ");
    skip = 7;
  }
  if (idx < 0) {
    idx = lower.indexOf(" no, an ");
    skip = 8;
  }
  if (idx < 0) return "";
  return subjectPhrase(raw.slice(idx + skip));
}

function heldRequest(message) {
  const ask = directMediaAsk(message);
  const modality =
    ask === "picture" || ask === "series" || ask === "gif" || ask === "video" ? ask : "picture";
  return {
    heldPrompt: String(message || "").trim(),
    heldModality: modality,
  };
}

function bag(list) {
  const map = new Map();
  for (const t of list) map.set(t, (map.get(t) || 0) + 1);
  return map;
}

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const keys = new Set([...a.keys(), ...b.keys()]);
  for (const v of a.values()) na += v * v;
  for (const v of b.values()) nb += v * v;
  for (const k of keys) dot += (a.get(k) || 0) * (b.get(k) || 0);
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function nounOverlap(message, recentTurns) {
  const current = bag(tokens(message));
  if (!current.size) return 1;
  const window = new Map();
  const start = Math.max(0, (recentTurns || []).length - WINDOW_TURNS);
  for (const turn of (recentTurns || []).slice(start)) {
    if (String(turn || "").trim().toLowerCase() === String(message || "").trim().toLowerCase()) {
      continue;
    }
    for (const [k, v] of bag(tokens(turn))) window.set(k, (window.get(k) || 0) + v);
  }
  if (!window.size) return 1;
  return cosine(current, window);
}

function looksLikeDelta(message) {
  const m = String(message || "").toLowerCase();
  const keys = [
    "make it ", "make them ", "change the ", "change it ", "more like ", "less like ",
    "same but ", "same, but", "but with ", "add a ", "add the ", "add more ",
    "remove the ", "swap the ", "try a ", "try the ", "darker", "brighter",
    "at night", "at dusk", "closer", "wider shot", "variation", "another angle",
    "tweak", "refine", "iterate", "cfg ", "steps ", "seed ", "warmer",
  ];
  return keys.some((k) => m.includes(k));
}

function looksLikeAssetTalk(message) {
  const m = String(message || "").toLowerCase();
  return (
    m.includes("install") ||
    m.includes("download") ||
    m.includes("pin ") ||
    m.includes("unpin") ||
    /\blora\b/.test(m) ||
    m.includes("checkpoint")
  );
}

function isChatOrToolTurn(message) {
  const m = String(message || "").toLowerCase();
  if (looksLikeAssetTalk(message)) return true;
  if (
    m.includes("generate anyway") ||
    m.includes("just generate") ||
    m.includes("generate now") ||
    /^(go|yes|y|ok|okay|do it|generate|run it|confirm)$/i.test(String(message || "").trim())
  ) {
    return true;
  }
  const keys = ["try again", "that's wrong", "thats wrong", "make it better", "fix it", "try harder"];
  return keys.some((k) => m.includes(k));
}

function isSlotOnlyTurn(message) {
  const m = String(message || "").toLowerCase();
  return ["lighting", "warmer", "cooler", "pose", "crop", "weather", "seed", "wrong", "complaint"].some(
    (k) => m.includes(k),
  );
}

const SLOT_RESIDUE = new Set([
  "left", "right", "top", "bottom", "center", "middle", "upper", "lower", "side", "set", "edge", "frame",
]);

/** Tokens left after a slot command, ignoring directions, numbers, and the slot words themselves. */
function slotCommandResidue(message) {
  return String(message || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .map((w) => w.trim())
    .filter(
      (w) =>
        (w.length >= 3 || /\P{ASCII}/u.test(w)) &&
        !STOP.has(w) &&
        !SLOT_WORDS.has(w) &&
        !SLOT_RESIDUE.has(w) &&
        !ADJECTIVES.has(w) &&
        !/^\d+$/.test(w),
    );
}

/** Crop, seed, and lighting commands with no new subject noun. */
function isPureSlotCommand(message) {
  return isSlotOnlyTurn(message) && slotCommandResidue(message).length === 0;
}

function withoutQuoted(message) {
  return String(message || "")
    .replace(/"[^"]*"/g, " ")
    .replace(/“[^”]*”/g, " ")
    .replace(/(^|[^A-Za-z])'([^']*)'(?=[^A-Za-z]|$)/g, "$1 ");
}

function hasCommand(message, key) {
  const m = withoutQuoted(message).toLowerCase();
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${key}(?:$|[^\\p{L}\\p{N}])`, "u");
  return re.test(m);
}

const NEW_CHAT_KEYS = [
  "new chat",
  "start over",
  "different project",
  "ignore the last images",
  "ignore the last image",
  "fresh chat",
  "new session",
];

function chatPhraseNegated(clause) {
  const tail = String(clause || "").trimEnd();
  const markers = [
    "no need for a",
    "do not want to start a",
    "don't want to start a",
    "dont want to start a",
    "do not want a",
    "don't want a",
    "dont want a",
    "do not start a",
    "don't start a",
    "dont start a",
    "never start a",
    "do not start",
    "don't start",
    "dont start",
    "never start",
    "without starting a",
    "without a",
    "do not",
    "don't",
    "dont",
    "never",
    "not a",
    "not",
    "no",
  ];
  if (markers.some((marker) => tail === marker || tail.endsWith(` ${marker}`) || tail.endsWith(marker) && (tail.length === marker.length || !/[\p{L}\p{N}]$/u.test(tail.slice(0, -marker.length))))) {
    return true;
  }
  const filler = new Set(["please", "open", "start", "a", "an", "the", "to", "want", "need", "for", "in"]);
  for (const neg of ["do not", "don't", "dont", "never", "not"]) {
    const at = tail.lastIndexOf(neg);
    if (at < 0) continue;
    const beforeOk = at === 0 || !/[\p{L}\p{N}]/u.test(tail[at - 1]);
    const after = at + neg.length;
    const afterOk = after >= tail.length || !/[\p{L}\p{N}]/u.test(tail[after]);
    if (!beforeOk || !afterOk) continue;
    const rest = tail.slice(after).trim();
    if (rest && rest.split(/\s+/).every((word) => filler.has(word))) return true;
  }
  return false;
}

function chatCommandMatch(message, key, wantNegated) {
  const haystack = withoutQuoted(message).toLowerCase().replace(/[’‘]/g, "'");
  let from = 0;
  while (from <= haystack.length) {
    const idx = haystack.indexOf(key, from);
    if (idx < 0) return false;
    const beforeOk = idx === 0 || !/[\p{L}\p{N}]/u.test(haystack[idx - 1]);
    const after = idx + key.length;
    const afterOk = after >= haystack.length || !/[\p{L}\p{N}]/u.test(haystack[after]);
    if (!beforeOk || !afterOk) {
      from = idx + key.length;
      continue;
    }
    const clause = haystack.slice(0, idx).split(/[.;!?]/).pop() || "";
    if (chatPhraseNegated(clause) === wantNegated) return true;
    from = idx + key.length;
  }
  return false;
}

export function wantsNewChat(message) {
  return NEW_CHAT_KEYS.some((k) => chatCommandMatch(message, k, false));
}

function saidInsteadOrNewImage(message) {
  const m = String(message || "").toLowerCase();
  return m.includes("instead") || m.includes("new image") || m.includes("from scratch");
}

function saidKeepThisChat(message) {
  return (
    hasCommand(message, "keep this chat") ||
    hasCommand(message, "same chat") ||
    NEW_CHAT_KEYS.some((k) => chatCommandMatch(message, k, true))
  );
}

function destinationOf(message) {
  const m = ` ${String(message || "").toLowerCase()} `;
  if (m.includes(" storyboard ") || m.includes(" panels ")) return "series";
  if (m.includes(" logo ") || m.includes(" wordmark ")) return "logo";
  if (m.includes(" gif ")) return "gif";
  if (m.includes(" video ") || m.includes(" clip ")) return "video";
  if (m.includes(" icon ")) return "icon";
  return "";
}

function destinationChanged(message, modality) {
  const dest = destinationOf(message);
  if (!dest) return false;
  const current = String(modality || "picture").toLowerCase();
  if (dest === "series") return current !== "series";
  if (dest === "gif") return current !== "gif";
  if (dest === "video") return current !== "video";
  if (dest === "logo" || dest === "icon") return current === "video" || current === "gif";
  return false;
}

function looksLikePronounOrOrdinal(message) {
  const raw = String(message || "")
    .toLowerCase()
    .replace(/\b(this|that) (time|turn)\b/g, " ");
  if (/\b(this|that) style\b/.test(raw)) return false;
  const m = ` ${raw} `;
  return [
    " it ", " that ", " this ", " that one ", " this one ", " the second ",
    " the first ", " image 1 ", " image 2 ", " image 3 ", " image 4 ",
  ].some((k) => m.includes(k));
}

function correctionReplacesSubject(message, current) {
  const m = String(message || "").toLowerCase();
  const marker =
    m.includes(", no,") || m.includes(" no, a ") || m.includes(" no, an ") || m.includes("instead");
  if (!marker) return false;
  const noun = replacementNoun(message) || subjectPhrase(message);
  return Boolean(noun) && !subjectOverlap(noun, current);
}

function currentSubjectLabel(draftPrompt, goal, subject) {
  for (const raw of [subject, draftPrompt, goal]) {
    const t = String(raw || "").trim();
    if (!t) continue;
    return subjectPhrase(t) || t.slice(0, 40);
  }
  return "";
}

/** Full subject phrase for pin matching. Head noun alone treats "snow" as the subject. */
function pinSubjectLabel(draftPrompt, goal, subject) {
  for (const raw of [subject, draftPrompt, goal]) {
    const t = String(raw || "").trim();
    if (!t) continue;
    return subjectPhrase(t) || t.slice(0, 40);
  }
  return "";
}

function subjectBlobContains(current, input, noun) {
  if (subjectOverlap(noun, current)) return true;
  if (
    subjectOverlap(noun, input.draftPrompt) ||
    subjectOverlap(noun, input.goal) ||
    subjectOverlap(noun, input.subject)
  ) {
    return true;
  }
  return (input.keepList || []).some((k) => subjectOverlap(noun, k));
}

function pinParts(raw) {
  return String(raw || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function pinMatchesSubject(pin, subject) {
  const pinTokens = pinParts(pin);
  const subjectTokens = pinParts(subject);
  if (!pinTokens.length || !subjectTokens.length) return false;
  for (let i = 0; i <= pinTokens.length - subjectTokens.length; i += 1) {
    if (subjectTokens.every((tok, j) => pinTokens[i + j] === tok)) return true;
  }
  const head = subjectTokens[0];
  if (!head || !pinTokens.includes(head)) return false;
  const generic = new Set(["pin", "style", "lora", "character", "the"]);
  return pinTokens.every((token) => subjectTokens.includes(token) || generic.has(token));
}

function isNonSubjectToken(noun) {
  return /^\d+$/.test(String(noun || "")) || ADJECTIVES.has(String(noun || ""));
}

function isNonSubjectInterviewTopic(topic) {
  const key = String(topic || "").trim().toLowerCase();
  if (!key) return false;
  return !["subject", "who", "character", "pin-conflict", "subject-choice"].includes(key);
}

function typedInterviewAnswer(message) {
  const m = String(message || "").trim();
  if (!m) return false;
  if (wantsNewChat(m)) return false;
  if (directMediaAsk(m) !== "none") return false;
  if (/\b(change|replace) the subject\b/i.test(m)) return false;
  if (/^(draw|generate|paint|render|sketch|illustrate)\b/i.test(m)) return false;
  return true;
}

function isSceneEdit(message) {
  const m = String(message || "").toLowerCase();
  return ["make the ", "add a ", "add the ", "change the ", "remove the ", "swap the "].some((k) =>
    m.includes(k),
  );
}

function pinConflicts(pinNames, current, newNoun) {
  if (!newNoun) return false;
  return (pinNames || []).some(
    (p) => pinMatchesSubject(p, current) && !pinMatchesSubject(p, newNoun),
  );
}

function signalsDisagree(message, input, nounIsNew, current) {
  const lower = String(message || "").toLowerCase();
  const alsoNew = lower.includes("also") && nounIsNew;
  const pronounAndNoun = looksLikePronounOrOrdinal(message) && nounIsNew;
  const pinOldNewNoun =
    (input.pinNames || []).some((p) => pinMatchesSubject(p, current)) && nounIsNew;
  return alsoNew || pronounAndNoun || pinOldNewNoun;
}

/** Cheap default classifier. No model call. Does not write a generate prompt. */
export function defaultDriftClassifier(input) {
  const lower = String(input?.userTurn || "").toLowerCase();
  const newNoun = replacementNoun(input?.userTurn) || subjectPhrase(input?.userTurn);
  const old = currentSubjectLabel(input?.draftSubject, "", "");
  if (looksLikePronounOrOrdinal(input?.userTurn) && newNoun) {
    return { intent: "iterate", competingIntent: "new-subject", settlingSlot: "reference" };
  }
  if (lower.includes("also") && newNoun) {
    return { intent: "add-to-scene", competingIntent: "new-subject", settlingSlot: "subject" };
  }
  const pinHitsOld = (input?.pinNames || []).some((p) => pinMatchesSubject(p, old));
  if (pinHitsOld && newNoun && !subjectOverlap(newNoun, old)) {
    return { intent: "new-subject", competingIntent: "keep-pin-subject", settlingSlot: "pin" };
  }
  return { intent: "stay", competingIntent: "new-subject", settlingSlot: "subject" };
}

export function forkSuggestionText(newSubject, currentSubject) {
  return `This looks like a new subject, ${newSubject}. The current chat is still on ${currentSubject}. Start a new chat with your pins and settings, or keep going here and replace the draft?`;
}

export function forkChips() {
  return [
    { id: "new-chat", label: "New chat", value: "new-chat" },
    { id: "keep-here", label: "Keep going here", value: "keep-here" },
    { id: "keep-unpin", label: "Keep going and unpin", value: "keep-unpin" },
    { id: "dismiss", label: "Dismiss", value: "dismiss" },
  ];
}

export function buildForkSuggestion(newSubject, currentSubject, pinConflict = false, held = {}) {
  const heldPrompt = String(held?.heldPrompt || "").trim();
  const heldModality = String(held?.heldModality || "").trim().toLowerCase();
  return {
    kind: "fork",
    newSubject,
    currentSubject,
    text: forkSuggestionText(newSubject, currentSubject),
    pinConflict: Boolean(pinConflict),
    chips: forkChips(),
    ...(heldPrompt ? { heldPrompt } : {}),
    ...(["picture", "series", "gif", "video"].includes(heldModality) ? { heldModality } : {}),
  };
}

export function recentUserTurns(messages, current) {
  const turns = (Array.isArray(messages) ? messages : [])
    .filter((m) => String(m?.role || "").toLowerCase() === "user")
    .map((m) => String(m?.content || ""));
  if (!turns.length || turns[turns.length - 1].trim() !== String(current || "").trim()) {
    turns.push(String(current || ""));
  }
  const start = Math.max(0, turns.length - (WINDOW_TURNS + 1));
  return turns.slice(start);
}

export function userTurnCount(messages, current) {
  const list = Array.isArray(messages) ? messages : [];
  let n = list.filter((m) => String(m?.role || "").toLowerCase() === "user").length;
  const lastUser = [...list]
    .reverse()
    .find((m) => String(m?.role || "").toLowerCase() === "user");
  if (String(lastUser?.content || "").trim() !== String(current || "").trim()) n += 1;
  return n;
}

export function keepListFromSession(session) {
  const out = [];
  const push = (raw) => {
    if (!Array.isArray(raw)) return;
    for (const item of raw) {
      const s = String(item || "").trim();
      if (s) out.push(s);
    }
  };
  push(session?.keepList);
  push(session?.draft?.keepList);
  return out;
}

/**
 * @returns {{ kind: "stay" } | { kind: "suggest", suggestion } | { kind: "pin-conflict", newSubject, currentSubject }}
 */
export function evaluateDrift(input, classifier = defaultDriftClassifier) {
  const message = String(input?.message || "").trim();
  if (!message) return { kind: "stay" };
  const explicitFork = wantsNewChat(message);
  if (isChatOrToolTurn(message) && !explicitFork) return { kind: "stay" };
  if (!explicitFork && messageIsChatNotMedia(message)) return { kind: "stay" };

  const current = currentSubjectLabel(input.draftPrompt, input.goal, input.subject);
  if (!current) return { kind: "stay" };
  const answeredTopic = String(input?.answeredTopic || "").trim();
  const pendingTopic = String(input?.pendingTopic || "").trim();
  if (!explicitFork && isNonSubjectInterviewTopic(answeredTopic)) return { kind: "stay" };
  if (
    !explicitFork &&
    !answeredTopic &&
    isNonSubjectInterviewTopic(pendingTopic) &&
    typedInterviewAnswer(message)
  ) {
    return { kind: "stay" };
  }
  const pinSubject = pinSubjectLabel(input.draftPrompt, input.goal, input.subject) || current;
  // Slot edits and series shortcuts are not new subjects, even when a leftover token looks like one.
  if (!explicitFork && isPureSlotCommand(message)) return { kind: "stay" };
  if (!explicitFork && directMediaAsk(message) === "series") return { kind: "stay" };

  const newNoun = replacementNoun(message) || subjectPhrase(message);
  const nounIsNew =
    Boolean(newNoun) &&
    !isNonSubjectToken(newNoun.split(" ")[0]) &&
    !subjectBlobContains(current, input, newNoun) &&
    newNoun !== current;
  if (!explicitFork && looksLikeDelta(message) && !nounIsNew) return { kind: "stay" };
  if (!explicitFork && isSlotOnlyTurn(message) && !nounIsNew) return { kind: "stay" };
  const subjectReplace = /\b(change|replace) the subject\b/i.test(message);
  if (
    !explicitFork &&
    isSceneEdit(message) &&
    !correctionReplacesSubject(message, current) &&
    !subjectReplace
  ) {
    return { kind: "stay" };
  }
  const destChange = destinationChanged(message, input.modality);
  const correction = correctionReplacesSubject(message, current);
  const insteadOrNew = saidInsteadOrNewImage(message);
  const keepThisChat = saidKeepThisChat(message);
  const overlap = nounOverlap(message, input.recentUserTurns || []);
  const overlapDrop =
    overlap < OVERLAP_DROP && !looksLikePronounOrOrdinal(message) && !looksLikeDelta(message);
  const turnCount = Number(input.turnCount) || 0;
  const seriesOpen = Boolean(input.seriesOpen);

  const declined = String(input.declinedFor || "").trim();
  if (declined) {
    const sameDeclined =
      (newNoun && subjectOverlap(newNoun, declined)) || subjectOverlap(message, declined);
    const secondNew =
      newNoun && !subjectOverlap(newNoun, declined) && !subjectBlobContains(declined, input, newNoun);
    if (sameDeclined && !explicitFork && !secondNew) return { kind: "stay" };
  }

  if (!nounIsNew && !explicitFork && !destChange && !correction) return { kind: "stay" };

  if (signalsDisagree(message, input, nounIsNew, current)) {
    const tie = classifier({
      userTurn: message,
      draftSubject: current,
      lastArtifactIds: input.lastArtifactIds || [],
      pinNames: input.pinNames || [],
    });
    if (
      !explicitFork &&
      (tie?.intent === "iterate" ||
        tie?.intent === "stay" ||
        tie?.intent === "add-to-scene" ||
        tie?.settlingSlot === "reference")
    ) {
      return { kind: "stay" };
    }
  }

  if (keepThisChat && !explicitFork) return { kind: "stay" };

  if (pinConflicts(input.pinNames, pinSubject, newNoun) && nounIsNew && !explicitFork) {
    const held = heldRequest(message);
    return {
      kind: "pin-conflict",
      newSubject: newNoun || message,
      currentSubject: pinSubject,
      heldPrompt: held.heldPrompt,
      heldModality: held.heldModality,
    };
  }

  if (insteadOrNew && !keepThisChat && !explicitFork && turnCount <= FORK_TURN_THRESHOLD && !seriesOpen) {
    return { kind: "stay" };
  }

  let shouldFork = false;
  if (explicitFork) shouldFork = true;
  else if (!keepThisChat && nounIsNew && (turnCount > FORK_TURN_THRESHOLD || seriesOpen)) shouldFork = true;
  else if (!keepThisChat && destChange && nounIsNew && turnCount > FORK_TURN_THRESHOLD) shouldFork = true;
  else if (!keepThisChat && correction && turnCount > FORK_TURN_THRESHOLD) shouldFork = true;
  else if (!keepThisChat && overlapDrop && nounIsNew && turnCount > FORK_TURN_THRESHOLD) shouldFork = true;

  if (signalsDisagree(message, input, nounIsNew, current)) {
    const tie = classifier({
      userTurn: message,
      draftSubject: current,
      lastArtifactIds: input.lastArtifactIds || [],
      pinNames: input.pinNames || [],
    });
    if (
      tie?.intent === "iterate" ||
      tie?.intent === "stay" ||
      tie?.intent === "add-to-scene" ||
      tie?.settlingSlot === "reference"
    ) {
      if (!explicitFork) shouldFork = false;
    } else if (
      !keepThisChat &&
      tie?.intent === "new-subject" &&
      (turnCount > FORK_TURN_THRESHOLD || seriesOpen)
    ) {
      shouldFork = true;
    }
  }

  if (!shouldFork) return { kind: "stay" };
  const newSubject = newNoun || message.slice(0, 40);
  return {
    kind: "suggest",
    suggestion: buildForkSuggestion(newSubject, pinSubject, false, heldRequest(message)),
  };
}

export function pinConflictSuggestion(newSubject, currentSubject, held = {}) {
  const suggestion = buildForkSuggestion(newSubject, currentSubject, true, held);
  suggestion.text = `A pinned resource still matches ${currentSubject}, and this turn looks like ${newSubject}. Keep the pin, switch subject, or unpin before generating?`;
  return suggestion;
}

export function driftInputFromChat({ message, session, messages }) {
  const draft = session?.draft || {};
  const pinNames = (session?.pinnedLoras || []).map((p) => p?.name || p?.path).filter(Boolean);
  const lastArtifactIds = draft.lastArtifactId ? [draft.lastArtifactId] : [];
  return {
    message,
    draftPrompt: draft.prompt || "",
    goal: session?.goal || "",
    subject: session?.subject || "",
    keepList: keepListFromSession(session),
    recentUserTurns: recentUserTurns(messages, message),
    turnCount: userTurnCount(messages, message),
    modality: draft.modality || "picture",
    pinNames,
    lastArtifactIds,
    declinedFor: session?.fork?.declinedFor || "",
    pendingTopic: String((draft.interview?.pending || []).find(Boolean) || ""),
    answeredTopic: String(session?.answeredTopic || ""),
    seriesOpen:
      String(draft.modality || "").toLowerCase() === "series" ||
      keepListFromSession(session).length > 0,
  };
}
