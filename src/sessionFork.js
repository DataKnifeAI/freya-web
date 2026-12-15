/**
 * Fork a chat onto a new session. Carry pinned resources and settings only.
 * History, draft, interview answers, and complaints stay behind.
 * Fixtures stay generic (example-*).
 */

import { buildForkSuggestion } from "./topicDrift.js";

export function emptyForkState() {
  return {
    suggestion: null,
    declinedFor: "",
    dismissed: false,
  };
}

export function normalizeForkState(raw) {
  const base = emptyForkState();
  if (!raw || typeof raw !== "object") return base;
  const suggestion =
    raw.suggestion && typeof raw.suggestion === "object"
      ? {
          kind: "fork",
          newSubject: String(raw.suggestion.newSubject || "").trim(),
          currentSubject: String(raw.suggestion.currentSubject || "").trim(),
          text: String(raw.suggestion.text || "").trim(),
          pinConflict: Boolean(raw.suggestion.pinConflict),
          chips: Array.isArray(raw.suggestion.chips) ? raw.suggestion.chips : [],
          ...(String(raw.suggestion.heldPrompt || "").trim()
            ? { heldPrompt: String(raw.suggestion.heldPrompt).trim() }
            : {}),
          ...(["picture", "series", "gif", "video"].includes(
            String(raw.suggestion.heldModality || "").trim().toLowerCase(),
          )
            ? { heldModality: String(raw.suggestion.heldModality).trim().toLowerCase() }
            : {}),
        }
      : null;
  return {
    suggestion: suggestion && suggestion.newSubject ? suggestion : null,
    declinedFor: String(raw.declinedFor || "").trim(),
    dismissed: Boolean(raw.dismissed),
  };
}

