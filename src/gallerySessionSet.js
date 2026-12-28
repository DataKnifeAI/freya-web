/** Session-set tiles: drop items with no media URL (deleted gallery files). */
export function visibleSessionSetItems(items, goneIds) {
  const gone = goneIds instanceof Set ? goneIds : new Set(goneIds || []);
  return (Array.isArray(items) ? items : []).filter((r) => {
    if (!r || typeof r !== "object") return false;
    const id = r.artifactId || r.id;
    if (id && gone.has(id)) return false;
    const src = String(r.url || r.src || "").trim();
    return src.length > 0;
  });
}
