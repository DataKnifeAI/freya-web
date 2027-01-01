/** Per-session Auto / Tags / NL. New sessions start at auto. Only the user cycles it. */

export const PROMPT_FORMATS = ["auto", "tags", "nl"];

export function sanitizePromptFormat(value) {
  const s = String(value || "").trim();
  return s === "tags" || s === "nl" ? s : "auto";
}

export function cyclePromptFormat(cur) {
  const i = Math.max(0, PROMPT_FORMATS.indexOf(sanitizePromptFormat(cur)));
  return PROMPT_FORMATS[(i + 1) % PROMPT_FORMATS.length];
}
