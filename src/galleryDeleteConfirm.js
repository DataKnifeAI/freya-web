/** Gallery overlay delete: same control, check when armed, leave to cancel. */
export function galleryDeleteConfirmUi(armed) {
  if (armed) {
    return {
      icon: "check",
      label: "Confirm delete",
      className: "ghost icon-btn danger-ghost",
    };
  }
  return {
    icon: "trash",
    label: "Delete from gallery",
    className: "ghost icon-btn",
  };
}

export function galleryDeleteIdAfterPointerLeave(id, pointerType) {
  if (pointerType === "touch") return id;
  return null;
}

/** Gallery DELETE 404 body. Do not match Civitai model-not-found copy. */
export function isGalleryGoneError(message) {
  const m = String(message || "").trim().toLowerCase();
  return m === "not found" || m === "gallery artifact not found";
}
