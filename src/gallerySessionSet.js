/** Session-set tiles: drop items with no media URL (deleted gallery files). */
export function visibleSessionSetItems(items) {
  return (Array.isArray(items) ? items : []).filter((r) => {
    if (!r || typeof r !== "object") return false;
    const src = String(r.url || r.src || "").trim();
    return src.length > 0;
  });
}
