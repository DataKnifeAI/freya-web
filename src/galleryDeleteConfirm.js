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

export function galleryDeleteIdAfterPointerLeave(_id) {
  return null;
}
