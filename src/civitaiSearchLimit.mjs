/** Page size for Agent → Search infinite scroll (cap is freya.civitaiSearchLimit). */
export const CIVITAI_SEARCH_LIMIT_KEY = "freya.civitaiSearchLimit";
export const CIVITAI_SEARCH_LIMIT_DEFAULT = 100;
export const CIVITAI_SEARCH_LIMIT_MIN = 100;
export const CIVITAI_SEARCH_LIMIT_MAX = 1000;

export function clampCivitaiSearchLimit(n) {
  const x = Math.round(Number(n));
  if (!Number.isFinite(x)) return CIVITAI_SEARCH_LIMIT_DEFAULT;
  return Math.min(
    CIVITAI_SEARCH_LIMIT_MAX,
    Math.max(CIVITAI_SEARCH_LIMIT_MIN, x),
  );
}
