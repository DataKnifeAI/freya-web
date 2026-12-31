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

/** Session list: same control, check when armed. Archive is not danger. */
export function sessionActionConfirmUi(kind, armed) {
  if (kind === "archive") {
    if (armed) {
      return { icon: "check", label: "Confirm archive", className: "ghost icon-btn" };
    }
    return { icon: "archive", label: "Archive session", className: "ghost icon-btn" };
  }
  if (armed) {
    return { icon: "check", label: "Confirm delete", className: "ghost icon-btn danger-ghost" };
  }
  return { icon: "trash", label: "Delete session", className: "ghost icon-btn danger-ghost" };
}

/** Gallery DELETE 404 body. Do not match Civitai model-not-found copy. */
export function isGalleryGoneError(message) {
  const m = String(message || "").trim().toLowerCase();
  return m === "not found" || m === "gallery artifact not found";
}
