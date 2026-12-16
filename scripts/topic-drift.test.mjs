/**
 * Topic-drift heuristics, fork carry, and persist shape.
 * Fixtures stay generic (example-*).
 *
 * Run: node --test scripts/topic-drift.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { generateOfferForTurn, mockApi } from "../src/mockApi.js";
import {
  applyKeepGoing,
  buildForkedSession,
  carrySettings,
  dismissForkSuggestion,
  pinsForFork,
  resumeHeldPrompt,
} from "../src/sessionFork.js";
import {
  defaultDriftClassifier,
  driftInputFromChat,
  evaluateDrift,
  FORK_TURN_THRESHOLD,
  nounOverlap,
  userTurnCount,
} from "../src/topicDrift.js";
import { withClearedConversation } from "../src/workspaceSync.js";

function longSession(extra = {}) {
  const messages = [];
  for (let i = 0; i < FORK_TURN_THRESHOLD + 2; i += 1) {
    messages.push({ role: "user", content: `example-red-fox closer crop ${i}` });
    messages.push({ role: "assistant", content: "Updated the fox still." });
  }
  return {
    goal: "example-red-fox still",
    subject: "example-red-fox",
    summary: "example-red-fox still",
    pinnedLoras: extra.pinnedLoras || [],
    messages,
    draft: {
      status: "idle",
      prompt: "example-red-fox on a mossy log",
      modality: "picture",
      lastArtifactId: "example-artifact-1",
      interview: { answered: [], pending: [], notes: null },
    },
    fork: { suggestion: null, declinedFor: "", dismissed: false },
    ...extra,
  };
}

test("lighting change is not drift", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "make the light warmer",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("long thread new subject suggests a fork", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "example-blue-teapot, studio light",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.match(verdict.suggestion.text, /Start a new chat with your pins and settings/);
  assert.ok(verdict.suggestion.chips.some((c) => c.id === "dismiss"));
  assert.ok(verdict.suggestion.chips.some((c) => c.label === "New chat"));
});

test("short thread new subject stays", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "example-blue-teapot, studio light",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("declined subject stays until a second new subject", () => {
  const session = longSession({
    fork: { suggestion: null, declinedFor: "example-blue-teapot", dismissed: true },
  });
  const same = evaluateDrift(
    driftInputFromChat({
      message: "example-blue-teapot, studio light",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(same.kind, "stay");
  const next = evaluateDrift(
    driftInputFromChat({
      message: "example-stone-bridge in fog",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(next.kind, "suggest");
  assert.match(next.suggestion.newSubject, /example-stone-bridge/);
});

test("classifier hook can keep a disagreeing also-turn on the current chat", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "also example-blue-teapot on the table",
      session,
      messages: session.messages,
    }),
    () => ({ intent: "stay", competingIntent: "new-subject", settlingSlot: "subject" }),
  );
  assert.equal(verdict.kind, "stay");
  const tie = defaultDriftClassifier({
    userTurn: "also example-blue-teapot on the table",
    draftSubject: "example-red-fox",
    lastArtifactIds: ["example-artifact-1"],
    pinNames: [],
  });
  assert.equal(tie.settlingSlot, "subject");
  assert.ok(!("prompt" in tie));
});

test("noun overlap drops on an unrelated subject", () => {
  const score = nounOverlap("example-blue-teapot studio shelf", [
    "example-red-fox moss log morning",
    "example-red-fox closer crop",
    "example-red-fox warmer light",
    "example-red-fox keep pose",
  ]);
  assert.ok(score < 0.2, `overlap ${score}`);
});

test("forked chat carries pins and settings, not history or draft", () => {
  const pins = [
    {
      name: "example-style-pin",
      path: "loras/example-style-pin.safetensors",
      scale: 1,
    },
    {
      name: "example-red-fox-pin",
      path: "loras/example-red-fox-pin.safetensors",
      scale: 1,
    },
  ];
  const { kept, skipped } = pinsForFork(pins, "example-red-fox", "example-blue-teapot");
  assert.equal(kept.length, 1);
  assert.equal(kept[0].name, "example-style-pin");
  assert.equal(skipped[0].name, "example-red-fox-pin");

  const settings = carrySettings({
    generateBackend: "local",
    automationMode: "auto",
    videoModel: "example-video",
    genMeta: { size: "1024x1024", locked: true, seed: 7 },
  });
  const forked = buildForkedSession({
    makeSessionId: () => "example-session-fork",
    emptySession: {
      goal: "",
      subject: "",
      summary: "",
      pinnedLoras: [],
      turns: [],
      messages: [],
      sessionNote: "",
      draft: { status: "idle", prompt: "", modality: "picture" },
    },
    pins,
    suggestion: {
      newSubject: "example-blue-teapot",
      currentSubject: "example-red-fox",
    },
    settings,
    now: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(forked.id, "example-session-fork");
  assert.deepEqual(forked.session.messages, []);
  assert.deepEqual(forked.session.turns, []);
  assert.equal(forked.session.draft.prompt, "");
  assert.equal(forked.session.pinnedLoras.length, 1);
  assert.equal(forked.session.carriedSettings.generateBackend, "local");
  assert.equal(forked.session.carriedSettings.seed, 7);
  assert.match(forked.session.sessionNote, /Pins and settings carried over/);
  assert.equal(forked.session.handoff.newGoal, "example-blue-teapot");
});

test("keep going replaces the draft subject and dismiss records decline", () => {
  const session = longSession();
  const suggestion = {
    newSubject: "example-blue-teapot",
    currentSubject: "example-red-fox",
  };
  const kept = applyKeepGoing(session, suggestion, { unpin: false });
  assert.equal(kept.draft.prompt, "example-blue-teapot");
  assert.equal(kept.draft.lastArtifactId, null);
  assert.equal(kept.fork.declinedFor, "example-blue-teapot");
  assert.equal(kept.fork.suggestion, null);

  const dismissed = dismissForkSuggestion({
    ...session,
    fork: { suggestion, declinedFor: "", dismissed: false },
  });
  assert.equal(dismissed.fork.dismissed, true);
  assert.equal(dismissed.fork.declinedFor, "example-blue-teapot");
  assert.equal(dismissed.draft.prompt, session.draft.prompt);
});

test("conversation clear resets persisted fork state", () => {
  const entry = {
    id: "example-session-a",
    session: {
      goal: "example-red-fox",
      messages: [{ role: "user", content: "example-red-fox" }],
      fork: {
        suggestion: { newSubject: "example-blue-teapot", currentSubject: "example-red-fox" },
        declinedFor: "",
        dismissed: false,
      },
    },
  };
  const cleared = withClearedConversation(entry, {
    now: "2026-01-01T00:00:00.000Z",
    emptySession: {
      goal: "",
      subject: "",
      summary: "",
      pinnedLoras: [],
      turns: [],
      messages: [],
      sessionNote: "",
      draft: {},
      fork: { suggestion: null, declinedFor: "", dismissed: false },
    },
  });
  assert.equal(cleared.session.fork.suggestion, null);
  assert.deepEqual(cleared.session.messages, []);
});

const DRAW_TEAPOT = "draw an example-blue-teapot in studio light";

test("mock chat holds generate and returns a fork suggestion", async () => {
  const short = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const open = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: DRAW_TEAPOT,
      automationMode: "auto",
      session: short,
      messages: short.messages,
      loras: [],
    }),
  });
  assert.equal(open.forkSuggestion ?? null, null);
  assert.equal(open.held, false);
  assert.ok(
    (open.actions || []).some((a) => a.type === "generate_image" && a.status === "executed"),
    "a short chat should generate the same request",
  );

  const session = longSession();
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: DRAW_TEAPOT,
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: [],
    }),
  });
  assert.ok(data.forkSuggestion, "expected forkSuggestion");
  assert.match(data.forkSuggestion.text, /new subject, example-blue-teapot/);
  assert.equal(data.held, true);
  assert.equal(data.forkSuggestion.heldPrompt, DRAW_TEAPOT);
  assert.equal(data.forkSuggestion.heldModality, "picture");
  assert.equal((data.artifacts || []).length, 0);
  assert.ok(
    !(data.actions || []).some(
      (a) => a.type === "generate_image" && a.status === "executed",
    ),
  );
});

test("softer light is not drift", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "make the light softer",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("shared adjective does not hide a new subject", () => {
  const session = longSession({
    goal: "red fox still",
    subject: "red fox",
    draft: {
      status: "idle",
      prompt: "red fox on a mossy log",
      modality: "picture",
      lastArtifactId: "example-artifact-1",
      interview: { answered: [], pending: [], notes: null },
    },
  });
  const next = evaluateDrift(
    driftInputFromChat({
      message: "red teapot on a shelf",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(next.kind, "suggest");
  assert.match(next.suggestion.newSubject, /teapot/);
  const same = evaluateDrift(
    driftInputFromChat({
      message: "red fox closer crop",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(same.kind, "stay");
});

test("default classifier keeps an also-turn on the current chat", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "also example-blue-teapot on the table",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("explicit new chat overrides an earlier decline", () => {
  const session = longSession({
    fork: { suggestion: null, declinedFor: "example-blue-teapot", dismissed: true },
  });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "new chat for example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("keep going and unpin clears draft adapters", () => {
  const session = longSession({
    pinnedLoras: [{ name: "example-red-fox-pin", path: "loras/example-red-fox-pin.safetensors" }],
  });
  session.draft.loras = session.pinnedLoras;
  const kept = applyKeepGoing(
    session,
    { newSubject: "example-blue-teapot", currentSubject: "example-red-fox" },
    { unpin: true },
  );
  assert.deepEqual(kept.pinnedLoras, []);
  assert.deepEqual(kept.draft.loras, []);
});

test("cooler light is not drift", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "make the light cooler",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("explicit new chat with a reference still suggests a fork", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "new chat for this example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("a repeated earlier turn still counts toward the fork threshold", () => {
  const current = "example-blue-teapot, studio light";
  const messages = [];
  for (let i = 0; i < 12; i += 1) {
    messages.push({ role: "user", content: `example-red-fox closer crop ${i}` });
  }
  messages.splice(1, 0, { role: "user", content: current });
  assert.equal(userTurnCount(messages, current), 14);
  messages.push({ role: "user", content: current });
  assert.equal(userTurnCount(messages, current), 14);
});

test("keep going marks the last artifact as explicitly cleared", () => {
  const session = longSession();
  session.turns = [{ prompt: "example-red-fox", artifactIds: ["example-artifact"] }];
  const kept = applyKeepGoing(session, {
    newSubject: "example-blue-teapot",
    currentSubject: "example-red-fox",
  });
  assert.equal(kept.draft.lastArtifactId, null);
  assert.equal(kept.draft.lastArtifactCleared, true);
  assert.deepEqual(kept.turns, session.turns);
  session.keepList = ["example-red-fox coat"];
  const cleared = applyKeepGoing(session, {
    newSubject: "example-blue-teapot",
    currentSubject: "example-red-fox",
  });
  assert.deepEqual(cleared.keepList, []);
});

test("mock pin conflict returns a structured fork pause", async () => {
  const session = longSession({
    pinnedLoras: [{ name: "example-red-fox-pin", path: "loras/example-red-fox-pin.safetensors" }],
  });
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: DRAW_TEAPOT,
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: session.pinnedLoras,
    }),
  });
  assert.ok(data.forkSuggestion, "expected pin-conflict forkSuggestion");
  assert.equal(data.forkSuggestion.pinConflict, true);
  assert.match(data.forkSuggestion.text, /pinned resource still matches/);
  assert.equal((data.artifacts || []).length, 0);
  assert.notEqual(data.draft?.status, "interviewing");
  assert.deepEqual(data.questions || [], []);
});

test("correction uses the replacement noun", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "example-red-fox, no, example-blue-teapot instead",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.match(verdict.suggestion.newSubject, /example-blue-teapot/);
});

test("substring subject is not the same subject", () => {
  const session = longSession({
    goal: "cat still",
    subject: "cat",
    draft: {
      status: "idle",
      prompt: "a cat on a step",
      modality: "picture",
      lastArtifactId: "example-artifact-1",
      interview: { answered: [], pending: [], notes: null },
    },
    messages: Array.from({ length: 14 }, (_, i) => ({ role: "user", content: `draw a cat ${i}` })),
  });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a cathedral",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.match(verdict.suggestion.newSubject, /cathedral/);
});

test("floral subject is not treated as adapter talk", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "floral teapot on a shelf",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("explicit new chat is not blocked by a slot change", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "new chat with warmer lighting",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("closer crop is not drift", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "closer crop",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("seed and scene edits are not drift", () => {
  const session = longSession();
  for (const message of ["change seed to 12345", "make the background blue", "add a hat"]) {
    const verdict = evaluateDrift(
      driftInputFromChat({ message, session, messages: session.messages }),
    );
    assert.equal(verdict.kind, "stay", message);
  }
});

test("explicit new chat bypasses generate-now exclusion", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "new chat for example-blue-teapot, generate now",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("solar panel does not open a series fork on a short thread", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "solar panel on a roof",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("pin carry matches complete subject tokens", () => {
  const { kept, skipped } = pinsForFork(
    [{ name: "cathedral-pin", path: "loras/cathedral-pin.safetensors" }],
    "cat",
    "cathedral",
  );
  assert.equal(kept.length, 1);
  assert.equal(skipped.length, 0);
});

test("also-turn with a matching pin stays when the classifier adds to the scene", () => {
  const session = longSession({
    pinnedLoras: [{ name: "example-red-fox-pin", path: "loras/example-red-fox-pin.safetensors" }],
  });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "also example-blue-teapot on the table",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("mock chat does not suggest a fork for a same-subject iterate", async () => {
  const session = longSession();
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: "make the light warmer",
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: [],
    }),
  });
  assert.equal(data.forkSuggestion, null);
});

test("fronted instead-of names the replacement", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "instead of a fox, draw a teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.match(verdict.suggestion.newSubject, /teapot/);
  const trailing = evaluateDrift(
    driftInputFromChat({
      message: "example-red-fox, no, example-blue-teapot instead",
      session,
      messages: session.messages,
    }),
  );
  assert.match(trailing.suggestion.newSubject, /example-blue-teapot/);
});

test("slot commands stay and a new subject with lighting can fork", () => {
  const session = longSession();
  for (const message of ["crop to the left", "set seed to 12345"]) {
    const verdict = evaluateDrift(
      driftInputFromChat({ message, session, messages: session.messages }),
    );
    assert.equal(verdict.kind, "stay", message);
  }
  const fork = evaluateDrift(
    driftInputFromChat({
      message: "draw a teapot with warmer lighting",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(fork.kind, "suggest");
  assert.match(fork.suggestion.newSubject, /teapot/);
});

test("a series shortcut stays on the series path", async () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "Run session for: blue teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
  const explicit = evaluateDrift(
    driftInputFromChat({
      message: "new chat, run session for example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(explicit.kind, "suggest");
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: "Run session for: blue teapot",
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: [],
    }),
  });
  assert.equal(data.forkSuggestion ?? null, null);
  assert.ok((data.actions || []).some((a) => a.type === "run_session" && a.status === "executed"));
});

test("spaced pin names match on word boundaries", () => {
  const { kept, skipped } = pinsForFork(
    [{ name: "Snow Leopard Style", path: "loras/snow-leopard.safetensors" }],
    "snow leopard",
    "teapot",
  );
  assert.equal(skipped.length, 1);
  assert.equal(kept.length, 0);
  const hyphen = pinsForFork(
    [{ name: "Snow Leopard Style", path: "loras/snow-leopard.safetensors" }],
    "snow-leopard",
    "teapot",
  );
  assert.equal(hyphen.skipped.length, 1);
  const cat = pinsForFork(
    [{ name: "cathedral-pin", path: "loras/cathedral-pin.safetensors" }],
    "cat",
    "teapot",
  );
  assert.equal(cat.skipped.length, 0);
  assert.equal(cat.kept.length, 1);
});

test("keep going uses the held prompt and modality", () => {
  const session = longSession();
  session.draft.modality = "video";
  const kept = applyKeepGoing(session, {
    newSubject: "teapot",
    currentSubject: "example-red-fox",
    heldPrompt: "draw a blue teapot on a shelf",
    heldModality: "picture",
  });
  assert.equal(kept.draft.prompt, "draw a blue teapot on a shelf");
  assert.equal(kept.draft.modality, "picture");
  assert.deepEqual(kept.draft.interview.pending, []);
  assert.equal(kept.draft.lastArtifactId, null);
  assert.deepEqual(kept.pinnedLoras, session.pinnedLoras);
  const unpinned = applyKeepGoing(
    session,
    {
      newSubject: "teapot",
      currentSubject: "example-red-fox",
      heldPrompt: "draw a blue teapot on a shelf",
      heldModality: "picture",
    },
    { unpin: true },
  );
  assert.deepEqual(unpinned.pinnedLoras, []);
  assert.deepEqual(unpinned.draft.loras, []);
  const forked = buildForkedSession({
    makeSessionId: () => "example-session-held",
    emptySession: {
      goal: "",
      subject: "",
      summary: "",
      pinnedLoras: [],
      turns: [],
      messages: [],
      sessionNote: "",
      draft: { status: "idle", prompt: "", modality: "video" },
    },
    pins: [],
    suggestion: {
      newSubject: "teapot",
      currentSubject: "example-red-fox",
      heldPrompt: "draw a blue teapot on a shelf",
      heldModality: "picture",
    },
  });
  assert.equal(forked.prompt, "draw a blue teapot on a shelf");
  assert.equal(forked.session.draft.prompt, "draw a blue teapot on a shelf");
  assert.equal(forked.session.draft.modality, "picture");
  assert.equal(forked.session.draft.status, "ready");
  assert.deepEqual(forked.session.messages, []);
  const resumed = buildForkedSession({
    makeSessionId: () => "example-session-resume",
    emptySession: {
      goal: "",
      subject: "",
      summary: "",
      pinnedLoras: [],
      turns: [],
      messages: [],
      sessionNote: "",
      draft: { status: "idle", prompt: "", modality: "picture" },
    },
    pins: [],
    suggestion: {
      newSubject: "teapot",
      currentSubject: "example-red-fox",
      heldPrompt: "new chat, draw a teapot",
      heldModality: "picture",
    },
  });
  assert.equal(resumed.prompt, "draw a teapot");
  assert.equal(resumed.session.draft.status, "ready");
});

test("workspace setting answers are not held as a new subject", async () => {
  const session = longSession();
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: "example-setting-outdoor",
      answeredTopic: "setting",
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: [],
    }),
  });
  assert.equal(data.forkSuggestion ?? null, null);
  assert.equal(data.held, false);
  assert.match(data.draft?.prompt || "", /example-setting-outdoor/);
});

test("a confirmed generate does not also return a fork suggestion", async () => {
  const session = longSession();
  const data = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: DRAW_TEAPOT,
      confirm: true,
      automationMode: "auto",
      session,
      messages: session.messages,
      loras: [],
    }),
  });
  assert.equal(data.forkSuggestion ?? null, null);
  assert.equal(data.held, false);
  assert.ok(
    (data.actions || []).some((a) => a.type === "generate_image" && a.status === "executed"),
  );
});

test("same chat stays even when the new subject arrives late", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw an example-blue-teapot, same chat",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("video format words do not become the subject", () => {
  const session = longSession();
  const stay = evaluateDrift(
    driftInputFromChat({
      message: "make a video of the example-red-fox",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(stay.kind, "stay");
  const fork = evaluateDrift(
    driftInputFromChat({
      message: "make a video of an example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(fork.kind, "suggest");
  assert.equal(fork.suggestion.newSubject, "example-blue-teapot");
});

test("pin carry uses the full old subject phrase", () => {
  const session = longSession({
    pinnedLoras: [{ name: "Snow Fox Style", path: "loras/example-snow-fox.safetensors" }],
  });
  session.subject = "snow leopard";
  session.goal = "snow leopard still";
  session.draft.prompt = "snow leopard in snow";
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw an example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  const carried = pinsForFork(session.pinnedLoras, verdict.suggestion.currentSubject, verdict.suggestion.newSubject);
  assert.equal(carried.skipped.length, 0);
  assert.equal(carried.kept.length, 1);
});

test("start over inside the held prompt is stripped", () => {
  assert.equal(resumeHeldPrompt("Please start over, draw a teapot"), "draw a teapot");
  assert.equal(resumeHeldPrompt("new chat, draw a teapot"), "draw a teapot");
  assert.equal(resumeHeldPrompt("Let's start over, draw a teapot"), "draw a teapot");
  assert.equal(
    resumeHeldPrompt('draw a teapot labeled "new chat", new chat'),
    'draw a teapot labeled "new chat"',
  );
  assert.equal(
    resumeHeldPrompt('draw a sign that says "please", new chat'),
    'draw a sign that says "please"',
  );
  assert.equal(
    resumeHeldPrompt("new chat, draw a teapot labeled 'start over'"),
    "draw a teapot labeled 'start over'",
  );
  assert.equal(
    resumeHeldPrompt('draw a teapot with the words "start over" on its label'),
    'draw a teapot with the words "start over" on its label',
  );
});

test("fresh chatbot is not a fresh chat command", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a fresh chatbot mascot",
      session,
      messages: session.messages,
    }),
  );
  assert.notEqual(verdict.kind, "suggest");
});

test("quoted same chat does not keep the old subject", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: 'draw a teapot with "same chat" on its label',
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("a style reference does not hide a new subject", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a teapot in this style",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("a non-Latin subject can fork", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a 茶壺",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("an accessory does not replace the current subject", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw an example-red-fox with a hat",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("a contraction does not hide start over", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "Let's start over, draw a teapot in a potter's studio",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
});

test("a pose change stays on the same subject", () => {
  const session = longSession();
  session.subject = "fox walking";
  session.draft.prompt = "fox walking";
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a fox sleeping",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("dismissing a unicode subject stays on the repeat", () => {
  const session = longSession();
  session.fork = { suggestion: null, declinedFor: "茶壺", dismissed: true };
  const same = evaluateDrift(
    driftInputFromChat({
      message: "draw a 茶壺",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(same.kind, "stay");
});

test("quoted start over is not a fork command", () => {
  const session = longSession({ messages: [{ role: "user", content: "example-red-fox" }] });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: 'draw a teapot with the words "start over" on its label',
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("snow fox is a new subject in a snow leopard chat", () => {
  const session = longSession();
  session.subject = "snow leopard";
  session.goal = "snow leopard still";
  session.draft.prompt = "snow leopard in snow";
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw a snow fox",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.match(verdict.suggestion.newSubject, /fox/);
});

test("same chat skips a pin conflict", () => {
  const session = longSession({
    pinnedLoras: [{ name: "Fox Character", path: "loras/example-fox.safetensors" }],
  });
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw an example-blue-teapot, same chat",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("a snow character pin stays behind when forking off snow leopard", () => {
  const carried = pinsForFork(
    [{ name: "Snow Character", path: "loras/example-snow.safetensors" }],
    "snow leopard",
    "teapot",
  );
  assert.equal(carried.skipped.length, 1);
  const unrelated = pinsForFork(
    [{ name: "Snow Fox Style", path: "loras/example-snow-fox.safetensors" }],
    "snow leopard",
    "teapot",
  );
  assert.equal(unrelated.kept.length, 1);
  const numbered = pinsForFork(
    [{ name: "Snow 2 Style", path: "loras/example-snow-2.safetensors" }],
    "snow leopard",
    "teapot",
  );
  assert.equal(numbered.kept.length, 1);
});

test("pin carry keeps a fox pin when the old scene is fox in fog", () => {
  const session = longSession({
    pinnedLoras: [{ name: "Fox Character", path: "loras/example-fox.safetensors" }],
  });
  session.subject = "fox in fog";
  session.goal = "fox in fog";
  session.draft.prompt = "fox in fog";
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "draw an example-blue-teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "pin-conflict");
  assert.equal(verdict.currentSubject, "fox");
});

test("a held assistant turn does not offer timeline Generate", () => {
  const user = { role: "user", content: DRAW_TEAPOT };
  const held = generateOfferForTurn(
    [user, { role: "assistant", content: "This looks like a new subject.", held: true, actions: [] }],
    1,
  );
  assert.equal(held, null);
  const ordinary = generateOfferForTurn(
    [user, { role: "assistant", content: "Ready.", actions: [] }],
    1,
  );
  assert.equal(ordinary?.type, "generate_image");
  const proposed = generateOfferForTurn(
    [
      user,
      {
        role: "assistant",
        content: "Proposed.",
        actions: [{ type: "generate_image", status: "proposed", args: { prompt: DRAW_TEAPOT } }],
      },
    ],
    1,
  );
  assert.equal(proposed?.type, "generate_image");
});

test("this time still asks before dropping a matching pin", () => {
  const session = longSession({
    pinnedLoras: [{ name: "fox-pin", path: "loras/example-fox.safetensors" }],
  });
  session.subject = "fox cub";
  session.goal = "fox cub";
  session.draft.prompt = "fox cub";
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "Draw a teapot instead this time",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "pin-conflict");
  assert.match(verdict.newSubject, /teapot/);
});

test("polite paint keeps the fox and names the teapot", () => {
  const session = longSession();
  session.subject = "fox";
  session.goal = "fox";
  session.draft.prompt = "fox";
  const same = evaluateDrift(
    driftInputFromChat({
      message: "Could you paint the fox",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(same.kind, "stay");
  const next = evaluateDrift(
    driftInputFromChat({
      message: "Could you paint the teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(next.kind, "suggest");
  assert.match(next.suggestion.newSubject, /teapot/);
});

test("crop directions, guidance, and label text stay out of a fork", () => {
  const session = longSession();
  assert.equal(
    evaluateDrift(driftInputFromChat({ message: "crop to the left edge", session, messages: session.messages })).kind,
    "stay",
  );
  assert.equal(
    evaluateDrift(driftInputFromChat({ message: "What is a teapot?", session, messages: session.messages })).kind,
    "stay",
  );
  const short = longSession();
  short.messages = short.messages.slice(0, 4);
  assert.equal(
    evaluateDrift(
      driftInputFromChat({
        message: "Draw a teapot with “new chat” on its label",
        session: short,
        messages: short.messages,
      }),
    ).kind,
    "stay",
  );
  assert.equal(resumeHeldPrompt("Draw a teapot with “new chat” on its label"), "Draw a teapot with “new chat” on its label");
  assert.equal(resumeHeldPrompt("İstanbul skyline, new chat"), "İstanbul skyline");
});

test("subject replacement names the new subject", () => {
  const session = longSession();
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "Change the subject to a teapot",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "suggest");
  assert.equal(verdict.suggestion.newSubject, "teapot");
});

test("quoted subject-to is not a replacement command", () => {
  const session = longSession({
    subject: "fox",
    goal: "fox still",
    summary: "fox still",
    draft: {
      status: "idle",
      prompt: "fox on a mossy log",
      modality: "picture",
      lastArtifactId: "example-artifact-1",
      interview: { answered: [], pending: [], notes: null },
    },
  });
  session.messages = session.messages.map((m) =>
    m.role === "user"
      ? { ...m, content: String(m.content).replaceAll("example-red-fox", "fox") }
      : m,
  );
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: 'Draw a fox with a label "subject to approval"',
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
});

test("holding a new chat leaves the setting interview unanswered", async () => {
  const session = longSession();
  session.draft.status = "interviewing";
  session.draft.interview = { answered: [], pending: ["setting", "mood"], notes: null };
  const held = await mockApi("/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: "new chat for a teapot",
      session,
      messages: session.messages,
    }),
  });
  assert.equal(held.forkSuggestion?.kind, "fork");
  assert.deepEqual(held.draft.interview.answered, []);
  assert.deepEqual(session.draft.interview.answered, []);
});

test("unicode and path-only pins still ask before a subject change", () => {
  const session = longSession({
    pinnedLoras: [{ name: "茶壺 Character", path: "loras/example.safetensors" }],
  });
  session.subject = "茶壺";
  session.goal = "茶壺";
  session.draft.prompt = "茶壺";
  const verdict = evaluateDrift(
    driftInputFromChat({ message: "Draw a teapot", session, messages: session.messages }),
  );
  assert.equal(verdict.kind, "pin-conflict");
  const carried = pinsForFork(session.pinnedLoras, "茶壺", "fox");
  assert.equal(carried.skipped.length, 1);
  const pathPin = longSession({ pinnedLoras: [{ path: "loras/example-red-fox.safetensors" }] });
  const pathVerdict = evaluateDrift(
    driftInputFromChat({ message: "Draw a teapot", session: pathPin, messages: pathPin.messages }),
  );
  assert.equal(pathVerdict.kind, "pin-conflict");
});

test("don't open a new chat does not fork", () => {
  const session = longSession();
  session.messages = session.messages.slice(0, 4);
  const verdict = evaluateDrift(
    driftInputFromChat({
      message: "Draw a teapot; please don't open a new chat",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(verdict.kind, "stay");
  const still = evaluateDrift(
    driftInputFromChat({
      message: "Draw a teapot without a lid in a new chat",
      session,
      messages: session.messages,
    }),
  );
  assert.equal(still.kind, "suggest");
});

test("typed interview answer on a long thread stays when a pending topic is open", () => {
  const session = longSession();
  session.draft.status = "interviewing";
  session.draft.interview = {
    pending: ["race-moment"],
    answered: ["subject"],
    notes: null,
  };
  const input = driftInputFromChat({
    message: "Charging down the backstretch",
    session,
    messages: session.messages,
  });
  assert.equal(input.pendingTopic, "race-moment");
  assert.equal(evaluateDrift(input).kind, "stay");
});