function wordTokens(raw) {
  return String(raw || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((tok) => tok.length >= 1);
}

function pinConflictsWithSubject(pin, subject) {
  const pinTokens = wordTokens(pin?.name || pin?.path || "");
  const subjectTokens = wordTokens(subject);
  if (!pinTokens.length || !subjectTokens.length) return false;
  for (let i = 0; i <= pinTokens.length - subjectTokens.length; i += 1) {
    if (subjectTokens.every((tok, j) => pinTokens[i + j] === tok)) return true;
  }
  const head = subjectTokens[0];
  if (!head || !pinTokens.includes(head)) return false;
  const generic = new Set(["pin", "style", "lora", "character", "the"]);
  return pinTokens.every((token) => subjectTokens.includes(token) || generic.has(token));
}

/**
 * Pins that may auto-carry. A character pin that still matches the old subject
 * and not the new one stays behind.
 */
export function pinsForFork(pins, oldSubject, newSubject) {
  const list = Array.isArray(pins) ? pins.filter((p) => p && (p.name || p.path)) : [];
  const kept = [];
  const skipped = [];
  for (const pin of list) {
    const hitsOld = pinConflictsWithSubject(pin, oldSubject);
    const hitsNew = pinConflictsWithSubject(pin, newSubject);
    if (hitsOld && !hitsNew) skipped.push(pin);
    else kept.push(pin);
  }
  return { kept, skipped };
}

export function carrySettings({ generateBackend, automationMode, videoModel, genMeta, mode } = {}) {
  const size = genMeta && typeof genMeta === "object" ? genMeta.size || "" : "";
  const seedLocked = Boolean(genMeta?.locked);
  const seed = seedLocked ? genMeta?.seed ?? null : null;
  return {
    generateBackend: generateBackend || "cloud",
    automationMode: automationMode || mode || "auto",
    videoModel: videoModel || "",
    size: size || "",
    seedLocked,
    seed: seed === "" ? null : seed,
  };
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

const FORK_COMMANDS = [
  "ignore the last images",
  "ignore the last image",
  "different project",
  "fresh chat",
  "new session",
  "start over",
  "new chat",
];

export function resumeHeldPrompt(raw) {
  let text = String(raw || "").trim();
  let changed = true;
  while (changed && text) {
    changed = false;
    for (const key of FORK_COMMANDS) {
      let idx = -1;
      let matched = 0;
      let from = 0;
      const pattern = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"), "iu");
      while (from < text.length) {
        pattern.lastIndex = 0;
        const slice = text.slice(from);
        const found = pattern.exec(slice);
        if (!found) break;
        const at = from + found.index;
        const beforeCh = at === 0 ? "" : text[at - 1];
        const afterCh = text[at + found[0].length] || "";
        const bounded = !/[\p{L}\p{N}]/u.test(beforeCh) && !/[\p{L}\p{N}]/u.test(afterCh);
        if (bounded && !quotedAt(text, at)) {
          idx = at;
          matched = found[0].length;
          break;
        }
        from = at + Math.max(found[0].length, 1);
      }
      if (idx < 0) continue;
      let before = text.slice(0, idx).trim();
      if (/^(?:let'?s\s+)?please$/i.test(before) || /^let'?s$/i.test(before)) before = "";
      before = before.replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "").trim();
      const after = text.slice(idx + matched).replace(/^[\s,.:;-]+/, "").trim();
      text = [before, after].filter(Boolean).join(" ").trim();
      changed = true;
      break;
    }
  }
  return text;
}

export function buildForkedSession({
  makeSessionId,
  emptySession,
  pins,
  suggestion,
  settings,
  now,
} = {}) {
  const id = typeof makeSessionId === "function" ? makeSessionId() : `s_example_${Date.now()}`;
  const stamp = typeof now === "string" && now ? now : new Date().toISOString();
  const newSubject = String(suggestion?.newSubject || "").trim();
  const currentSubject = String(suggestion?.currentSubject || "").trim();
  const heldPrompt = resumeHeldPrompt(suggestion?.heldPrompt);
  const heldModality = String(suggestion?.heldModality || "").trim().toLowerCase();
  const modality = ["picture", "gif", "video", "series"].includes(heldModality)
    ? heldModality
    : "picture";
  const { kept, skipped } = pinsForFork(pins, currentSubject, newSubject);
  const sessionBody =
    emptySession && typeof emptySession === "object" ? { ...emptySession } : {};
  const baseDraft =
    sessionBody.draft && typeof sessionBody.draft === "object"
      ? { ...sessionBody.draft }
      : { status: "idle", prompt: "", modality: "picture" };
  const draft = heldPrompt
    ? {
        ...baseDraft,
        prompt: heldPrompt,
        modality,
        status: "ready",
        lastArtifactId: null,
        interview: { answered: [], pending: [], notes: null },
      }
    : baseDraft;
  const noticeParts = ["Started from a new subject. Pins and settings carried over."];
  if (kept.length) {
    noticeParts.push(`Pins: ${kept.map((p) => p.name || p.path).join(", ")}.`);
  }
  if (skipped.length) {
    noticeParts.push(
      `A pin that belongs to the previous subject was left behind: ${skipped
        .map((p) => p.name || p.path)
        .join(", ")}.`,
    );
  }
  return {
    id,
    title: newSubject || "Untitled session",
    subject: newSubject,
    summary: newSubject,
    createdAt: stamp,
    updatedAt: stamp,
    archived: false,
    prompt: heldPrompt,
    session: {
      ...sessionBody,
      goal: newSubject,
      subject: newSubject,
      summary: newSubject,
      pinnedLoras: kept,
      turns: [],
      messages: [],
      sessionNote: noticeParts.join(" "),
      draft,
      fork: emptyForkState(),
      carriedSettings: settings || carrySettings(),
      handoff: {
        newGoal: newSubject,
        fromSubject: currentSubject,
      },
    },
    ideas: [],
    workspaceQuestions: [],
    workspaceQuestionTotal: 0,
    selectedIdea: "",
    suggestedLoras: [],
    suggestNote: "",
    civitaiQuery: "",
    result: null,
    results: [],
    modelBrief: "",
    pendingPlan: null,
    pendingQuestion: null,
    sessionLog: [],
  };
}

export function applyKeepGoing(session, suggestion, { unpin = false } = {}) {
  const next = session && typeof session === "object" ? { ...session } : {};
  const newSubject = String(suggestion?.newSubject || "").trim();
  const heldPrompt = resumeHeldPrompt(suggestion?.heldPrompt);
  const heldModality = String(suggestion?.heldModality || "").trim().toLowerCase();
  const draft = next.draft && typeof next.draft === "object" ? { ...next.draft } : {};
  const modality = ["picture", "gif", "video", "series"].includes(heldModality)
    ? heldModality
    : draft.modality || "picture";
  return {
    ...next,
    goal: newSubject || next.goal || "",
    subject: newSubject || next.subject || "",
    summary: newSubject || next.summary || "",
    pinnedLoras: unpin ? [] : Array.isArray(next.pinnedLoras) ? next.pinnedLoras : [],
    keepList: [],
    draft: {
      ...draft,
      prompt: heldPrompt || newSubject,
      modality,
      status: heldPrompt ? "ready" : "interviewing",
      lastArtifactId: null,
      lastArtifactCleared: true,
      loras: unpin ? [] : Array.isArray(draft.loras) ? draft.loras : [],
      keepList: [],
      interview: { answered: [], pending: [], notes: null },
    },
    fork: {
      suggestion: null,
      declinedFor: newSubject,
      dismissed: false,
    },
  };
}

export function dismissForkSuggestion(session) {
  const next = session && typeof session === "object" ? { ...session } : {};
  const suggestion = next.fork?.suggestion;
  const declinedFor = String(suggestion?.newSubject || next.fork?.declinedFor || "").trim();
  return {
    ...next,
    fork: {
      suggestion: null,
      declinedFor,
      dismissed: true,
    },
  };
}

export function withForkSuggestion(session, suggestion) {
  const next = session && typeof session === "object" ? { ...session } : {};
  const fork = normalizeForkState(next.fork);
  if (!suggestion) {
    return { ...next, fork: { ...fork, suggestion: null } };
  }
  const built =
    suggestion.kind === "fork" && suggestion.text
      ? suggestion
      : buildForkSuggestion(suggestion.newSubject, suggestion.currentSubject, suggestion.pinConflict, {
          heldPrompt: suggestion.heldPrompt,
          heldModality: suggestion.heldModality,
        });
  return {
    ...next,
    fork: {
      ...fork,
      suggestion: built,
      dismissed: false,
    },
  };
}
