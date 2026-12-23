import assert from "node:assert/strict";
import test from "node:test";
import { workerLocalCtlAvailable } from "../src/workerCtl.js";

test("Start/Stop stay off for remote workers", () => {
  assert.equal(workerLocalCtlAvailable({ kind: "none" }), false);
  assert.equal(workerLocalCtlAvailable({ kind: "docker" }), true);
  assert.equal(workerLocalCtlAvailable({ kind: "systemd" }), true);
  assert.equal(workerLocalCtlAvailable(null), false);
  assert.equal(workerLocalCtlAvailable({}), false);
});
