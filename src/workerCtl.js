/** True when Studio API shares a host with docker/systemd and can start/stop. */
export function workerLocalCtlAvailable(runtime) {
  const kind = runtime?.kind;
  return kind === "docker" || kind === "systemd";
}
