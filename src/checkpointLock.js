/** First pin may lock the worker checkpoint. Later pins stay mixable. */

import { pinHeadline, pinIsStyleOrLandscape } from "./pinCard.js";

function familyKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function familiesCompatible(left, right) {
  const a = familyKey(left);
  const b = familyKey(right);
  if (!a || !b) return true;
  return a === b || a.includes(b) || b.includes(a);
}

function mentionKey(pin) {
  const headline = pinHeadline(pin?.name);
  return headline || String(pin?.name || "").trim();
}

function promptExcludes(prompt, key) {
  const p = String(prompt || "").toLowerCase();
  const k = String(key || "").toLowerCase();
  if (k.length < 3) return false;
  return p.includes(`no ${k}`) || p.includes(`not ${k}`);
}

function promptMentions(prompt, pin) {
  const p = String(prompt || "").toLowerCase();
  const key = mentionKey(pin).toLowerCase();
  if (key.length < 3 || !p.includes(key)) return false;
  return !promptExcludes(prompt, key);
}

export function pinShouldSelectBase(existingPins) {
  if (!Array.isArray(existingPins)) return true;
  return existingPins.filter((pin) => pin && (pin.path || pin.name)).length === 0;
}

export function pinBaseNotice({
  name,
  didSelect = false,
  selectedLabel = "",
  keptLabel = "",
  pinFamily = "",
  mismatch = false,
} = {}) {
  const label = String(name || "asset");
  if (didSelect && selectedLabel) {
    return `Pinned “${label}”. Session base locked to ${selectedLabel}.`;
  }
  if (mismatch && keptLabel) {
    return `Pinned “${label}”. Kept ${keptLabel} — later pins do not switch the worker.`;
  }
  if (pinFamily) {
    return `Pinned “${label}”. Base “${pinFamily}” is already selected.`;
  }
  return `Pinned “${label}”.`;
}

export function checkpointAdvice({
  pins = [],
  activeFamily = "",
  prompt = "",
  lastGenerateFailed = false,
} = {}) {
  const list = Array.isArray(pins) ? pins.filter((pin) => pin && !pinIsStyleOrLandscape(pin)) : [];
  const mentioned = list.filter((pin) => promptMentions(prompt, pin));
  const subjects = mentioned.length ? mentioned : list;
  const mismatched = subjects.filter(
    (pin) => pin.baseModel && activeFamily && !familiesCompatible(pin.baseModel, activeFamily),
  );
  const matching = subjects.filter(
    (pin) => !pin.baseModel || !activeFamily || familiesCompatible(pin.baseModel, activeFamily),
  );

  if (mismatched.length && matching.length) {
    return { kind: "suggest-shared", setBase: false };
  }
  if (mismatched.length && !matching.length) {
    return {
      kind: "suggest-switch",
      setBase: false,
      switchFamily: mismatched[0].baseModel,
    };
  }
  if (lastGenerateFailed && list.some((pin) => pin.baseModel && !familiesCompatible(pin.baseModel, activeFamily))) {
    return { kind: "suggest-shared", setBase: false };
  }
  return { kind: "keep", setBase: false };
}

export function classifyGenerateError(msg) {
  const m = String(msg || "").toLowerCase();
  if (
    m.includes("cliptextmodel") ||
    (m.includes("text_encoder") && m.includes("from_single_file")) ||
    m.includes("\"code\":\"clip_missing\"") ||
    m.includes("code\": \"clip_missing\"")
  ) {
    return "clip-missing";
  }
  if (
    (m.includes("target modules") && m.includes("not found")) ||
    m.includes("\"code\":\"lora_arch\"") ||
    m.includes("code\": \"lora_arch\"")
  ) {
    return "lora-arch";
  }
  if (
    m.includes("invalid lora checkpoint") ||
    m.includes("\"code\":\"invalid_lora\"") ||
    m.includes("code\": \"invalid_lora\"")
  ) {
    return "invalid-lora";
  }
  return "other";
}

function pinFamilyLabel(pin) {
  const family = String(pin?.baseModel || "").trim();
  return family || "";
}

function choice(id, label) {
  return { id, label, value: label };
}

function indefiniteArticle(word) {
  const c = String(word || "").trim().charAt(0).toLowerCase();
  return "aeiou".includes(c) ? "an" : "a";
}

export function generateFailRecoverQuestion({ kind, pins = [], activeFamily = "" } = {}) {
  if (kind === "other" || !kind) return null;
  const active = String(activeFamily || "").trim();
  const activeLabel = active || "the locked checkpoint";
  const list = Array.isArray(pins) ? pins : [];
  const pinFamily = list.map(pinFamilyLabel).find(Boolean) || "";
  const mismatch =
    list
      .map(pinFamilyLabel)
      .find((family) => family && active && !familiesCompatible(family, active)) || "";
  if (kind === "clip-missing") {
    const family = pinFamily || activeLabel;
    return {
      id: "checkpoint",
      topic: "checkpoint",
      text: `Lock held on ${activeLabel}. This checkpoint file is missing CLIP text-encoder weights — not a pin miss. Switch inside the family, or leave the family. Do not retry this file.`,
      allowCustom: true,
      kind: "interview",
      choices: [
        choice(
          "switch-family",
          `Switch to ${indefiniteArticle(family)} ${family} checkpoint that loads`,
        ),
        choice("switch-loads", "Switch to a checkpoint that loads"),
        choice("keep", `Keep ${activeLabel}`),
      ],
    };
  }
  if (kind === "invalid-lora") {
    const other = mismatch || "the other family";
    return {
      id: "checkpoint",
      topic: "checkpoint",
      text: `This LoRA does not mix on ${activeLabel}. Keep the lock, suggest a shared checkpoint, or switch if the other subject is alone.`,
      allowCustom: true,
      kind: "interview",
      choices: [
        choice("keep", `Keep ${activeLabel}`),
        choice("suggest-shared", "Suggest a shared checkpoint"),
        choice("switch-alone", `Switch to ${other} (subject alone)`),
      ],
    };
  }
  if (kind === "lora-arch") {
    const family = mismatch || pinFamily || "the LoRA family";
    return {
      id: "checkpoint",
      topic: "checkpoint",
      text: `Pinned LoRA layers are not in ${activeLabel}. Stay on the LoRA family, or keep this checkpoint and pin a matching LoRA.`,
      allowCustom: true,
      kind: "interview",
      choices: [
        choice("switch-family", `Switch to ${family}`),
        choice("keep-pin", `Keep ${activeLabel} and pin a matching LoRA`),
      ],
    };
  }
  return null;
}

export function lastClassifiedGenerateFail(messages) {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const actions = Array.isArray(list[i]?.actions) ? list[i].actions : [];
    for (let j = actions.length - 1; j >= 0; j -= 1) {
      const action = actions[j];
      if (
        action?.type !== "generate_image" &&
        action?.type !== "generate_video" &&
        action?.type !== "run_session"
      ) {
        continue;
      }
      if (action.status === "error") {
        const kind = classifyGenerateError(action.error);
        return kind === "other" ? "" : kind;
      }
      return "";
    }
  }
  return "";
}

export function draftReadyForGenerate(draft, messages) {
  if (!draft || typeof draft !== "object") return false;
  if (lastClassifiedGenerateFail(messages)) return false;
  if (Array.isArray(draft.interview?.pending) && draft.interview.pending.length) return false;
  if (!String(draft.prompt || "").trim()) return false;
  const status = String(draft.status || "");
  return status === "ready" || status === "interviewing";
}
