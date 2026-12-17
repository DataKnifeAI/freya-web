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
